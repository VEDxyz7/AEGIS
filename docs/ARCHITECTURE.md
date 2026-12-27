# Architecture

One contract is one programme: one kind of cost, one period, one fixed set of rules. Everything that could tell something about a family is encrypted with Zama's FHEVM and stays encrypted while the contract calculates.

| Part | Where | What it does |
| --- | --- | --- |
| Programme | [`Aegis.sol`](../contracts/contracts/Aegis.sol) | One hidden limit per family, several paying agencies |
| Joint programme | [`AegisFair.sol`](../contracts/contracts/AegisFair.sol), [`Enrolment.sol`](../contracts/contracts/Enrolment.sol) | Several registration desks, one hidden list, and a fair split of the cost. [Details](JOINT_PROGRAMME.md) |
| Shops | [`Shops.sol`](../contracts/contracts/Shops.sol) | Several shops behind one public address. [Details](SPENDING.md) |
| Gifts | [`Gifts.sol`](../contracts/contracts/Gifts.sol) | Counts Zcash gifts and proves where their value went. [Details](GIFTS.md) |
| Operator commands and keeper | [`contracts/scripts/`](../contracts/scripts/) | Run a programme, continue after an interruption, and check the result |
| Website | [`web/`](../web/) | Shows public activity and opens private numbers for their owner. [Details](WEB_APP.md) |
| Simulation | [`simulation/`](../simulation/) | Compares three rules with made-up families, offline. [Data](DATA.md) |
| Zcash tools | [`zcash-test/`](../zcash-test/) | The donor's page and a wallet that can only look |

Money is a confidential token of the ERC-7984 standard. On BSC testnet this is Zama's test token cUSDCMock. Local tests use `MockCUSD.sol`, which anyone can mint.

## One programme, step by step

| Stage | Functions and state |
| --- | --- |
| Register | The registrar calls `enrol` for each wallet with an encrypted family size and one encrypted yes or no per agency, then `lock`. The contract works out the hidden limit. After the lock each agency can open its own number of covered people |
| Fund | An agency allows the contract to move its tokens and calls `fund` with an encrypted offer for one person. The contract collects exactly the offer times the covered people, or nothing. Zama signs one public yes or no, and `confirmFunding` checks the signature. After a no, the agency can try again |
| Pay | Anyone can call `process` for the next families of the round. Every family gets exactly one token transfer, covered or not. The amount is the smaller of the offer and what is left under the limit |
| Settle | After closing, anyone can call `settle`. The contract sends the unspent money back only if at least `minGroup` families were paid in full and at least `minGroup` were reduced. Otherwise it sends an encrypted zero |
| Sweep | After a public delay, `sweep` sends all money that was held back to the agreed treasury, in one pooled transfer |
| Recover | If the proof for a deposit never arrives, `cancelUnconfirmed` returns the deposit after closing and a public delay |

The rules of a programme are fixed when it is deployed: token, roles, limit for one person, `minGroup`, closing time and delays. In a real programme the deployer and the registrar must be wallets that several people control together. The demo uses delays of two minutes. A real one would use about 30 days for the sweep and one day for a recovery.

## Why the numbers cannot go wrong

- **The total never passes the limit.** Each request is at most what is left, and the contract adds the amount that the token reports as sent, not the amount that was asked for. Tests check this with 20 random orders of three agencies.
- **The sums fit.** A family counts at most 10 people. A programme holds at most 100,000 families. The constructor refuses a limit that could make any sum larger than an encrypted 64-bit number.
- **Nothing is paid twice.** `process` names the position it expects. A repeated or old call fails.
- **Rounds run one after another,** in the order in which their funding was confirmed. A round that still waits for its proof does not block the others. Agencies agree on their order outside the contract.
- **No hidden value steers a public step.** The contract never stops, skips or writes an event because of an encrypted number. [Privacy](PRIVACY.md)

## Versions

All versions are pinned. Node 24 runs the TypeScript scripts directly.

| Package | Version |
| --- | --- |
| Solidity | 0.8.28, Cancun, optimizer with 800 runs |
| `@fhevm/solidity` | 0.14.9 |
| `@fhevm/sdk` | 0.14.10 |
| `@fhevm/hardhat-plugin-v3` | 0.14.2 |
| `@zama-fhe/sdk` | 3.10.0 |
| `@openzeppelin/confidential-contracts` | 0.5.3 |
| Hardhat | 3.25.0 |
| Next.js, React | 16.5.3, 19.3.1 |
| `@nymproject/mix-fetch` | 3.1.2 |
| `@rhea-finance/zcash-wallet-adapter` | 0.2.13 |

OpenZeppelin's package asks for `@fhevm/solidity` 0.11.1. We use it with 0.14.9 through an override in `package.json`. Our tests and the live runs cover this combination, but OpenZeppelin does not officially support it.

A second override lifts `zod` to 4.6.7, because the older version had a [known weakness](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). Some development tools still report others. They are not part of the website or the contracts.

## BSC testnet

Chain ID **97**. The contracts use `ZamaMultiChainConfig`, which picks the right addresses by chain. The Zama relayer is `https://relayer.testnet.zama.org`. `npm run aegis -- check-network` in `contracts/` reads these contracts and sends nothing.

| Zama component | Address |
| --- | --- |
| Access list (ACL) | `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` |
| FHEVM executor | `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` |
| Input verifier | `0xDd378841F0125656b97818d9d371e1027Df4c424` |
| KMS verifier | `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` |
| Protocol config | `0xC320dd3d4e15D8E4c20dff42fE09Aa936A88b3ED` |
| Compute limit (HCU) | `0x7bDfa66E82659de3e47C6bc69E97B82f7142441E` |
| Gateway, decryption | `0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478` |
| Gateway, input check | `0x483b9dE06E4E4C7D35CCf5837A1668487406D955` |
| Confidential token registry | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` |
| Test token cUSDCMock | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| Its public test token USDCMock | `0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc` |

Sources: [Zama's chain table](https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc#testnet-bnb_smart_chain_testnet), [Zama's protocol registry](https://github.com/zama-ai/protocol-registry/blob/main/testnet.md#bsc-testnet-bsc_testnet) and [Zama's launch on BNB Chain](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem). The addresses of our own contracts are in the [testnet results](TESTNET_RESULTS.md).
