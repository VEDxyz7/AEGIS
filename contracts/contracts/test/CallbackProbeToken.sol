// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {MockCUSD} from "../MockCUSD.sol";
import {Aegis} from "../Aegis.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @dev Tests reentrant entry with an impossible agency ID. The callback cannot move funds.
contract CallbackProbeToken is MockCUSD {
    bytes4 public callbackError;

    function confidentialTransferFrom(address from, address to, euint64 amount) public override returns (euint64) {
        _probe(msg.sender);
        return super.confidentialTransferFrom(from, to, amount);
    }

    function confidentialTransfer(address to, euint64 amount) public override returns (euint64) {
        _probe(msg.sender);
        return super.confidentialTransfer(to, amount);
    }

    function _probe(address programme) private {
        (bool ok, bytes memory result) = programme.call(abi.encodeCall(Aegis.cancelUnconfirmed, (type(uint256).max)));
        callbackError = ok || result.length < 4 ? bytes4(0) : bytes4(result);
    }
}
