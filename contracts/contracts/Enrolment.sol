// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint32, euint64, externalEbool, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// The programme this contract enrols families into. Aegis.sol and AegisFair.sol both fit.
interface IProgramme {
    function registrar() external view returns (address);
    function auditor() external view returns (address);
    function treasury() external view returns (address);
    function token() external view returns (address);
    function agencies(uint256) external view returns (address);
    function agencyId(address) external view returns (uint256);
    function enrol(address wallet, externalEuint8 size, externalEbool[] calldata coverage, bytes calldata proof) external;
    function lock() external;
}

/// @title Joint enrolment: several desks, one hidden list
/// @notice Prototype, unaudited. Each desk enrols the families it meets, and nobody ever holds the whole list.
///         A person on two lists keeps one limit, and the agencies from both enrolments count towards it.
///         No desk, agency or observer is told who that is.
/// @dev This contract is the programme's registrar. The tag is a keyed hash of an ID number, made at the desk, so
///      the number never leaves the desk, not even encrypted. Matched or not, every entry takes the same public steps.
///      Desks are trusted to check people, but not to see each other's lists.
contract Enrolment is ZamaMultiChainConfig {
    struct Entry {
        address wallet; // a new card from the desk
        uint8 desk;
        euint64 tag;
        euint8 size;
        euint8 cover; // one bit per agency
        ebool repeated; // another desk enrolled this person earlier
    }

    struct Review {
        bool started;
        bool done;
        uint256 left; // earlier entries still to check
        euint32 first; // the earliest entry with the same tag, counted from 1. Zero if there is none
    }

    uint256 public constant MAX_ENTRIES = 1_000; // the work grows with the square of the list
    uint32 public constant MIN_SHOWN = 5; // a smaller number of repeats is never made public

    uint256 public immutable agencyCount;
    uint256 public immutable maxPerDesk;
    uint64 public immutable enrolBy; // desks can enrol until then
    address public immutable organiser; // names the programme once and has no other power
    address[] public desks;
    mapping(address desk => uint256 indexPlusOne) public deskId;
    mapping(address desk => uint256) public enrolledBy;
    mapping(address desk => bool) public finished;
    uint256 public finishedDesks;

    IProgramme public programme;
    Entry[] internal entries;
    mapping(address wallet => bool) public registered;
    uint256 public comparing; // the entry being compared
    uint256 public against; // the earlier entry it is compared with next
    uint256 public sent; // entries already in the programme
    mapping(uint256 entry => Review) internal reviews;
    euint32 internal repeats;
    euint32 internal shown;

    event ProgrammeSet(address programme);
    event Registered(uint256 indexed entry, uint256 indexed desk, address wallet);
    event DeskFinished(uint256 desk);
    event Compared(uint256 comparing, uint256 against);
    event Sent(uint256 entries);
    event Reviewed(uint256 indexed entry);
    event RepeatsOpened();

    error NotAllowed();
    error WrongStage();
    error BadInput();

    constructor(address[] memory desks_, uint256 agencyCount_, uint256 maxPerDesk_, uint64 enrolBy_) {
        if (desks_.length < 2 || desks_.length > 255 || agencyCount_ < 2 || agencyCount_ > 8 || enrolBy_ <= block.timestamp) revert BadInput();
        if (maxPerDesk_ == 0 || maxPerDesk_ > MAX_ENTRIES / desks_.length) revert BadInput();
        for (uint256 d; d < desks_.length; d++) {
            if (desks_[d] == address(0) || deskId[desks_[d]] != 0) revert BadInput();
            desks.push(desks_[d]);
            deskId[desks_[d]] = d + 1;
        }
        (agencyCount, maxPerDesk, enrolBy, organiser) = (agencyCount_, maxPerDesk_, enrolBy_, msg.sender);
        repeats = FHE.asEuint32(0);
        FHE.allowThis(repeats);
    }

    /// @notice The programme must already name this contract as its registrar.
    function setProgramme(IProgramme programme_) external {
        if (msg.sender != organiser) revert NotAllowed();
        if (address(programme) != address(0)) revert WrongStage();
        if (programme_.registrar() != address(this) || programme_.agencies(agencyCount - 1) == address(0)) revert BadInput();
        try programme_.agencies(agencyCount) returns (address) { revert BadInput(); } catch {}
        programme = programme_;
        emit ProgrammeSet(address(programme_));
    }

    // --- 1. Each desk enrols its own families ---

    function register(address wallet, externalEuint64 tag, externalEuint8 size, externalEuint8 cover, bytes calldata proof) external {
        uint256 desk = deskId[msg.sender];
        if (desk == 0) revert NotAllowed();
        if (address(programme) == address(0) || enrolmentOver() || finished[msg.sender]) revert WrongStage();
        if (registered[wallet] || _unusable(wallet) || enrolledBy[msg.sender] == maxPerDesk) revert BadInput();
        registered[wallet] = true;
        ++enrolledBy[msg.sender];
        Entry storage e = entries.push();
        (e.wallet, e.desk) = (wallet, uint8(desk));
        e.tag = FHE.fromExternal(tag, proof);
        e.size = FHE.fromExternal(size, proof);
        e.cover = FHE.fromExternal(cover, proof);
        e.repeated = FHE.asEbool(false);
        FHE.allowThis(e.tag);
        FHE.allowThis(e.size);
        FHE.allowThis(e.cover);
        FHE.allowThis(e.repeated);
        emit Registered(entries.length - 1, desk - 1, wallet);
    }

    function finish() external {
        uint256 desk = deskId[msg.sender];
        if (desk == 0) revert NotAllowed();
        if (finished[msg.sender]) revert WrongStage();
        finished[msg.sender] = true;
        ++finishedDesks;
        emit DeskFinished(desk - 1);
    }

    function enrolmentOver() public view returns (bool) {
        return finishedDesks == desks.length || block.timestamp >= enrolBy;
    }

    // --- 2. Compare: anyone can run it, in one fixed public order ---

    /// @dev A desk sees its own repeats before it sends them, so two entries of one desk are not compared.
    function compare(uint256 expectedComparing, uint256 expectedAgainst, uint256 count) external {
        (uint256 i, uint256 j) = (comparing, against);
        if (i != expectedComparing || j != expectedAgainst || i == entries.length) revert WrongStage();
        if (count == 0) revert BadInput();
        euint8 none = FHE.asEuint8(0);
        while (count > 0 && i < entries.length) {
            Entry storage later = entries[i];
            (uint8 desk, euint64 tag, euint8 cover, ebool repeated) = (later.desk, later.tag, later.cover, later.repeated);
            for (; j < i && count > 0; j++) {
                Entry storage earlier = entries[j];
                if (earlier.desk == desk) continue;
                ebool same = FHE.eq(earlier.tag, tag);
                repeated = FHE.or(repeated, same);
                earlier.cover = FHE.or(earlier.cover, FHE.select(same, cover, none));
                FHE.allowThis(earlier.cover);
                --count;
            }
            later.repeated = repeated;
            FHE.allowThis(repeated);
            if (j < i) break;
            repeats = FHE.add(repeats, FHE.asEuint32(repeated));
            (i, j) = (i + 1, 0);
        }
        FHE.allowThis(repeats);
        (comparing, against) = (i, j);
        emit Compared(i, j);
    }

    // --- 3. Send every entry to the programme. A repeated one goes in with an encrypted size of zero ---

    function send(uint256 count) external {
        uint256 total = entries.length;
        uint256 i = sent;
        if (!enrolmentOver() || total == 0 || comparing != total || i == total) revert WrongStage();
        if (count == 0) revert BadInput();
        euint8 none = FHE.asEuint8(0);
        for (; i < total && count > 0; (i++, count--)) {
            Entry storage e = entries[i];
            euint8 size = FHE.select(e.repeated, none, e.size);
            FHE.allowTransient(size, address(programme));
            externalEbool[] memory coverage = new externalEbool[](agencyCount);
            for (uint256 a; a < agencyCount; a++) {
                ebool covered = FHE.ne(FHE.and(e.cover, uint8(1 << a)), uint8(0));
                FHE.allowTransient(covered, address(programme));
                coverage[a] = FHE.toExternal(covered);
            }
            programme.enrol(e.wallet, FHE.toExternal(size), coverage, "");
        }
        sent = i;
        emit Sent(i);
        if (i == total) {
            FHE.allow(repeats, programme.auditor());
            programme.lock();
        }
    }

    // --- 4. A family whose card has no limit may have lost an earlier card. Its desk can ask for a review ---

    /// @notice Tells the auditor, and only the auditor, which earlier entry is the same person. The auditor can then
    ///         ask that desk to help. Everyone can see that a review was asked for.
    function review(uint256 entry, uint256 count) external {
        if (entry >= comparing) revert WrongStage();
        Entry storage e = entries[entry];
        if (deskId[msg.sender] != e.desk) revert NotAllowed();
        Review storage r = reviews[entry];
        if (r.done) revert WrongStage();
        if (count == 0) revert BadInput();
        uint256 left = r.started ? r.left : entry;
        euint32 first = r.started ? r.first : FHE.asEuint32(0);
        // From the newest to the oldest, so the oldest match is the one that stays.
        for (; left > 0 && count > 0; left--) {
            Entry storage earlier = entries[left - 1];
            if (earlier.desk == e.desk) continue;
            first = FHE.select(FHE.eq(earlier.tag, e.tag), FHE.asEuint32(uint32(left)), first);
            --count;
        }
        (r.started, r.left, r.first) = (true, left, first);
        FHE.allowThis(first);
        if (left == 0) {
            r.done = true;
            FHE.allow(first, programme.auditor());
            emit Reviewed(entry);
        }
    }

    // --- 5. Optional: show how many people were on two lists, never fewer than MIN_SHOWN ---

    function openRepeats() external {
        if (address(programme) == address(0) || msg.sender != programme.auditor()) revert NotAllowed();
        if (sent == 0 || sent != entries.length || FHE.isInitialized(shown)) revert WrongStage();
        shown = FHE.select(FHE.ge(repeats, MIN_SHOWN), repeats, FHE.asEuint32(0));
        FHE.allowThis(shown);
        FHE.makePubliclyDecryptable(shown);
        emit RepeatsOpened();
    }

    /// @dev The programme refuses these wallets, and one refusal would stop every later entry.
    function _unusable(address wallet) private view returns (bool) {
        return wallet == address(0) || wallet == address(this) || wallet == address(programme) || wallet == programme.token()
            || wallet == programme.auditor() || wallet == programme.treasury() || programme.agencyId(wallet) != 0 || deskId[wallet] != 0;
    }

    // --- Views return ciphertext handles only ---

    function entryCount() external view returns (uint256) { return entries.length; }
    function entryOf(uint256 entry) external view returns (Entry memory) { return entries[entry]; }
    function reviewOf(uint256 entry) external view returns (Review memory) { return reviews[entry]; }
    function repeatsHandle() external view returns (euint32) { return repeats; }
    function shownHandle() external view returns (euint32) { return shown; }
}
