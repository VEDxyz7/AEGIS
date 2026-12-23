// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";

/// @title Private spending: several shops behind one public address
/// @notice Prototype, unaudited. A family pays a shop with one confidential transfer to this contract. Everyone sees
///         that a wallet paid one of the shops. Only the family and that shop learn which one, and how much.
/// @dev The family encrypts one number. Money has two decimals and the token has six, so the lowest four bits of an
///      amount are free. They carry the shop number. One number needs one proof and one transaction.
///      The shop number then goes back to the family as change. Otherwise the last digits of the money it has left
///      would name the shop to whoever receives that money next, such as the cash agent.
///      Every payment and every pay-out takes the same public steps for every shop.
contract Shops is ZamaMultiChainConfig, IERC7984Receiver {
    uint256 public constant MIN_SHOPS = 5; // "one of two shops" would tell almost everything
    uint256 public constant MAX_SHOPS = 10; // the work of one payment and one pay-out grows with each shop
    uint8 private constant SHOP_BITS = 15;
    uint64 private constant MONEY_BITS = ~uint64(SHOP_BITS);

    struct Payment {
        address from;
        uint64 previous; // this family's payment before this one, or zero
        uint32 time; // as public as the transaction. Kept here so nobody has to search old blocks for it
        euint64 paid; // the amount with the shop number in it, for the family alone. Zero if nobody was paid
    }

    IERC7984 public immutable token;
    address[] internal shops;
    mapping(address shop => uint256 number) public shopNumber; // counted from 1, zero for anyone else
    uint64 public payments; // the last payment's number, counted from 1
    mapping(uint256 payment => Payment) internal records;
    mapping(address family => uint64 payment) public lastPaymentOf;
    mapping(uint256 payment => mapping(uint256 number => euint64)) internal parts;
    mapping(uint256 number => euint64) internal totals; // money waiting for the next pay-out

    event Paid(uint256 indexed payment, address indexed from);
    event PaidOut();

    error NotAllowed();
    error BadInput();

    constructor(IERC7984 token_, address[] memory shops_) {
        if (address(token_).code.length == 0 || shops_.length < MIN_SHOPS || shops_.length > MAX_SHOPS) revert BadInput();
        token = token_;
        for (uint256 i; i < shops_.length; i++) {
            address shop = shops_[i];
            if (shop == address(0) || shop == address(this) || shop == address(token_) || shopNumber[shop] != 0) revert BadInput();
            shops.push(shop);
            shopNumber[shop] = i + 1;
            _keep(i + 1, FHE.asEuint64(0));
        }
    }

    /// @notice The token calls this when a family pays. The money is already here.
    /// @return known False for a number that belongs to no shop. The token then sends the money back.
    function onConfidentialTransferReceived(address, address from, euint64 amount, bytes calldata data) external returns (ebool known) {
        if (msg.sender != address(token)) revert NotAllowed();
        if (data.length != 0) revert BadInput(); // everyone could read it
        uint64 payment = ++payments;
        euint8 chosen = FHE.and(FHE.asEuint8(amount), SHOP_BITS);
        // Zero wraps around to 255, so one comparison refuses both zero and a number that is too high.
        known = FHE.lt(FHE.sub(chosen, uint8(1)), uint8(shops.length));
        FHE.allowTransient(known, msg.sender);
        euint64 nothing = FHE.asEuint64(0);
        euint64 paid = FHE.select(known, amount, nothing);
        FHE.allowThis(paid); // Zama opens a value for a person only if this contract may use it too
        FHE.allow(paid, from);
        records[payment] = Payment(from, lastPaymentOf[from], uint32(block.timestamp), paid);
        lastPaymentOf[from] = payment;
        euint64 price = FHE.and(paid, MONEY_BITS);
        for (uint256 n = 1; n <= shops.length; n++) {
            euint64 part = FHE.select(FHE.eq(chosen, uint8(n)), price, nothing);
            parts[payment][n] = part;
            FHE.allowThis(part);
            FHE.allow(part, shops[n - 1]);
            _keep(n, FHE.add(totals[n], part));
        }
        euint64 change = FHE.and(paid, uint64(SHOP_BITS));
        FHE.allowTransient(change, msg.sender);
        token.confidentialTransfer(from, change);
        emit Paid(payment, from);
    }

    /// @notice Sends every shop what it earned, all in one transaction, so nobody sees which shops had customers.
    ///         Anyone can call it.
    function payOut() external {
        for (uint256 n = 1; n <= shops.length; n++) {
            euint64 total = totals[n];
            FHE.allowTransient(total, address(token));
            euint64 sent = token.confidentialTransfer(shops[n - 1], total);
            _keep(n, FHE.sub(total, sent));
        }
        emit PaidOut();
    }

    function _keep(uint256 number, euint64 total) internal {
        totals[number] = total;
        FHE.allowThis(total);
        FHE.allow(total, shops[number - 1]);
    }

    // --- Public reads. A handle is only a reference. Zama's access list decides who can open it ---

    function shopList() external view returns (address[] memory) { return shops; }
    /// @notice A family's own receipt. Follow `previous` for the earlier ones.
    function paymentOf(uint256 payment) external view returns (Payment memory) { return records[payment]; }
    /// @notice Every shop gets a number for every payment. It is zero unless the payment was for that shop.
    function partOf(uint256 payment, uint256 number) external view returns (euint64) { return parts[payment][number]; }
    function totalOf(uint256 number) external view returns (euint64) { return totals[number]; }
}
