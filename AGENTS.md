# AEGIS

AEGIS lets aid agencies share one confidential limit per family. A later payment fills only the remaining gap. The [product brief](docs/PRODUCT.md) defines the pitch and demo scope.

| Task | Read |
| --- | --- |
| Any task | This file and [PROGRESS](docs/PROGRESS.md) |
| Product, UX, judging or public claims | [PRODUCT](docs/PRODUCT.md) |
| Web screens, demo copy or session privacy | [WEB_APP](docs/WEB_APP.md) |
| Family page, gift check, Nym routing or cash collection | [NYM_REPORT](docs/NYM_REPORT.md) and [PRIVACY](docs/PRIVACY.md#the-family-page) |
| Look, words or motion of the website | [DESIGN](DESIGN.md), [POLISH](docs/POLISH.md) and the [polish task](tasks/POLISH_WEBSITE.md) |
| Contracts, keeper, network or integration | [ARCHITECTURE](docs/ARCHITECTURE.md) |
| Private gifts and Zcash | [GIFTS](docs/GIFTS.md) |
| Joint enrolment, fair split or donor report | [PRIVACY](docs/PRIVACY.md#joint-programme) and [Agent 2's task](tasks/AGENT_2_JOINT_PROGRAMME.md) |
| FHEVM upgrade or BSC testnet setup | [MIGRATION](docs/MIGRATION.md) |
| Decryption, access control or security tests | [PRIVACY](docs/PRIVACY.md) |
| Simulation, fixtures or WFP figures | [DATA](docs/DATA.md) |
| Milestones, deadlines or submission | [PLAN](docs/PLAN.md) |

## Privacy rules

- Every enrolled family goes through every round with identical calls and events. Uncovered families receive an encrypted zero.
- Never branch, revert, skip or emit an event based on an encrypted value. A verified public decryption can drive public control flow or events only if [PRIVACY](docs/PRIVACY.md#public-decryption) lists it.
- Agencies cannot decrypt any family's payment, total or coverage, or pick families.
- Families decrypt only their own records. The auditor sees agency totals only, apart from one [review](docs/PRIVACY.md#joint-programme) that a family's own desk asks for.
- Record the amount the token contract reports as sent, even if it differs from the amount requested.
- Never log, store or display decrypted values outside the authorised user's session.
- Any new `FHE.allow` or public decryption requires a written reason in [PRIVACY](docs/PRIVACY.md) and a test proving who is denied.

## Quality bar

- Must always work: correct payments at or below the limit, no agency visibility into a family's payment, no repeated or faked payments, and a full BSC testnet run. A failure on this list blocks other work.
- Mobile layout, slow decryption or loading, replacing a lost wallet, and very large batches can be rough. Record known rough edges in [PROGRESS](docs/PROGRESS.md).

## Working rules

- Before each task, read this file, [PROGRESS](docs/PROGRESS.md) and the relevant doc. Update PROGRESS after each task.
- Work on one milestone at a time. Give a short plan before editing.
- For contract changes, write the failing test first. Never weaken or delete a test to make it pass.
- Report real command output. Say “not tested” when that is true. Label mock results as local and reserve testnet results for runs on testnet.
- Never commit private keys or `.env` files. Ask before any deployment or transaction.
- Check library APIs against the installed version or official docs.
- If a request conflicts with a privacy rule, stop and tell the user.
- Keep `reference/` read-only. The project brief and memory docs govern where the reference PDF differs. Use only the [approved public claims](docs/PRODUCT.md#claims).

## Commands

| Purpose | Command |
| --- | --- |
| Copy the reference for the baseline | From the project root, `baseline_dir="$(mktemp -d "${TMPDIR:-/tmp}/aegis-baseline.XXXXXX")" && cp -R reference/. "$baseline_dir/"` |
| Install and run the baseline once authorised | `cd "$baseline_dir" && npm ci && npm test` in the same shell |
| Working contract tests | `cd contracts && npm test` |
| Offline simulation tests and outputs | `cd simulation && npm test && npm run simulate` |
| Local programme and read-only BSC check | [TESTNET_RUNBOOK](docs/TESTNET_RUNBOOK.md) |
| Web dev, build and browser tests | `cd web && npm run dev`, `npm run build` or `npm test`. See [web setup](docs/WEB_APP.md#run-locally). |

## Definition of done

Meet the current milestone's [acceptance checks](docs/PLAN.md), preserve the privacy rules, and record the commands, actual results and remaining gaps in PROGRESS. The submission is done when the quality bar holds and every [submission deliverable](docs/PLAN.md#submission) is ready and submitted.
