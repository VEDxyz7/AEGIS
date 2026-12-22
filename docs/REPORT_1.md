# AEGIS engineering report 1

This is the first engineering checkpoint. The [follow-up review](REPORT_2.md) supersedes its open proof-recovery, round-order and runtime Zod findings and includes fresh measurements.

22 December 2026. Five local commits, one per phase. The two reference directories were preserved. BSC activity was limited to read-only checks. No web app was started.

## Phase status

| Phase | Acceptance |
| --- | --- |
| 1. Migration | Passed. Clean `npm ci`, nine ported tests, and benchmark coverage for 1, 6 and 9 families. Nine measured 17.91M HCU and 14,181,257 gas. |
| 2. Per-person contract | Passed. Failing tests preceded implementation. Six-decimal arithmetic, size bounds, refund paths, denials and 20 seeded three-agency schedules passed. HCU and gas measured through eight families. |
| 3. Simulation | Passed. All four calibration targets matched exactly across 12 scenarios. JSON, CSV and Markdown reproduced byte for byte. The contract matched 150 transfer receipts and 50 final balances. |
| 4. Readiness | Passed. Both programmes settled and swept locally. All recipient balances matched. A killed keeper resumed at household 6 and produced each receipt once. BSC read-only metadata matched the configured chain, contracts and token units. Public write commands refused to run without confirmation. |
| 5. Review | Passed. All ten mutations triggered failing tests. Two defensive regressions were fixed and retested. The dependency audit and design-level risks are recorded below. |

## Final test output

Final runs used Node `v24.12.0` and npm `11.6.2`. Contract tests used Zama's local cleartext host. Simulation tests ran offline with no dependencies.

```text
> hardhat test mocha
  AEGIS
    ✔ pays the gap: $350 from A, then exactly $150 of B's $250 (393ms)
    ✔ ATTACK agency B tries to decrypt everything it is not meant to see (181ms)
    ✔ ATTACK an observer compares wallets across rounds: every family looks identical (123ms)
    ✔ blocks a round that is $1 short, moves nothing, then accepts the retry (82ms)
    ✔ ATTACK forged funding result, replay, second round, self-enrolment, late enrolment (97ms)
    ✔ interleaves competing rounds over random families and matches a plain model (1471ms)
    ✔ refunds B when the group is large enough, and that refund is its spending report (208ms)
    ✔ holds the refund for a small or lopsided group, then sweeps it once to the treasury (292ms)
    ✔ measures compute per batch (199ms)
  AEGIS per person
    ✔ pays the exact UAH gap at six decimals and caps an oversized offer (118ms)
    ✔ clamps size 12 to ten and excludes size zero from both refund groups (175ms)
    ✔ runs twenty seeded three-agency schedules against an integer model (9151ms)
    ✔ denies family size, limit, total, receipts and coverage to unauthorised roles (218ms)
    ✔ rejects role collisions in deployment and household enrolment (66ms)
    ✔ keeps calls and events uniform and rejects a stale batch while the round is active (238ms)
    ✔ uses one neutral first-round settlement and sweeps a held refund after the configured delay (111ms)
    ✔ measures per-person HCU and gas at 1, 6, 7 and 8 families (450ms)
  Local testnet rehearsal
    ✔ requires the public-write guard and retries capacity and temporary errors (202ms)
    ✔ settles both programmes, verifies every recipient balance and resumes a killed keeper (3401ms)
  Simulation parity
    ✔ matches every receipt for 50 seeded families and three agencies (2280ms)
  20 passing (19s)
```

```text
> node --test test/*.test.ts
✔ all assumptions reproduce the WFP calibration inputs with 18 fictional organisations
✔ same seed reproduces records, ordering and outputs
✔ policy outputs distinguish overspend, denied top-ups and disclosure
ℹ tests 3
ℹ pass 3
ℹ fail 0
```

## Batch measurements

| Families | Phase 1 HCU | Phase 1 gas | Final HCU | Final HCU depth | Final gas |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1.99M | 1,838,799 | 2,381,130 | 1,329,034 | 1,731,624 |
| 6 | 11.94M | 9,539,169 | 14,286,780 | 2,414,034 | 9,180,645 |
| 7 | — | — | 16,667,910 | 2,631,034 | 10,670,451 |
| 8 | — | — | 19,049,040 | 2,848,034 | 12,160,258 |
| 9 | 17.91M | 14,181,257 | — | — | — |

Use **six families per batch** initially. Eight met both local limits, with under 1M HCU left below the 20M local cap. Per-family HCU was 2.38M, within 1% of the expected 2.4M. The measured nine-family migration gas was within 1% of 14.2M.

## Synthetic results

Ranges span all 12 scenarios. The WFP overlap figure is an input used to calibrate planned second payments. The results do not measure real savings. [Full scenario table](RESULTS.md)

| Policy | Above limit (UAH) | Still owed (UAH) | Earlier records visible |
| --- | ---: | ---: | ---: |
| No check | 612,560–1,228,912 | 0 | 0 |
| Shared records | 0 | 0–616,352 | 79 |
| AEGIS | 0 | 0 | 0 |

## Mutation checks

Applied each fault on its own in a temporary working copy. Each modified contract compiled and the selected test failed. The original source was restored between cases.

| Fault introduced locally | Test that failed |
| --- | --- |
| Agency can read a family's total | `denies family size, limit, total, receipts and coverage to unauthorised roles` |
| Extra token call for some families | `keeps calls and events uniform and rejects a stale batch while the round is active` |
| Payment limit removed | `pays the exact UAH gap at six decimals and caps an oversized offer` |
| Refund skips group check | `holds the refund for a small or lopsided group, then sweeps it once to the treasury` |
| Funding skips signature check | `ATTACK forged funding result, replay, second round, self-enrolment, late enrolment` |
| Agency can read household size | `denies family size, limit, total, receipts and coverage to unauthorised roles` |
| Household size left unclamped | `clamps size 12 to ten and excludes size zero from both refund groups` |
| Funding counts families | `pays the exact UAH gap at six decimals and caps an oversized offer` |
| Size-zero household counts as covered | `clamps size 12 to ten and excludes size zero from both refund groups` |
| Batch can be processed twice | `keeps calls and events uniform and rejects a stale batch while the round is active` |

## Security findings

| Severity | Status | Finding |
| --- | --- | --- |
| High | Fixed | Overlapping programme or family addresses could combine conflicting decryption roles. Deployment and enrolment now reject those collisions. Independent control across different addresses still depends on the registrar. |
| Low | Fixed | Families could not decrypt their initial zero total before processing. The owner now gets that grant at enrolment and the test verifies the other roles are denied. |
| Medium | Open | Any unconfirmed funding proof or unfinished active round blocks settlement and sweeping. Anyone can submit a valid proof or process a batch. A relayer outage has no contract recovery timeout. |
| Medium | Open | Permissionless ordering allows concurrent agencies' spending allocation and refund eligibility to depend on when their batches land. The shared cap remains enforced. The demo uses sequential rounds. |
| Medium | Open | Token and reentrancy trust. ERC-7984's plain transfer in the pinned OpenZeppelin implementation has no recipient callback. AEGIS calls the configured token before saving some round state and relies on its exact-or-zero funding and correct sent amounts. A hook-enabled, malicious or upgraded token could violate those assumptions and leave funds stuck. A sweep marks completion once its transfer call returns, so the official token's transfer behaviour must be verified before a live run. [OpenZeppelin token API](https://docs.openzeppelin.com/confidential-contracts/api/token) |
| Medium | Open | Covered people, funding outcomes and refunds can combine with independent knowledge of eligibility, household sizes or other payments. An agency knows its rate and coverage aggregate and can infer total spending after a released refund. Identical per-family activity and the two cohort thresholds reduce inference. Public wallets, timing and status remain visible. |
| High advisory | Open, runtime dependency | `npm audit --omit=dev` reports `zod@3.25.76` through Viem's `abitype` dependency. The Zama SDK's own Zod resolves to `4.6.7`. Reachability of the affected validator through the CLI is unverified. The CLI has no public request handler. Review it before reusing the dependency in a service or web app. [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) |
| High and moderate advisories | Open, development graph | The full audit reported 14 high and three moderate affected packages. Sixteen counts dropped from the production-only audit, mostly in the Hardhat toolchain and glob processing. These counts include packages affected transitively. Keep builds and tests on trusted inputs. The simulation audit found zero. No forced upgrades were applied. [Glob advisory](https://github.com/advisories/GHSA-qxr8-q827-836c) · [Minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249) |

## BSC run estimate

The read-only RPC check returned chain 97, code at all configured host and token addresses, six decimals for both tokens, the expected wrapper underlying and 0.1 gwei. Including enrolment and a 6M-gas provisioning allowance per programme, the budget is approximately **0.03477 tBNB main**, **0.00450 tBNB small** and **0.03928 tBNB combined**. Budget about **0.048 tBNB** with headroom at that price. [Measurements and assumptions](TESTNET_RUNBOOK.md#gas-estimate)

## Implementation decisions

- Initialised a Git repository at the project root to keep the five local commits out of the enclosing home repository. Kept generated types and artifacts ignored.
- Chose a public 100,000-family ceiling and a constructor arithmetic bound. Made the public cursor an explicit batch argument so a stale request cannot repeat a family.
- Used a dependency-free TypeScript simulator, proportional integer allocation and a count of distinct earlier records exposed to another agency.
- Chose demo seed 7251 and a fixed four-family roster. Provisioned equal agency test balances independent of coverage so the publicly visible wrap cannot reveal the deposit. Used a 120-second demo sweep delay and recorded provisioning costs as an estimate.

## Unverified

BSC deployment, live SDK and relayer proof handling, actual token minting and transfers, wallet decryption on BSC, live gas/HCU and the deployed wrapper's exact transfer implementation remain untested. The OpenZeppelin override was exercised locally and has no official upstream compatibility declaration. Review findings are engineering checks and do not constitute an independent production audit.

## Review questions

1. Before a pilot, should a programme have a verified recovery route for a funding proof that stays unavailable after closing?
2. If agencies need predictable spending allocation, should the production rules enforce an agreed round order?
