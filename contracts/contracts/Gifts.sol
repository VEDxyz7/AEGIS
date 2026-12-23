// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Aegis} from "./Aegis.sol";

/// @title Private gifts: hidden donations, counted in public
/// @notice Prototype, unaudited. One deployment = one giving round for one agency in one AEGIS programme.
///         Donors give in Zcash, so nobody sees who gave. The programme's auditor holds the agency's
///         view-only Zcash key: it can read gifts but never spend them. It records each gift here.
/// @dev Aegis.sol is only read, never changed. Every amount stays encrypted. Two things can become
///      public: the total, if the agency chooses, and one yes/no about where the money went.
contract Gifts is ZamaMultiChainConfig {
    enum Answer { None, Waiting, Yes, No }

    uint256 public constant MIN_GIFTS = 5; // a round cannot close, so its total cannot open, below this
    uint256 public constant MAX_GIFTS = 1_000;
    uint64 public constant MAX_GIFT = 1e12; // zatoshi, 10,000 ZEC
    // The value of a full round then fits in half of an encrypted uint64, so no sum below can wrap.
    uint64 public constant MAX_RATE = type(uint64).max / 2 / MAX_GIFT / uint64(MAX_GIFTS);

    Aegis public immutable programme;
    uint256 public immutable agencyIndex;
    address public immutable agency; // receives the gifts and funds the aid round
    address public immutable auditor; // records the gifts

    uint256 public count;
    bool public closed;
    uint64 public rate; // public value of one zatoshi in token base units, set by the auditor at closing
    uint64 public openedTotal; // zatoshi, zero until opened
    bool public totalConfirmed; // distinguishes an opened zero from a total not yet confirmed
    Answer public answer;

    mapping(address receipt => euint64) internal gifts;
    euint64 internal total;
    euint64 internal deposit; // what the agency put into the aid round
    euint64 internal unspent; // what was left after every household was processed
    ebool internal paidOut;

    event Counted(address indexed receipt);
    event Closed(uint256 gifts, uint64 rate);
    event TotalOpened(uint64 zatoshi);
    event RoundNoted(bool finished);
    event ProofRequested();
    event Answered(bool paidOut);

    error NotAllowed();
    error WrongStage();
    error BadInput();

    constructor(Aegis programme_, uint256 agencyIndex_) {
        programme = programme_;
        agencyIndex = agencyIndex_;
        agency = programme_.agencies(agencyIndex_);
        auditor = programme_.auditor();
        total = FHE.asEuint64(0);
        FHE.allowThis(total);
    }

    // --- 1. Count: one encrypted amount per gift, readable only with that donor's receipt ---

    /// @param receipts one fresh address per gift, made by the donor's page and sent in the Zcash memo.
    ///        It belongs to nobody on this chain. Its key can decrypt this one amount and nothing else.
    function record(address[] calldata receipts, externalEuint64[] calldata amounts, bytes calldata proof) external {
        if (msg.sender != auditor) revert NotAllowed();
        if (closed) revert WrongStage();
        if (receipts.length == 0 || receipts.length != amounts.length || count + receipts.length > MAX_GIFTS) revert BadInput();
        euint64 sum = total;
        for (uint256 i; i < receipts.length; i++) {
            address receipt = receipts[i];
            // A used receipt means this gift was already counted.
            if (receipt == address(0) || FHE.isInitialized(gifts[receipt])) revert BadInput();
            euint64 amount = FHE.min(FHE.fromExternal(amounts[i], proof), MAX_GIFT);
            gifts[receipt] = amount;
            FHE.allowThis(amount); // Zama lets a wallet decrypt only what the contract may use too
            FHE.allow(amount, receipt);
            sum = FHE.add(sum, amount);
            emit Counted(receipt);
        }
        total = sum;
        FHE.allowThis(sum);
        count += receipts.length;
    }

    function close(uint64 rate_) external {
        if (msg.sender != auditor) revert NotAllowed();
        if (closed || count < MIN_GIFTS) revert WrongStage();
        if (rate_ == 0 || rate_ > MAX_RATE) revert BadInput();
        closed = true;
        rate = rate_;
        emit Closed(count, rate_);
    }

    // --- 2. Optional: the agency may open the total, once, for at least MIN_GIFTS gifts ---

    function openTotal() external {
        if (msg.sender != agency) revert NotAllowed();
        if (!closed) revert WrongStage();
        FHE.makePubliclyDecryptable(total);
    }

    /// @notice Anyone can submit Zama's signed value.
    function confirmTotal(uint64 value, bytes calldata decryptionProof) external {
        if (!closed || totalConfirmed) revert WrongStage();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(total);
        FHE.checkSignatures(handles, abi.encode(value), decryptionProof);
        totalConfirmed = true;
        openedTotal = value;
        emit TotalOpened(value);
    }

    // --- 3. Prove: at least the value of the gifts was paid to families ---

    /// @notice Anyone notes two encrypted numbers of the aid round while Aegis still shows them:
    ///         the deposit before the first payment, and the money left after the last one.
    function note() external {
        Aegis.Round memory r = programme.roundOf(agencyIndex);
        if (r.status == Aegis.Status.Done) {
            unspent = r.left;
            emit RoundNoted(true);
        } else if ((r.status == Aegis.Status.AwaitingProof || r.status == Aegis.Status.Active) && r.next == 0) {
            deposit = r.left;
            emit RoundNoted(false);
        } else {
            revert WrongStage();
        }
    }

    /// @notice Works only after the agency shared its deposit and the auditor shared the money left,
    ///         each with one call to Zama's access list. Nobody can prove a round without their consent.
    /// @dev Written as deposit >= unspent + gifts, so a missing or stale deposit can only answer no.
    function prove() external {
        if (!closed || answer != Answer.None) revert WrongStage();
        if (!FHE.isAllowed(deposit, address(this)) || !FHE.isAllowed(unspent, address(this))) revert NotAllowed();
        paidOut = FHE.ge(deposit, FHE.add(unspent, FHE.mul(total, rate)));
        FHE.allowThis(paidOut);
        FHE.makePubliclyDecryptable(paidOut);
        answer = Answer.Waiting;
        emit ProofRequested();
    }

    /// @notice Anyone can submit Zama's signed yes/no.
    function confirmAnswer(bool yes, bytes calldata decryptionProof) external {
        if (answer != Answer.Waiting) revert WrongStage();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(paidOut);
        FHE.checkSignatures(handles, abi.encode(yes), decryptionProof);
        answer = yes ? Answer.Yes : Answer.No;
        emit Answered(yes);
    }

    // --- Views return ciphertext handles only. Zama's access list decides who can decrypt them. ---

    function giftOf(address receipt) external view returns (euint64) { return gifts[receipt]; }
    function totalHandle() external view returns (euint64) { return total; }
    function roundHandles() external view returns (euint64 deposited, euint64 left) { return (deposit, unspent); }
    function answerHandle() external view returns (ebool) { return paidOut; }
}
