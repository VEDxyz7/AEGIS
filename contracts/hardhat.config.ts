import fhevmPlugin from '@fhevm/hardhat-plugin-v3';
import mochaEthers from '@nomicfoundation/hardhat-toolbox-mocha-ethers';
import { defineConfig } from 'hardhat/config';

export default defineConfig({
  plugins: [mochaEthers, fhevmPlugin],
  solidity: {
    version: '0.8.28',
    settings: { evmVersion: 'cancun', optimizer: { enabled: true, runs: 800 } },
  },
  networks: {
    hardhatMainnet: { type: 'edr-simulated', chainType: 'l1', chainId: 31337, accounts: { count: 80 } },
    localhost: { type: 'http', chainType: 'l1', chainId: 31337,
      url: process.env.AEGIS_LOCAL_RPC_URL || 'http://127.0.0.1:8545' },
  },
});
