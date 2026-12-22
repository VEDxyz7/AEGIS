# Architecture

One deployment represents one programme, expense and period. The working components are the [AEGIS contract](../contracts/contracts/Aegis.sol), an ERC-7984 token, Zama encryption and decryption, the [keeper](../contracts/scripts/keeper.ts) and an [offline simulator](../simulation/). The [four-screen web app](WEB_APP.md) reads programme state and uses the connected wallet for role actions. Local tests use the unrestricted mint in `MockCUSD`. The working contracts use `ZamaMultiChainConfig`.

## Contract lifecycle

The constructor fixes the token, distinct programme roles, per-person cap, `minGroup`, closing time and sweep delay. Deployment and enrolment need independently controlled multisig roles in production. See [role permissions](PRIVACY.md#access).

| Stage | Functions and state |
| --- | --- |
| Roster | Registrar calls `enrol(wallet, size, coverage, proof)` before `lock()`. Enrolment sets the encrypted household limit and zero initial total. Lock grants each agency access to its own encrypted covered-people aggregate. |
| Funding | An agency sets AEGIS as token operator and calls `fund(offer, proof)`. It requests the capped rate × covered people, records the token's returned amount and enters `AwaitingProof`. A verified yes enters `Active`. A verified no returns to `None` for retry within the funding window. All-or-zero funding depends on the token. |
| Recovery | From `closesAt + cancelDelay`, anyone can call `cancelUnconfirmed(agency)` on an awaiting round. It enters `Cancelled` before the token call and returns the recorded deposit. A cancelled round rejects proofs and is excluded from sweep. |
| Processing | A verified yes appends the agency to the public processing queue. `processingRound()` returns its head. Anyone can call `process(agency, expectedNext, count)` for that round. Every household gets one token transfer. The last batch enters `Done`, grants aggregate access to the auditor and advances the queue. A round awaiting proof is outside the queue. |
| Settlement | Anyone can call `settle(agency)` after closing once no round is active or awaiting proof. A `Done` round selects its refund in ciphertext using the two household thresholds and enters `Settled`. `sweep()` sends a pooled transfer to the treasury once the delay has elapsed and all started rounds are settled or cancelled. |
| Reads | `householdCount`, `householdSizeOf`, `limitOf`, `receivedOf`, `coverageOf` and `roundOf` expose public state and ciphertext handles. Zama permissions control decryption. |

Encrypted inputs are bound to the contract and sender. The keeper reads the public queue head and its household cursor. An awaiting proof must be confirmed or cancelled for settlement to proceed. An agency can choose when to fund, so agencies must agree their intended order off-chain and coordinate proof confirmation. See the [approved funding disclosure](PRIVACY.md#public-decryption).

## Per-person change

Enrolment clamps the encrypted `euint8` size to 10 and stores the family limit and covered people per agency. Zero-size families have zero covered people and are excluded from both refund groups. The capped rate × covered people determines funding and the household offer. The token's returned amount determines the full-payment count and updates the family total. A batch must name the current public cursor, which rejects stale or repeated work. See [decryption permissions](PRIVACY.md#access).

The public roster ceiling is 100,000 households. The constructor requires `cap <= uint64.max / 100000 / 10 / agencyCount`, so the sum of the maximum deposits, any covered-people total and each family limit fit in encrypted `uint64`. The cursor fits in `uint32`. At six decimals, the demo cap is 12,300,000,000 base units per person and 123,000,000,000 for ten people. The remaining-room subtraction uses the invariant `received <= limit`. It holds because every request is at most the remaining room and the configured token reports at most the request. Local tests check this invariant across 20 seeded confirmation orders and varying batch sizes.

## Sweep delay

The sweep and unconfirmed-funding delays are public immutable constructor settings. The production configuration uses 30 days for sweep and one day for cancellation. The demo uses two minutes for each. Sweep requires each started round to be settled or cancelled.

## Versions and network checks

- Baseline Hardhat config uses Solidity 0.8.28, Cancun, optimizer runs 800 and local chain 31337. The [manifest](../reference/package.json) and [lockfile](../reference/package-lock.json) pin the baseline dependency set, including FHEVM Solidity 0.11.1, Hardhat plugin and mock-utils 0.4.2, OpenZeppelin confidential contracts 0.5.3 and relayer SDK 0.4.1. Both reference contracts use Ethereum configuration.
- Use the [migration plan](MIGRATION.md#version-pins) for package pins and the [sourced BSC testnet settings](MIGRATION.md#bsc-testnet-settings) for chain configuration and addresses. Recheck the addresses against Zama's official docs and confirm the deployed contracts before use. Never invent an address.

## Packages

`contracts/` owns the Hardhat, CLI and keeper dependencies. `simulation/` runs offline as a separate package. `web/` owns its Next.js, browser SDK and development test dependencies. Both immutable [reference](../reference/) and [migration reference](../migration-reference/) remain available for baseline evidence.
