// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// Test money only. On BSC testnet, use Zama's official confidential test stablecoin instead.
contract MockCUSD is ZamaMultiChainConfig, ERC7984 {
    constructor() ERC7984("Mock Confidential USD", "mcUSD", "") {}
    function mint(address to, uint64 amount) external { _mint(to, FHE.asEuint64(amount)); }
}
