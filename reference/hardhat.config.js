require("@nomicfoundation/hardhat-ethers");
require("@fhevm/hardhat-plugin");

module.exports = {
  solidity: { version: "0.8.28", settings: { optimizer: { enabled: true, runs: 800 }, evmVersion: "cancun" } },
  networks: { hardhat: { chainId: 31337 } },
  mocha: { timeout: 200000 },
};
