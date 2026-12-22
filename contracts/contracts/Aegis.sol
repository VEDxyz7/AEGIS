// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64, externalEbool, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title AEGIS: one hidden limit per household, several funders
/// @notice Prototype, unaudited. One deployment = one programme (one expense, one period).
///         Rules are fixed at deployment. In production the deployer and the registrar are
///         multisig wallets, so no single person sets rules or enrols a household.
/// @dev Privacy rule: every enrolled household goes through every round with the same calls.
///      Households an agency does not cover receive an encrypted zero, so wallets and timing
///      do not show who was paid. Network configuration is selected by chain ID.
contract Aegis is ZamaMultiChainConfig, ReentrancyGuard {
    enum Status { None, AwaitingProof, Active, Done, Settled, Cancelled }

    struct Round {
        Status status;
        uint32 next; // next household to process
        euint64 rate; // capped offer per person
        euint64 covered; // number of covered people, readable by the agency
        euint64 left; // unspent money, readable by nobody until settlement
        euint64 full; // households paid the whole offer
        euint64 reduced; // households paid less, including zero
        ebool funded;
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

    error NotAllowed();
    error WrongStage();
    error BadInput();

    constructor(IERC7984 token_, address registrar_, address auditor_, address treasury_,
        uint64 cap_, uint64 minGroup_, uint64 closesAt_, address[] memory agencies_, uint64 sweepDelay_, uint64 cancelDelay_) {
        if (cap_ == 0 || minGroup_ < 2 || closesAt_ <= block.timestamp || agencies_.length < 2) revert BadInput();
        if (address(token_).code.length == 0 || registrar_ == auditor_ || registrar_ == treasury_ || auditor_ == treasury_) {
            revert BadInput();
        }
        if (_unusableAccount(registrar_, token_) || _unusableAccount(auditor_, token_) || _unusableAccount(treasury_, token_)) {
            revert BadInput();
        }
        // Even the sum of every agency's maximum deposit must fit in an encrypted uint64.
        if (cap_ > type(uint64).max / MAX_HOUSEHOLDS / MAX_SIZE / agencies_.length) revert BadInput();
        (token, registrar, auditor, treasury) = (token_, registrar_, auditor_, treasury_);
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
        received[h] = FHE.asEuint64(0);
        FHE.allowThis(received[h]);
        FHE.allow(received[h], wallet);
        for (uint256 a; a < coverage.length; a++) {
            ebool c = FHE.and(FHE.fromExternal(coverage[a], proof), nonempty);
            euint64 coveredPeople = FHE.select(c, size64, zero);
            covers[h][a] = c;
            people[h][a] = coveredPeople;
            FHE.allowThis(c);
            FHE.allowThis(coveredPeople);
            Round storage r = rounds[a];
            r.covered = h == 0 ? coveredPeople : FHE.add(r.covered, coveredPeople);
            FHE.allowThis(r.covered);
        }
        emit Enrolled(h, wallet);
    }

    function lock() external {
        if (msg.sender != registrar) revert NotAllowed();
        if (locked || households.length == 0) revert WrongStage();
        locked = true;
        for (uint256 a; a < agencies.length; a++) FHE.allow(rounds[a].covered, agencies[a]);
        emit Locked(households.length);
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
        r.full = FHE.asEuint64(0);
        r.reduced = FHE.asEuint64(0);
        FHE.allowThis(r.full);
        FHE.allowThis(r.reduced);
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
        euint64 full = r.full;
        euint64 reduced = r.reduced;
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
            ebool whole = FHE.eq(sent, offer);
            ebool c = covers[h][a];
            full = FHE.add(full, FHE.asEuint64(FHE.and(c, whole)));
            reduced = FHE.add(reduced, FHE.asEuint64(FHE.and(c, FHE.not(whole))));
            FHE.allowThis(received[h]);
            FHE.allow(received[h], households[h]);
            emit Processed(a, h);
        }
        r.next = uint32(h);
        (r.left, r.full, r.reduced) = (left, full, reduced);
        FHE.allowThis(left);
        FHE.allowThis(full);
        FHE.allowThis(reduced);
        if (h == households.length) {
            r.status = Status.Done;
            ++nextRoundIndex;
            FHE.allow(left, auditor);
            FHE.allow(full, auditor);
            FHE.allow(reduced, auditor);
        }
    }

    // --- 4. Settle: one refund, which is also the agency's spending report ---

    /// @notice Refunds only if at least minGroup households were paid in full and at least minGroup
    ///         were reduced. Otherwise the transfer is an encrypted zero and the auditor reports instead.
    function settle(uint256 a) external nonReentrant {
        Round storage r = rounds[a];
        if (block.timestamp < closesAt || r.status != Status.Done || !_allProcessed()) revert WrongStage();
        ebool safe = FHE.and(FHE.ge(r.full, minGroup), FHE.ge(r.reduced, minGroup));
        euint64 refund = FHE.select(safe, r.left, FHE.asEuint64(0));
        FHE.allowTransient(refund, address(token));
        r.left = FHE.sub(r.left, token.confidentialTransfer(agencies[a], refund));
        FHE.allowThis(r.left);
        r.status = Status.Settled;
        emit Settled(a);
    }

    /// @notice Money held back at settlement goes to the shared relief treasury in one pooled transfer.
    function sweep() external nonReentrant {
        if (block.timestamp < uint256(closesAt) + sweepDelay || swept) revert WrongStage();
        euint64 pool = FHE.asEuint64(0);
        for (uint256 a; a < agencies.length; a++) {
            if (rounds[a].status == Status.None || rounds[a].status == Status.Cancelled) continue;
            if (rounds[a].status != Status.Settled) revert WrongStage();
            pool = FHE.add(pool, rounds[a].left);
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
