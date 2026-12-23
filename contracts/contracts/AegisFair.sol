// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64, externalEbool, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title AEGIS with a fair split: one hidden limit per household, one hidden cost per agency
/// @notice Prototype, unaudited. One deployment = one programme (one expense, one period).
///         Rules are fixed at deployment. In production the deployer and the registrar are
///         multisig wallets, so no single person sets rules or enrols a household.
///         Households are paid at once, in the order the agencies pay in, exactly as in Aegis.sol.
///         When the programme closes, the cost of every shared household is split equally, so it makes
///         no difference which agency paid first.
/// @dev Privacy rule: every enrolled household goes through every round with the same calls.
///      Households an agency does not cover receive an encrypted zero, so wallets and timing
///      do not show who was paid. Network configuration is selected by chain ID.
contract AegisFair is ZamaMultiChainConfig, ReentrancyGuard {
    enum Status { None, AwaitingProof, Active, Done, Settled, Cancelled }

    struct Round {
        Status status;
        uint32 next; // next household to process
        euint64 rate; // capped offer per person
        euint64 covered; // number of covered people, readable by the agency
        euint64 left; // unspent money, readable by nobody until settlement
        euint64 full; // households that cost this agency its whole offer, known after settlement
        euint64 reduced; // households whose cost was shared, known after settlement
        ebool funded;
    }

    /// What an agency may show its donors. Both numbers are zero if its refund was held back.
    struct Report {
        euint64 spent; // what the programme cost the agency after the split
        euint64 people; // how many people it helped
    }

    IERC7984 public immutable token;
    address public immutable registrar;
    address public immutable auditor;
    address public immutable treasury;
    uint64 public immutable cap; // per-person limit in token base units
    uint64 public immutable minGroup;
    uint64 public immutable closesAt;
    uint64 public immutable sweepDelay;
    uint64 public immutable cancelDelay;
    uint8 public constant MAX_SIZE = 10;
    uint32 public constant MAX_HOUSEHOLDS = 100_000;
    uint256 public constant MAX_AGENCIES = 3; // the split covers every combination of agencies, which doubles with each one
    uint64 private constant ONE_HOUSEHOLD = 1 << 32; // a tally holds people below this bit and households above it

    address[] public agencies;
    mapping(address agency => uint256 indexPlusOne) public agencyId;
    address[] public households;
    mapping(address wallet => bool) public enrolled;
    mapping(uint256 agency => Round) internal rounds;
    mapping(uint256 household => mapping(uint256 agency => ebool)) internal covers;
    mapping(uint256 household => mapping(uint256 agency => euint64)) internal people;
    mapping(uint256 household => euint8) internal sizes;
    mapping(uint256 household => euint64) internal limits;
    mapping(uint256 household => euint64) internal received;
    /// People and households covered by every agency of a group. The key is the group as bits: 3 = agencies 0 and 1.
    mapping(uint256 group => euint64) internal tallies;
    mapping(uint256 agency => euint64) internal deposits;
    mapping(uint256 agency => Report) internal reports;
    euint64 internal pool; // money left after paying households, for refunds first and the treasury last
    bool public locked;
    bool public swept;
    uint256[] public confirmedRounds;
    uint256 public nextRoundIndex;

    event Enrolled(uint256 household, address wallet);
    event Locked(uint256 households);
    event FundingSubmitted(uint256 agency);
    event RoundStarted(uint256 agency);
    event FundingRejected(uint256 agency);
    event RoundCancelled(uint256 agency);
    event Processed(uint256 agency, uint256 household);
    event Settled(uint256 agency);
    event Swept();
    event ReportOpened(uint256 agency);

    error NotAllowed();
    error WrongStage();
    error BadInput();

    constructor(IERC7984 token_, address registrar_, address auditor_, address treasury_,
        uint64 cap_, uint64 minGroup_, uint64 closesAt_, address[] memory agencies_, uint64 sweepDelay_, uint64 cancelDelay_) {
        if (cap_ == 0 || minGroup_ < 2 || closesAt_ <= block.timestamp || agencies_.length < 2 || agencies_.length > MAX_AGENCIES) revert BadInput();
        if (address(token_).code.length == 0 || registrar_ == auditor_ || registrar_ == treasury_ || auditor_ == treasury_) {
            revert BadInput();
        }
        if (_unusableAccount(registrar_, token_) || _unusableAccount(auditor_, token_) || _unusableAccount(treasury_, token_)) {
            revert BadInput();
        }
        // Even the sum of every agency's maximum deposit must fit in an encrypted uint64.
        if (cap_ > type(uint64).max / MAX_HOUSEHOLDS / MAX_SIZE / agencies_.length) revert BadInput();
        (token, registrar, auditor, treasury) = (token_, registrar_, auditor_, treasury_);
        pool = FHE.asEuint64(0);
        FHE.allowThis(pool);
        (cap, minGroup, closesAt) = (cap_, minGroup_, closesAt_);
        sweepDelay = sweepDelay_;
        cancelDelay = cancelDelay_;
        for (uint256 a; a < agencies_.length; a++) {
            if (_restrictedWallet(agencies_[a])) revert BadInput();
            agencies.push(agencies_[a]);
            agencyId[agencies_[a]] = a + 1;
        }
    }

    // --- 1. Enrol: the registrar applies each agency's published criteria ---

    /// @param coverage one encrypted yes/no per agency. No agency learns whom it covers.
    function enrol(address wallet, externalEuint8 householdSize, externalEbool[] calldata coverage, bytes calldata proof) external {
        if (msg.sender != registrar) revert NotAllowed();
        if (locked) revert WrongStage();
        if (_restrictedWallet(wallet) || enrolled[wallet] || coverage.length != agencies.length) revert BadInput();
        uint256 h = households.length;
        if (h == MAX_HOUSEHOLDS) revert BadInput();
        households.push(wallet);
        enrolled[wallet] = true;
        euint8 size = FHE.min(FHE.fromExternal(householdSize, proof), MAX_SIZE);
        euint64 size64 = FHE.asEuint64(size);
        euint64 limit = FHE.mul(size64, cap);
        sizes[h] = size;
        limits[h] = limit;
        FHE.allowThis(size);
        FHE.allow(size, wallet);
        FHE.allowThis(limit);
        FHE.allow(limit, wallet);
        ebool nonempty = FHE.ne(size, uint8(0));
        euint64 zero = FHE.asEuint64(0);
        received[h] = zero;
        FHE.allowThis(zero);
        FHE.allow(zero, wallet);
        euint64 unit = FHE.add(size64, ONE_HOUSEHOLD); // what this household adds to a tally
        ebool[] memory c = new ebool[](coverage.length);
        for (uint256 a; a < c.length; a++) {
            c[a] = FHE.and(FHE.fromExternal(coverage[a], proof), nonempty);
            covers[h][a] = c[a];
            people[h][a] = FHE.select(c[a], size64, zero);
            FHE.allowThis(c[a]);
            FHE.allowThis(people[h][a]);
            _tally(1 << a, c[a], unit, zero);
            for (uint256 b; b < a; b++) _tally(1 << a | 1 << b, FHE.and(c[a], c[b]), unit, zero);
        }
        if (c.length == 3) _tally(7, FHE.and(FHE.and(c[0], c[1]), c[2]), unit, zero);
        emit Enrolled(h, wallet);
    }

    function lock() external {
        if (msg.sender != registrar) revert NotAllowed();
        if (locked || households.length == 0) revert WrongStage();
        locked = true;
        for (uint256 a; a < agencies.length; a++) {
            euint64 covered = FHE.and(tallies[1 << a], ONE_HOUSEHOLD - 1); // people, without the household count
            rounds[a].covered = covered;
            FHE.allowThis(covered);
            FHE.allow(covered, agencies[a]);
        }
        emit Locked(households.length);
    }

    function _tally(uint256 group, ebool inGroup, euint64 unit, euint64 zero) private {
        tallies[group] = FHE.add(tallies[group], FHE.select(inGroup, unit, zero));
        FHE.allowThis(tallies[group]);
    }

    // --- 2. Fund: the contract collects exactly rate x covered people, or nothing ---

    /// @dev The agency first makes this contract a token operator. One funded round per programme.
    function fund(externalEuint64 offer, bytes calldata proof) external nonReentrant {
        uint256 a = _agency(msg.sender);
        Round storage r = rounds[a];
        if (!locked || block.timestamp >= closesAt || r.status != Status.None) revert WrongStage();
        r.rate = FHE.min(FHE.fromExternal(offer, proof), cap);
        euint64 need = FHE.mul(r.rate, r.covered);
        FHE.allowTransient(need, address(token));
        euint64 got = token.confidentialTransferFrom(msg.sender, address(this), need);
        r.left = got;
        deposits[a] = got;
        r.funded = FHE.eq(got, need);
        FHE.allowThis(r.rate);
        FHE.allowThis(r.left);
        FHE.allowThis(r.funded);
        FHE.makePubliclyDecryptable(r.funded);
        r.status = Status.AwaitingProof;
        emit FundingSubmitted(a);
    }

    /// @notice Anyone can submit Zama's signed yes/no. A shortfall moved no money, so the agency can retry.
    function confirmFunding(uint256 a, bool funded, bytes calldata decryptionProof) external {
        Round storage r = rounds[a];
        if (r.status != Status.AwaitingProof) revert WrongStage();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(r.funded);
        FHE.checkSignatures(handles, abi.encode(funded), decryptionProof);
        if (!funded) {
            r.status = Status.None;
            emit FundingRejected(a);
            return;
        }
        r.status = Status.Active;
        confirmedRounds.push(a);
        emit RoundStarted(a);
    }

    /// @notice Recover an unresolved deposit after the public grace period, regardless of its amount.
    function cancelUnconfirmed(uint256 a) external nonReentrant {
        Round storage r = rounds[a];
        if (r.status != Status.AwaitingProof || block.timestamp < uint256(closesAt) + cancelDelay) revert WrongStage();
        r.status = Status.Cancelled;
        euint64 collected = r.left;
        r.left = euint64.wrap(bytes32(0));
        FHE.allowTransient(collected, address(token));
        euint64 sent = token.confidentialTransfer(agencies[a], collected);
        r.left = FHE.sub(collected, sent);
        FHE.allowThis(r.left);
        emit RoundCancelled(a);
    }

    // --- 3. Pay: same steps for every household, covered or not ---

    function process(uint256 a, uint32 expectedNext, uint256 count) external nonReentrant {
        Round storage r = rounds[a];
        if (r.status != Status.Active || r.next != expectedNext) revert WrongStage();
        if (confirmedRounds[nextRoundIndex] != a) revert WrongStage();
        if (count == 0) revert BadInput();
        uint256 h = r.next;
        uint256 end = households.length;
        if (count < end - h) end = h + count;
        euint64 left = r.left;
        for (; h < end; h++) {
            euint64 offer = FHE.mul(people[h][a], r.rate);
            euint64 sent;
            {
                euint64 limit = limits[h];
                // ERC-7984 reports at most the requested amount. Each request is bounded by room.
                euint64 room = FHE.sub(limit, received[h]);
                euint64 pay = FHE.min(offer, room);
                FHE.allowTransient(pay, address(token));
                sent = token.confidentialTransfer(households[h], pay); // record what actually moved
            }
            received[h] = FHE.add(received[h], sent);
            left = FHE.sub(left, sent);
            FHE.allowThis(received[h]);
            FHE.allow(received[h], households[h]);
            emit Processed(a, h);
        }
        r.next = uint32(h);
        r.left = left;
        FHE.allowThis(left);
        if (h == households.length) {
            r.status = Status.Done;
            ++nextRoundIndex;
            FHE.allow(left, auditor);
            pool = FHE.add(pool, left);
            FHE.allowThis(pool);
        }
    }

    // --- 4. Settle: split the cost of every shared household equally, then refund ---

    /// @notice Pays back what an agency saved once shared households are split. Paying first or last costs the same.
    ///         Refunds only if at least minGroup households cost the agency its whole offer and at least minGroup
    ///         were shared. Otherwise the transfer is an encrypted zero and the auditor reports instead.
    function settle(uint256 a) external nonReentrant {
        Round storage r = rounds[a];
        if (block.timestamp < closesAt || r.status != Status.Done || !_allProcessed()) revert WrongStage();
        r.status = Status.Settled;
        (euint64 saved, euint64 shared) = _split(a);
        euint64 full = FHE.sub(FHE.shr(tallies[1 << a], 32), shared);
        ebool safe = FHE.and(FHE.ge(full, minGroup), FHE.ge(shared, minGroup));
        euint64 zero = FHE.asEuint64(0);
        euint64 refund = FHE.select(safe, saved, zero);
        FHE.allowTransient(refund, address(token));
        euint64 sent = token.confidentialTransfer(agencies[a], refund);
        pool = FHE.sub(pool, sent);
        FHE.allowThis(pool);
        (r.full, r.reduced, r.left) = (full, shared, FHE.sub(saved, sent)); // left: held back for privacy
        FHE.allowThis(full);
        FHE.allowThis(shared);
        FHE.allowThis(r.left);
        FHE.allow(full, auditor);
        FHE.allow(shared, auditor);
        FHE.allow(r.left, auditor);
        Report storage report = reports[a];
        report.spent = FHE.select(safe, FHE.sub(deposits[a], sent), zero);
        report.people = FHE.select(safe, r.covered, zero);
        FHE.allowThis(report.spent);
        FHE.allowThis(report.people);
        FHE.allow(report.spent, agencies[a]);
        FHE.allow(report.people, agencies[a]);
        emit Settled(a);
    }

    /// @dev What agency `a` saves, and how many households it shared. Only group totals are used, never one household.
    function _split(uint256 a) private returns (euint64 saved, euint64 shared) {
        euint64 mine = rounds[a].rate;
        (saved, shared) = (FHE.asEuint64(0), FHE.asEuint64(0));
        bool three = agencies.length == 3;
        for (uint256 b; b < agencies.length; b++) {
            if (b == a) continue;
            euint64 tally = tallies[1 << a | 1 << b];
            if (three) tally = FHE.sub(tally, tallies[7]); // these two agencies only
            (saved, shared) = _add(saved, shared, mine, _costOfTwo(mine, _offer(b)), tally);
        }
        if (three) {
            euint64 cost = _costOfThree(mine, _offer((a + 1) % 3), _offer((a + 2) % 3));
            (saved, shared) = _add(saved, shared, mine, cost, tallies[7]);
        }
    }

    /// @dev An agency that never funded, or whose round was cancelled, shares nothing.
    function _offer(uint256 a) private returns (euint64) {
        Status s = rounds[a].status;
        return s == Status.Done || s == Status.Settled ? rounds[a].rate : FHE.asEuint64(0);
    }

    /// @dev Adds one group: its people times the saving per person, and its households if the cost is lower.
    function _add(euint64 saved, euint64 shared, euint64 offer, euint64 cost, euint64 tally) private returns (euint64, euint64) {
        euint64 money = FHE.mul(FHE.and(tally, ONE_HOUSEHOLD - 1), FHE.sub(offer, cost));
        euint64 households_ = FHE.select(FHE.lt(cost, offer), FHE.shr(tally, 32), FHE.asEuint64(0));
        return (FHE.add(saved, money), FHE.add(shared, households_));
    }

    /// @dev Cost per person for one of two agencies: half the limit, or more if the other offered less than half,
    ///      but never more than its own offer. Halves and thirds round up, so refunds never exceed what is left.
    function _costOfTwo(euint64 mine, euint64 other) private returns (euint64) {
        return FHE.min(mine, FHE.max(FHE.sub(cap, other), (cap + 1) / 2));
    }

    /// @dev The same for three agencies. The level is a third of the limit, or half of what the lowest offer
    ///      leaves, or all of what the two lowest leave, whichever is highest.
    function _costOfThree(euint64 x, euint64 y, euint64 z) private returns (euint64) {
        euint64 lowest = FHE.min(x, FHE.min(y, z));
        euint64 lowTwo = FHE.sub(FHE.add(FHE.add(x, y), z), FHE.max(x, FHE.max(y, z)));
        euint64 half = FHE.shr(FHE.sub(cap + 1, lowest), 1);
        euint64 rest = FHE.sub(FHE.max(lowTwo, cap), lowTwo); // zero once the two lowest reach the limit
        return FHE.min(x, FHE.max(FHE.max(half, rest), (cap + 2) / 3));
    }

    /// @notice An agency may show its donors what this programme cost it and how many people it helped.
    ///         It can read both numbers before it decides. Afterwards anyone can ask Zama for them.
    function openReport() external {
        uint256 a = _agency(msg.sender);
        if (rounds[a].status != Status.Settled) revert WrongStage();
        FHE.makePubliclyDecryptable(reports[a].spent);
        FHE.makePubliclyDecryptable(reports[a].people);
        emit ReportOpened(a);
    }

    /// @notice Money held back at settlement goes to the shared relief treasury in one pooled transfer.
    function sweep() external nonReentrant {
        if (block.timestamp < uint256(closesAt) + sweepDelay || swept) revert WrongStage();
        for (uint256 a; a < agencies.length; a++) {
            Status s = rounds[a].status;
            if (s != Status.None && s != Status.Cancelled && s != Status.Settled) revert WrongStage();
        }
        swept = true;
        FHE.allowTransient(pool, address(token));
        token.confidentialTransfer(treasury, pool);
        emit Swept();
    }

    // --- Views return ciphertext handles only. Zama's access list decides who can decrypt them. ---

    function householdCount() external view returns (uint256) { return households.length; }
    function householdSizeOf(uint256 h) external view returns (euint8) { return sizes[h]; }
    function limitOf(uint256 h) external view returns (euint64) { return limits[h]; }
    function receivedOf(uint256 h) external view returns (euint64) { return received[h]; }
    function coverageOf(uint256 h, uint256 a) external view returns (ebool) { return covers[h][a]; }
    function roundOf(uint256 a) external view returns (Round memory) { return rounds[a]; }
    function reportOf(uint256 a) external view returns (Report memory) { return reports[a]; }
    function processingRound() external view returns (bool ready, uint256 agency) {
        ready = nextRoundIndex < confirmedRounds.length;
        if (ready) agency = confirmedRounds[nextRoundIndex];
    }

    function _agency(address who) internal view returns (uint256) {
        uint256 id = agencyId[who];
        if (id == 0) revert NotAllowed();
        return id - 1;
    }

    function _unusableAccount(address wallet, IERC7984 asset) private view returns (bool) {
        return wallet == address(0) || wallet == address(this) || wallet == address(asset);
    }

    function _restrictedWallet(address wallet) private view returns (bool) {
        return _unusableAccount(wallet, token) || wallet == registrar || wallet == auditor || wallet == treasury
            || agencyId[wallet] != 0;
    }

    function _allProcessed() internal view returns (bool) {
        for (uint256 a; a < agencies.length; a++)
            if (rounds[a].status == Status.AwaitingProof || rounds[a].status == Status.Active) return false;
        return true;
    }
}
