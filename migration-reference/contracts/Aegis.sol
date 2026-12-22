// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEbool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @title AEGIS: one hidden limit per household, several funders
/// @notice Prototype, unaudited. One deployment = one programme (one expense, one period).
///         Rules are fixed at deployment. In production the deployer and the registrar are
///         multisig wallets, so no single person sets rules or enrols a household.
/// @dev Privacy rule: every enrolled household goes through every round with the same calls.
///      Households an agency does not cover receive an encrypted zero, so wallets and timing
///      do not show who was paid. For BSC testnet, use the BSC config in version 0.14 or later of the FHEVM Solidity library.
contract Aegis is ZamaMultiChainConfig {
    enum Status { None, AwaitingProof, Active, Done, Settled }

    struct Round {
        Status status;
        uint32 next; // next household to process
        euint64 rate; // what this agency offers each covered household
        euint64 covered; // number of households it covers, readable by the agency
        euint64 left; // unspent money, readable by nobody until settlement
        euint64 full; // households paid the whole offer
        euint64 reduced; // households paid less, including zero
        ebool funded;
    }

    IERC7984 public immutable token;
    address public immutable registrar;
    address public immutable auditor;
    address public immutable treasury;
    uint64 public immutable cap;
    uint64 public immutable minGroup;
    uint64 public immutable closesAt;
    uint64 public constant SWEEP_DELAY = 30 days;

    address[] public agencies;
    mapping(address agency => uint256 indexPlusOne) public agencyId;
    address[] public households;
    mapping(address wallet => bool) public enrolled;
    mapping(uint256 agency => Round) internal rounds;
    mapping(uint256 household => mapping(uint256 agency => ebool)) internal covers;
    mapping(uint256 household => euint64) internal received;
    bool public locked;
    bool public swept;

    event Enrolled(uint256 household, address wallet);
    event Locked(uint256 households);
    event FundingSubmitted(uint256 agency);
    event RoundStarted(uint256 agency);
    event FundingRejected(uint256 agency);
    event Processed(uint256 agency, uint256 household);
    event Settled(uint256 agency);
    event Swept();

    error NotAllowed();
    error WrongStage();
    error BadInput();

    constructor(IERC7984 token_, address registrar_, address auditor_, address treasury_,
        uint64 cap_, uint64 minGroup_, uint64 closesAt_, address[] memory agencies_) {
        if (cap_ == 0 || minGroup_ < 2 || closesAt_ <= block.timestamp || agencies_.length < 2) revert BadInput();
        (token, registrar, auditor, treasury) = (token_, registrar_, auditor_, treasury_);
        (cap, minGroup, closesAt) = (cap_, minGroup_, closesAt_);
        for (uint256 a; a < agencies_.length; a++) {
            if (agencies_[a] == address(0) || agencyId[agencies_[a]] != 0) revert BadInput();
            agencies.push(agencies_[a]);
            agencyId[agencies_[a]] = a + 1;
        }
    }

    // --- 1. Enrol: the registrar applies each agency's published criteria ---

    /// @param coverage one encrypted yes/no per agency. No agency learns whom it covers.
    function enrol(address wallet, externalEbool[] calldata coverage, bytes calldata proof) external {
        if (msg.sender != registrar) revert NotAllowed();
        if (locked) revert WrongStage();
        if (wallet == address(0) || enrolled[wallet] || coverage.length != agencies.length) revert BadInput();
        uint256 h = households.length;
        households.push(wallet);
        enrolled[wallet] = true;
        received[h] = FHE.asEuint64(0);
        FHE.allowThis(received[h]);
        for (uint256 a; a < coverage.length; a++) {
            ebool c = FHE.fromExternal(coverage[a], proof);
            covers[h][a] = c;
            FHE.allowThis(c);
            Round storage r = rounds[a];
            euint64 one = FHE.asEuint64(c);
            r.covered = h == 0 ? one : FHE.add(r.covered, one);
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

    // --- 2. Fund: the contract collects exactly offer x covered households, or nothing ---

    /// @dev The agency first makes this contract a token operator. One funded round per programme.
    function fund(externalEuint64 offer, bytes calldata proof) external {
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
        emit RoundStarted(a);
    }

    // --- 3. Pay: same steps for every household, covered or not ---

    function process(uint256 a, uint256 count) external {
        Round storage r = rounds[a];
        if (r.status != Status.Active) revert WrongStage();
        uint256 h = r.next;
        uint256 end = h + count > households.length ? households.length : h + count;
        euint64 zero = FHE.asEuint64(0);
        euint64 left = r.left;
        euint64 full = r.full;
        euint64 reduced = r.reduced;
        for (; h < end; h++) {
            ebool c = covers[h][a];
            euint64 room = FHE.sub(FHE.asEuint64(cap), FHE.min(received[h], cap));
            euint64 pay = FHE.min(FHE.select(c, r.rate, zero), room);
            FHE.allowTransient(pay, address(token));
            euint64 sent = token.confidentialTransfer(households[h], pay); // record what actually moved
            received[h] = FHE.add(received[h], sent);
            left = FHE.sub(left, sent);
            ebool whole = FHE.eq(sent, r.rate);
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
            FHE.allow(left, auditor);
            FHE.allow(full, auditor);
            FHE.allow(reduced, auditor);
        }
    }

    // --- 4. Settle: one refund, which is also the agency's spending report ---

    /// @notice Refunds only if at least minGroup households were paid in full and at least minGroup
    ///         were reduced. Otherwise the transfer is an encrypted zero and the auditor reports instead.
    function settle(uint256 a) external {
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
    function sweep() external {
        if (block.timestamp < uint256(closesAt) + SWEEP_DELAY || swept) revert WrongStage();
        euint64 pool = FHE.asEuint64(0);
        for (uint256 a; a < agencies.length; a++) {
            if (rounds[a].status == Status.None) continue;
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
    function receivedOf(uint256 h) external view returns (euint64) { return received[h]; }
    function coverageOf(uint256 h, uint256 a) external view returns (ebool) { return covers[h][a]; }
    function roundOf(uint256 a) external view returns (Round memory) { return rounds[a]; }

    function _agency(address who) internal view returns (uint256) {
        uint256 id = agencyId[who];
        if (id == 0) revert NotAllowed();
        return id - 1;
    }

    function _allProcessed() internal view returns (bool) {
        for (uint256 a; a < agencies.length; a++)
            if (rounds[a].status == Status.AwaitingProof || rounds[a].status == Status.Active) return false;
        return true;
    }
}
