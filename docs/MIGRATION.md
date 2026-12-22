# Migration

## Version pins

The working contracts package uses the [migration reference manifest](../migration-reference/package.json) on Node 24 and keeps its exact pins and override. Hardhat 3.25.0, the FHEVM v3 plugin 0.14.2, FHEVM SDK 0.14.10 and FHEVM Solidity 0.14.9 ran the [nine original tests](PROGRESS.md#phase-1-migration). OpenZeppelin Confidential Contracts 0.5.3 declares FHEVM Solidity 0.11.1 as its peer. The manifest's override uses 0.14.9 with the unmodified OpenZeppelin package. This combination has local test coverage and no official OpenZeppelin support declaration.

The local tests use the plugin runtime. App and keeper live clients use stable `@zama-fhe/sdk@3.10.0`. The installed high-level SDK exports a BSC testnet preset. Zama's changelog recommends an alpha client for protocol v0.14 testnet, so the pinned stable client's live encryption, verification and decryption remain acceptance checks for the operator. [Zama protocol changelog](https://docs.zama.org/protocol/changelog)

## Zod advisory

The previous runtime audit reached `zod@3.25.76` through `@zama-fhe/sdk@3.10.0` → `viem@2.58.15` → `abitype@1.2.3` and its optional Zod peer. That peer accepts `^3.22.0 || ^4.0.0`. The SDK's own Zod was already on `4.6.7`. The advisory describes memory exhaustion in array validation and lists `4.6.6` as patched. [GitHub advisory GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)

The CLI has no app-level import of `abitype/zod`. Module tracing of its SDK and adapter imports did not load that entry point. A direct smoke test loaded it successfully with patched Zod and parsed a valid ABI. A scoped npm override now resolves `abitype`'s Zod to `4.6.7`. A clean `npm ci` and both suites passed, and `npm audit --omit=dev` found zero vulnerabilities. The full graph still reports 14 high and three moderate advisories in development dependencies, including Hardhat packages with Zod 3 peers. Keep the existing toolchain pins and rerun audits for the future independent web package. Live relayer code paths remain untested.

## BSC testnet settings

Chain ID **97**, Solidity config **`ZamaMultiChainConfig`**, SDK preset **`bscTestnet`**, Foundry alias **`bnb_smart_chain_testnet`**. The shared relayer is `https://relayer.testnet.zama.org`. Its BSC preset requires no API key. The network's listed public RPC is `https://data-seed-prebsc-1-s1.bnbchain.org:8545`. The SDK's gateway chain ID is `10901`. [Solidity package](https://registry.npmjs.org/@fhevm%2fsolidity/0.14.9) · [Zama SDK configuration](https://docs.zama.org/protocol/sdk/guides/configuration) · [Zama chain and relayer table](https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc#testnet-bnb_smart_chain_testnet) · [SDK preset package](https://registry.npmjs.org/@fhevm%2fsdk/0.14.10) · [BNB network settings](https://docs.bnbchain.org/bnb-smart-chain/developers/wallet-configuration/)

| Component | Address | Source |
| --- | --- | --- |
| Host ACL | `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` | [Zama chain table](https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc#testnet-bnb_smart_chain_testnet) |
| Host FHEVM executor / coprocessor | `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` | [Zama chain table](https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc#testnet-bnb_smart_chain_testnet) |
| Host input verifier | `0xDd378841F0125656b97818d9d371e1027Df4c424` | [Zama chain table](https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc#testnet-bnb_smart_chain_testnet) |
| Host KMS verifier | `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` | [Zama chain table](https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc#testnet-bnb_smart_chain_testnet) |
| Host protocol config | `0xC320dd3d4e15D8E4c20dff42fE09Aa936A88b3ED` | [Zama chain table](https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc#testnet-bnb_smart_chain_testnet) |
| Host HCU limit | `0x7bDfa66E82659de3e47C6bc69E97B82f7142441E` | [Zama protocol registry](https://github.com/zama-ai/protocol-registry/blob/main/testnet.md#bsc-testnet-bsc_testnet) |
| Gateway decryption | `0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478` | [Zama chain table](https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc#testnet-bnb_smart_chain_testnet) |
| Gateway input verification | `0x483b9dE06E4E4C7D35CCf5837A1668487406D955` | [Zama chain table](https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc#testnet-bnb_smart_chain_testnet) |
| Confidential token registry | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` | [Zama BSC launch](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem) · [Zama registry](https://github.com/zama-ai/protocol-registry/blob/main/testnet.md#bsc-testnet-bsc_testnet) |
| cUSDCMock | `0xbD875FBC6048461f703691793049Da082CeF9e78` | [Zama BSC launch](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem) · [Zama registry](https://github.com/zama-ai/protocol-registry/blob/main/testnet.md#bsc-testnet-bsc_testnet) |
| USDCMock underlying | `0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc` | [Zama BSC launch](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem) |

Fund the gas-paying test wallets with tBNB from the [official BNB Chain faucet](https://www.bnbchain.org/en/testnet-faucet). For agency balances, acquire the exact USDCMock underlying listed above, approve the official wrapper, then shield into cUSDCMock. The project brief specifies public minting of up to 1,000,000 tokens per call and six decimals. Minting and shielding on BSC testnet are **not tested**. Generic faucet USDC can only be used after confirming its contract address matches the underlying. [Zama BSC launch](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem) · [Zama SDK shielding guide](https://docs.zama.org/protocol/sdk/getting-started/quick-start) · [BNB faucet docs](https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/)

## Migration order and risks

1. Preserve the original tests on the pinned local stack and measure batch costs. The migrated contracts use `ZamaMultiChainConfig`.
2. Introduce per-person amounts and remeasure. Keep the requested and transferred amounts distinct for accounting and preserve the funding proof and decryption checks.
3. Check live configuration by read-only RPC. Validate unit conversions and token funding, proof handling, encrypted zero transfers and refunds locally before seeking separate deployment approval. This work sends no public-network transactions.
