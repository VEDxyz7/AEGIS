# Architecture

One contract deployment represents one programme, expense and period. The components are the AEGIS contract, an ERC-7984 confidential stablecoin, Zama encryption and decryption, a keeper, the [four web screens](PRODUCT.md#users-and-workflow) and an independent off-chain simulator. Use the reference `MockCUSD` for local tests. It has unrestricted minting and uses `ZamaEthereumConfig`.

## Reference contract

[`Aegis.sol`](../reference/contracts/Aegis.sol) fixes token, registrar, auditor, treasury, agencies, cap, `minGroup` and `closesAt` in the constructor. Reference production notes call for multisig wallets for deployment and enrolment. See [role permissions](PRIVACY.md#access).

| Stage | Functions and state |
| --- | --- |
| Roster | Registrar calls `enrol(wallet, coverage, proof)` before `lock()`. It writes encrypted flags, initial received totals and per-agency coverage aggregates. Lock exposes each aggregate to its own agency. |
| Funding | An agency sets AEGIS as token operator and calls `fund(offer, proof)`. From `None`, before closing and after lock, the contract clamps the encrypted rate to `cap`, requests rate × covered households, records the token's returned amount and enters `AwaitingProof`. Anyone can call `confirmFunding` with Zama's signed result. A verified yes enters `Active`. A verified no returns to `None` for retry within the funding window. All-or-zero funding depends on the token transfer semantics. |
| Processing | Anyone can call `process(agency, count)`. The keeper drives the public cursor in `Active`; each household gets one token transfer per round, with the intended amount selected in ciphertext. The reported transfer updates encrypted received, round balance and full/reduced counts. The last batch enters `Done` and grants aggregate access to the auditor. Rounds can interleave. |
| Settlement | Anyone can call `settle(agency)` after closing once no round is `Active` or `AwaitingProof`. A `Done` round selects its refund in ciphertext using the full and reduced household thresholds and enters `Settled`. `sweep()` sends a single pooled transfer to the treasury at or after `closesAt + 30 days`, once all started rounds are settled. |
| Reads | `householdCount`, `receivedOf`, `coverageOf` and `roundOf` expose public state and ciphertext handles. The family can decrypt its receipt and total via the token and AEGIS permissions respectively. |

Production flow uses encrypted inputs bound to the contract and sender, verified funding proofs and recipient-authorised user decryption. Public keeper inputs are the round ID, batch count and public state. An awaiting proof must be confirmed for settlement to proceed. See the [approved funding disclosure](PRIVACY.md#public-decryption).

## Per-person change

Enrolment clamps the encrypted `euint8` size to 10 and stores the family limit and covered people per agency. Zero-size families have zero covered people and are excluded from both refund groups. The capped rate × covered people determines funding and the household offer. The token's returned amount determines the full-payment count and updates the family total. A batch must name the current public cursor, which rejects stale or repeated work. See [decryption permissions](PRIVACY.md#access).

The public roster ceiling is 100,000 households. The constructor requires `cap <= uint64.max / 100000 / 10 / agencyCount`, so the sum of the maximum deposits, any covered-people total and each family limit fit in encrypted `uint64`. The cursor fits in `uint32`. At six decimals, the demo cap is 12,300,000,000 base units per person and 123,000,000,000 for ten people. The remaining-room subtraction uses the invariant `received <= limit`. It holds because every request is at most the remaining room and the configured token reports at most the request. Local tests check this invariant across interleaved batches.

## Sweep delay

Make the sweep delay a publicly readable immutable constructor setting. Use 30 days by default in production deployment configuration and minutes in the demo. Sweep only once the delay after closing has elapsed and all started rounds are settled.

## Versions and network checks

- Baseline Hardhat config uses Solidity 0.8.28, Cancun, optimizer runs 800 and local chain 31337. The [manifest](../reference/package.json) and [lockfile](../reference/package-lock.json) pin the baseline dependency set, including FHEVM Solidity 0.11.1, Hardhat plugin and mock-utils 0.4.2, OpenZeppelin confidential contracts 0.5.3 and relayer SDK 0.4.1. Both reference contracts use Ethereum configuration.
- Use the [migration plan](MIGRATION.md#version-pins) for package pins and the [sourced BSC testnet settings](MIGRATION.md#bsc-testnet-settings) for chain configuration and addresses. Recheck the addresses against Zama's official docs and confirm the deployed contracts before use. Never invent an address.

## Proposed folders

`contracts/` and `test/` for the working Hardhat project, `test/fixtures/` for contract and simulator cases, `scripts/` for authorised deployment and keeper entry points, `sim/` for the seeded simulator, `web/` for the four screens, and `docs/` for memory and delivery notes. Keep [reference](../reference/) intact.
