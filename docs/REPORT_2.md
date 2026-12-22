# AEGIS follow-up review

22 December 2026. This review used the local Zama cleartext host and read-only BSC RPC. This is the historical pre-web review. See [REPORT_3](REPORT_3.md) for current verification and the [recalibrated simulation](RESULTS.md) for current results.

## Simulation

In seed 220226 the 40 partial families contain 164 of 327 overlap people and account for UAH 616,352 of second offers. Their second offers are about 56.4% of each cap. Their first payments used 25% of the cap, leaving 75% of their cap available. Shared records refuses the entire UAH 616,352 that fits. The alternative estimate applies 75% to the planned second offers, which already use a different denominator from the caps. The partial cohort has 50.15% of overlap people and 50.63% of families. Sizes are drawn without using partial status to choose their value. [Original case and all 256-seed scenarios](RESULTS.md)

The 50% / 25% case has a median of UAH 619,271 still owed and a 5th–95th percentile of UAH 597,113–641,923. AEGIS's zero overspend and zero unpaid eligible demand are rule-based properties checked by contract tests. Zero shared records follows from the simulated sharing policy and the contract tests separately check decryption denials. “No check” exposes zero records and overspends in every scenario.

## Recovery and order

`cancelUnconfirmed` is available to anyone after the constructor-specified grace period for a round still awaiting proof. The current production configuration calls for one day. Both demo delays are two minutes. A cancellation closes the round before the external call, transfers the recorded deposit confidentially and accounts for what moved. The event carries the agency index. Cancelled rounds leave other settlements and sweep unblocked. A valid proof arriving after cancellation is rejected.

Only confirmed rounds enter the processing queue. Each round must finish before a subsequent confirmed round processes any household. The keeper reads `processingRound()` and the on-chain cursor, and can drain the queue without an agency filter. The 20 seeded confirmation schedules and both payment rehearsals matched the expected balances. The first keeper was killed at household six and resumed with the later rounds already confirmed.

## Final tests and gas

```text
> hardhat test mocha
  24 passing (21s)
> node --test test/*.test.ts
ℹ tests 4
ℹ pass 4
ℹ fail 0
```

| Households | HCU | HCU depth | Gas |
| ---: | ---: | ---: | ---: |
| 1 | 2,381,130 | 1,329,034 | 1,738,018 |
| 6 | 14,286,780 | 2,414,034 | 9,187,114 |
| 7 | 16,667,910 | 2,631,034 | 10,676,935 |
| 8 | 19,049,040 | 2,848,034 | 12,166,757 |

Six remains the recommended batch size. The repeat read-only RPC check returned chain ID 97, nonempty code at every configured address, six decimals for both demo tokens, the expected wrapper underlying and 0.1 gwei. At that price, the refreshed programme estimate is **0.03937 tBNB combined**, or **0.048 tBNB rounded up with headroom**. Both estimates include enrolment and provisioning allowance. [Main and small programme breakdown](TESTNET_RUNBOOK.md#gas-estimate)

## Mutation results

Each mutation compiled in a temporary copy and caused one targeted test to fail. Each run began from the clean working contract.

| Fault | Test that caught it |
| --- | --- |
| Agency reads family total | Denies family size, limit, total, receipts and coverage to unauthorised roles |
| One family receives an extra token call | Keeps calls and events uniform and rejects a stale batch while the round is active |
| Payment cap removed | Pays the exact UAH gap at six decimals and caps an oversized offer |
| Refund group check removed | Holds the refund for a small or lopsided group, then sweeps it once to the treasury |
| Funding signature check removed | Rejects forged funding result, replay, second round, self-enrolment and late enrolment |
| Agency reads household size | Denies family size, limit, total, receipts and coverage to unauthorised roles |
| Size clamp removed | Clamps size 12 to ten and excludes size zero from both refund groups |
| Funding counts families | Pays the exact UAH gap at six decimals and caps an oversized offer |
| Size zero counts as covered | Clamps size 12 to ten and excludes size zero from both refund groups |
| Batch can repeat | Keeps calls and events uniform and rejects a stale batch while the round is active |
| Cancels an active round | Rejects early, inactive and active cancellation, duplicate cancellation and a valid late proof |
| Processes a later confirmed round | Rejects out-of-order processing while an unconfirmed round leaves confirmed rounds free |
| Accepts valid proof after cancellation | Rejects early, inactive and active cancellation, duplicate cancellation and a valid late proof |

## Open risks

- Agencies must agree the intended order off-chain. A late funding submission or proof arrival changes the confirmation order. Awaiting proofs leave confirmed rounds free to process. Settlement can still wait through the grace period, and recovery needs someone to send the cancellation.
- Cancellation and confirmation can race after the grace period while the round is still awaiting proof. The first successful transaction determines the outcome.
- All-or-zero and recoverable transfers depend on the configured token. Official-token writes and live SDK/relayer proof paths remain untested. Covered-person and refund aggregates retain the inference limits in [PRIVACY](PRIVACY.md#known-limits).
- The scoped Zod patch leaves the production-only audit at zero. Fourteen high and three moderate advisories remain in the full development graph. [Dependency review](MIGRATION.md#zod-advisory)
- The [web specification](WEB_APP.md) documents required session privacy. Browser decryption and account-switch handling need verification when the app is built.
