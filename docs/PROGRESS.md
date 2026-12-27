# Progress

## Approved design finished — 27 December 2026

The 15 faults from the outside review and the point about UAH are fixed, with 17 more that turned up on the way. No protected file changed, nothing was sent to a public network, and nothing was committed. [Every fault](screenshots/polish/AUDIT.md#round-3-finishing-the-approved-design) · [How it is built](WEB_APP.md#the-look)

| Check | Result |
| --- | --- |
| `sh design/check-backend.sh` | RESULT: everything passed. 175 contract, 7 simulation and 127 website tests, and the build |
| Browser tests again, in three copies at the same time as the contract tests | 127 of 127 passed. The till test that failed on a slow computer then passed 6 of 6 times with ten busy processes |
| Layout shift, production build, every page at 1470, 1440 and 390 px | 0.002 or less. 0.003 or less on a slow connection with a late font. Before: up to 0.44 |
| The whole logo in the scroll story | 0.79 of a screen on a laptop and 0.92 on a phone. Before: 0.32 and 0.46 |
| Slowest part of the story | 39% of the average speed on a laptop, 43% on a phone |
| Pictures with the processor slowed 6 times, Chrome on an Apple M4 | 95 of 100 within 16.7 ms while scrolling, at full sharpness |
| Without a graphics card (software rendering) | Middle time 83 ms at first, 17 ms after four steps down. With the processor also slowed 6 times: 33 ms |
| `nym-report.mjs --probe` on the production build | 5 of 5 visits connected over real Nym, in 9 to 78 seconds. Every service answered, the address was cleared and every escape was blocked |
| WebKit 26.5 and Firefox 153 | All pages open, and the story runs. `/family` and `/gifts/check` connected over real Nym in both. On the local site the demo family's record opened in both |
| Chrome DevTools, phone, Slow 4G, processor slowed 6 times | Home: largest picture after 2.7 s, before 5.2 s. Activity: 1.5 s. No layout shift. Lighthouse 100 for accessibility, best practices and SEO on both |
| Console of every production page | No errors. Nym's library writes one warning |

- **Decisions:** messages stand at the bottom of the window. The header stays in sight on every page. "List", "family size" and "total" replace "roster", "household size" and "aggregate" on the site. The contract keeps its names.
- **Known rough edges:** without a graphics card the first three seconds of Home are not smooth. The order of the four amounts on the Family tab stays, because a test fixes it.
- **Not tested:** a real phone, a real iPhone or Safari itself, a screen reader with a person, a real MetaMask after these changes, a shop payment or a cash collection in WebKit and Firefox, and the shared link on Vercel.

## New look of the website, version 2 — 27 December 2026

Look, words and motion only, after the new rules in [DESIGN](../DESIGN.md). No protected file changed, nothing was sent to a public network, and nothing was committed. [How it is built](WEB_APP.md#the-look) · [Audit](screenshots/polish/AUDIT.md) · pictures [before](screenshots/polish/before) and [after](screenshots/polish/after)

| Check | Result |
| --- | --- |
| `sh design/check-backend.sh`, once after rounds 3 and 4 together and once at the end | Both times: RESULT: everything passed |
| Browser tests | 109: the 87 from before the polish, 7 for "Switch network", 13 for Home and 2 for the look |
| No flat part in the scroll, 1024 × 768, every 24 px | Smallest change 2.18% of the picture, at 2,952 of 5,223 px. Version 1 had 0.000% |
| Speed of the blocks | The slowest part moves at 44% of the average on a laptop and 40% on a phone |
| Speed of the pictures, production build, Chrome on an Apple M4, with the idle movement | 95 of 100 under 7.7 ms at 1440 × 900 and 2x, with the graphics card finished. 7.9 ms with the processor slowed 4 times. No late picture |
| Loading, phone size, processor slowed 4 times | Largest picture after 0.43 s, no layout shift |
| Lighthouse, Home, phone | Accessibility 100, best practices 100 |
| Contrast of all text | At least 4.5, large text at least 3, on nine pages |
| `nym-report.mjs --probe` on the production build | 5 of 5 visits connected over real Nym, in 9 to 21 seconds. The address was cleared and every escape was blocked in all 5. In one visit, two services gave no answer in time |

- **Changed tests, as planned:** the helper `select` focuses a tab before it clicks, because the header is hidden during the story. `family.spec.ts` looks for the new honest line in the footer.
- **From the list in POLISH:** all five small fixes are done. The page now says that preparing a payment often takes about half a minute.
- **Known rough edges:** the order of the four amounts on the Family tab. The simulation table can scroll sideways on very narrow phones.
- **Not tested:** a real phone, Safari, Firefox, a screen reader with a person, a computer with a weak graphics card, and "Switch network" with a real MetaMask.

## Live checks, 25 December 2026

| Check | Result |
| --- | --- |
| Programme with 200 people on BSC testnet | Finished. 230 cards, 690 payments, all 16 checks passed. Agency 1's report and the number of repeated cards are public |
| Payment 1 to a shop, checked again with the new checker | All 7 checks passed |
| Fee money | 47 families hold 0.0005 test BNB each. Family 33 already had more. Families 2 and 43 have none, because their keys are public |
| Preparing a shop payment over real Nym | 3 of 3 visits, median 98.4 seconds in total. [Result](NYM_REPORT.md#paying-a-shop) |
| MetaMask test, part A | Yash did every step from 3 to 11 with a real MetaMask, and all of them worked as written. [Guide](METAMASK_TEST.md) |

The technical work is finished. Next comes the polish. [Rules](POLISH.md)

## Uniform shop fees and checker — 24 December 2026

- User decision: shop cards pay their own native fee. `shops sponsor` is retired; the earlier sponsor-probe question is superseded. [Current commands](SPENDING.md#live-checklist--yash-executes-writes)
- `shops fees` previews without a signer, transaction or journal. With `--confirm-testnet`, the deployer fills all eligible demo wallets to the same target (default 0.0005 test BNB), always excluding public-key families 2 and 43. Target/roster checks, whole-pass funding preflight, signed-before-broadcast journals, receipt-based resume and explicit block reads prevent duplicate top-ups after interruptions or stale native-balance replies. Journals are owner-only, ignored by git, and outside `contracts/deployments/`; a fee journal in that folder is refused.
- The checker names failures in history, old balance, receipt, transfers, shop parts or refusals without printing private errors. It suggests unfinished Zama computation only when older values can still be reopened and the failure is neither an access denial nor a network outage. A regression simulates cash-agent access and fails if the checker omits that role. Removing the role in an isolated copy made that test fail.
- Historical `paymentOf` and `lastPaymentOf` reads now use the same history-server fallback list as old balances. The first-server-forgotten-block regression passes; removing the fallback in an isolated copy made it fail. The standalone plain Node 24 import is tested too.
- Validation: final full `npm test` in an isolated contract-package copy: **167 passing (7m), exit 0**. Simulation `npm test`: **7 passing, 0 failing**, **2850.323625 ms**. Local fee tests cover read-only preview, exclusions, insufficient deployer funds, signed/broadcast/mined interruptions, protected-folder refusal and lagging native balances. Existing spending rehearsals now use positive fees paid by the family. No dependency was installed or upgraded.
- All seven Solidity sources and the ten protected shared run scripts retain their starting hashes. No public transaction, commit, project `.env` access, edit to `web/`, or access/write to the live deployment records was made. Full tests used a temporary copy with no deployment folder or project environment files; the user's running 200-person programme was not stopped.
- **Not tested:** fee funding on BSC testnet, live archive/relayer failure behaviour, live fee adequacy and Agent 1's browser UI. Finish the active programme's deployer work before running a separate fee-funding command; use one deployer-signing command at a time.


## Status on 23 December 2026

- Milestone (a) passed in Zama's local mock. The working contract has passed independent review as reported by the project lead.
- Both programmes have finished on BSC testnet, and every live check passed. [Live testnet runs](#live-testnet-runs)
- The contracts, synthetic simulation, two local rehearsals and local web workflows are verified. Still pending: the website on BSC testnet with a real wallet, hosting, and the work in `tasks/`.

## Live testnet runs

23 December 2026. Yash ran both programmes on BSC testnet (chain 97), then ran `verify-live` on each. All families, tokens and agencies are synthetic.

| | Small | Main |
| --- | ---: | ---: |
| Contract | `0x0FF73a07cE50d254C39d69a141E0dc9c3B122062` | `0x4AB80C6bcF98233Efd5D0926840cA314573C8b03` |
| Families / agencies / payments | 4 / 3 / 12 | 50 / 3 / 150 |
| Transactions / failed | 52 / 0 | 195 / 0 |
| Gas | 26,825,664 | 190,849,439 |
| Fees in test BNB | 0.0026825664 | 0.0190849439 |
| `verify-live` | every check passed | every check passed |

- Every family opened its own record, and its size, limit and total matched the synthetic plan. The main programme's median time to open a record was 4.5 seconds, measured from Node.
- Refunds, auditor counts and the treasury amount matched. An agency and another family were both refused a family's payment.
- In main rounds 2 and 3, covered and uncovered families cost 814,589 or 814,593 gas, with averages less than 1 gas apart. Round 1 pays six families at a time, so it has no figure per family.
- From India, the public log server used until then had deleted blocks about 2.5 hours old. The live check and the export now read the receipt of every recorded transaction, try several servers, and compare the events with the contract's own counters.

## Milestone (a) results

Ran `npm ci`, then `npm test` in a temporary copy that included the reference `.npmrc`. Both commands exited successfully on Node `v24.12.0` and npm `11.6.2`. `npm ci` added 256 packages and audited 257. It reported 17 vulnerabilities (12 low, 3 moderate, 2 high) and deprecation warnings for `lodash.isequal@4.5.0`, `glob@10.5.0` and `@zama-fhe/relayer-sdk@0.4.1`.

```text
Compiled 16 Solidity files successfully (evm target: cancun).
      1 families: 1.99M of 20M, depth 1.05M of 5M
      6 families: 11.94M of 20M, depth 2.13M of 5M
      9 families: 17.91M of 20M, depth 2.78M of 5M
  9 passing (3s)
```

Installed versions from `npm ls --depth=0` were `@fhevm/solidity@0.11.1`, `@fhevm/hardhat-plugin@0.4.2`, `@fhevm/mock-utils@0.4.2`, `@nomicfoundation/hardhat-ethers@3.1.4`, `@openzeppelin/confidential-contracts@0.5.3`, `@openzeppelin/contracts@5.6.1`, `@openzeppelin/contracts-upgradeable@5.6.1`, `@zama-fhe/relayer-sdk@0.4.1`, `encrypted-types@0.0.4`, `ethers@6.18.0` and `hardhat@2.30.0`. Compiler was Solidity `0.8.28`.

## Next step

Two agents work at the same time: `tasks/AGENT_1_GIFT_CHECK.md`, which is done, and `tasks/AGENT_2_JOINT_PROGRAMME.md`. The order after that is in the [plan](PLAN.md#later-stages).

The live gift round is finished. Waiting for Yash: the contract and the task file for private spending.

## When Zama is still working

24 December 2026. After the first real shop payment, Zama's test network had a queue, and the newest hidden values did not open for a while. `/family` and `/shop` now handle that. [What the pages do](WEB_APP.md#when-zama-is-still-working)

| Check | Result |
| --- | --- |
| Browser tests, local | 86 passed: 19 family, 17 gifts, 13 joint, 29 shops, 8 workspace. Run in four parts at the same time, each in its own copy of the project |
| New tests | 6, in `shops.spec.ts`. In four of them the stand-in for Zama refuses only the newest values. No existing test was changed |
| `npx tsc --noEmit` and `npm run build` in `web/` | Passed |
| Production build against BSC testnet, without a wallet | `/shop` finds the shops and asks for a shop's wallet |

- **Not tested:** a real queue at Zama. The error names come from the installed SDK's code, and nobody saved the real error of 24 December. Also not tested: these messages over real Nym, a real shop's wallet at the till, and the changed line in `nym-report.mjs`, because the Nym dry runs come later.
- **Known limit:** if Zama gives no answer at all, the family waits up to four minutes before the rest of the record opens. A programme payment that is itself not finished still gives "Your record could not be opened. Try again."

## MetaMask test and shop documents

24 December 2026. No code in `web/app` or `contracts/` was changed, no transaction went to a public network, and nothing was committed.

| Check | Result |
| --- | --- |
| [MetaMask test](METAMASK_TEST.md), Part A | Local. Steps 4 to 11 passed with MetaMask 13.61.1 and a throwaway wallet in an invisible browser. Step 5.3 and the end of 6.3 ran only with a simulated wallet |
| Part B, on BSC testnet | One private read with the public demo family's wallet opened in about 5 seconds. The wrong network, the wrong wallet and the till without shops showed the right texts |
| `web/scripts/metamask-local.mjs` | New. One command starts the local chain and site, and asks only for public addresses. It started and stopped cleanly |
| `npm run build` in `web/` | Passed |

- **[Paying a shop](WEB_APP.md#paying-a-shop)** is now described for the website, with its files and hosting settings.
- **Not tested:** an agency's or the registrar's wallet on BSC testnet, publishing a report there, a normal Chrome window, and paying a shop on BSC testnet. The browser tests were not run again, because the website's code did not change.

## Joint programme on the website

24 December 2026. Plain screens only. Nothing was sent to a public network, and nothing was committed.

| Check | Result |
| --- | --- |
| Browser tests | 75 passed: 19 family, 17 gifts, 13 joint, 18 shops, 8 workspace. Run in three parts at the same time, each in its own copy of the project |
| `npx tsc --noEmit` and `npm run build` in `web/` | Passed, including the check for test wallets and local-only code |
| Production build against BSC testnet, read-only and without a wallet | "Check with Zama" answered in 6.9 seconds. Agency 1's saved report matched, and its transaction link was right |

- The local fixture now runs a finished 14-person joint programme with the joint commands. Agency 1's report is open, agency 2's is not, and agency 3's is held back.
- **Not tested:** the agency and family screens of a joint programme with a real wallet on BSC testnet, publishing a report there, and the 200-person programme, whose file does not exist yet. The transaction link has no automatic test, because it shows only on BSC testnet.
- **Known limit:** a report opened after the file was saved shows no transaction link until the file is exported again.

## Gift check and encryption test

23 December 2026, from `tasks/AGENT_1_GIFT_CHECK.md`. No transaction was sent.

| Check | Result |
| --- | --- |
| `/gifts` and `/gifts/check` | Built. The public page reads the finished live round: 6 gifts counted, counting closed, answer Yes |
| Gift check over real Nym | 3 of 3 visits opened the example gift, in 29.1, 36.1 and 45.2 seconds. One read was repeated in visit 3. No reload or failure. [Result](NYM_REPORT.md#the-gift-check) |
| Browser tests | 42 passed: 19 family, 15 gifts, 8 workspace. Run in three parts at the same time, with the local stand-in for Nym |
| Contract tests | 116 passed, in four parts at the same time. Agent 2's two unfinished `Joint` files ran separately: 3 passed and 1 failed, on a new `deskFees` step |
| `npm run build` | Passed. With `NEXT_PUBLIC_ENCRYPT_TEST=1` it fails on purpose |
| Family page after its connection code moved to a shared file | One demo visit over real Nym opened in 38.3 seconds. One throwaway card connected in 15.9 seconds, and the address bar was clear |
| Encryption over Nym | Go, decided by Yash, who accepts a wait of one to three minutes. All three visits encrypted. One took about 150 seconds because of a reload. [Result](NYM_REPORT.md#can-the-page-encrypt-over-nym) |

- **Not tested:** the gift check and encryption on a phone.
- **Known limit:** Zama's library starts one very small test worker, even when encryption runs on the page.

## Nym and Get my cash

23 December 2026, from `tasks/AGENT_1_NYM_CASH.md`. All seven tasks are done. A review patch then made the page faster and moved the public demo family to family 43. After that the family card got a PIN, and the page learned to repeat a lost read and to try a second route.

| Check | Result |
| --- | --- |
| `node scripts/nym-check.mjs` | PASS. All four services answered 5/5 through Nym, from a different address. |
| Real Nym in Chrome, no family record | Four separate visits connected in 10.9 to 12.4 seconds and reached all four services. One of two simultaneous visits failed to connect. |
| Demo record through real Nym in Chrome, before the speed changes | One visit: shown 74.5 seconds after opening the page, 36 requests |
| Eight demo visits after the speed changes | 6 opened |
| Ten demo visits after the repeat and reload were added | 8 opened: 5 first time, 2 after a repeated read, 1 after a reload. 2 could not connect twice in a row. Median 52.7 seconds in total. [Report](NYM_REPORT.md#all-18-demo-visits) |
| Throwaway card on a production build with real Nym | Asked for its 8-digit PIN, refused a wrong one and accepted the right one |
| Production build with Nym's directory blocked | Loaded itself again once, then showed the error with "Try again". The address bar was clear. |
| `npm test` in `contracts/` | 59 passing before the 8-digit PIN. After it, only `Wallets.test.ts` (1 passing) and `CashCommands.test.ts` (2 passing) were run again. |
| `npm test` in `web/` | 27 passed, using the local stand-in for Nym and the fee sponsor |
| `npm run build` in `web/` | Passed, including the check for test wallets and local-only code |

- **Card PIN:** Chrome saves the full card link in its history. The link now holds the key encrypted with an 8-digit PIN. A test with a real Chrome profile found the encrypted card in the History file and the key nowhere in the profile. [Limits](PRIVACY.md#the-family-page)
- **Address bar fault, fixed:** in a production build, Next.js put the encrypted card back into the address bar after the page had cleared it. The browser tests run in development mode and missed it. The page now clears it again once Next.js has started, and `nym-report.mjs --probe` checks it on a production build.
- **Known problem:** Nym sometimes does not connect for several minutes. The page then shows an error after about two and a half minutes.
- **Real collection:** Yash reports that one worked on BSC testnet after this work was committed. No measurement of it is recorded here.
- **Changed starter files:** `tunnel.ts` passes a fresh Nym identity on every page load. `cash.ts` works out the transaction hash before sending, so a lost reply can never lead to a second transfer, and it tolerates up to two failed lookups in a row while waiting.
- **Test placement:** the demo family's dry run is tested in `workspace.spec.ts`, beside the other demo family test.
- **Shared code:** the decryption helper in `verify-live.ts` moved to `reader.ts` so `verify-cash.ts` can use it. The local checks pass. It has not been run on testnet since the move.

## Website (TASKS.md Section B)

23 December 2026. Seven browser tests passed in Chrome, and the production build passed its own check. Nothing was deployed.

- The home page explains the problem with figures read from the simulation results.
- Saved activity loads first. At 400,000 blocks past the saved file, a finished programme made 15 requests and no log scan. An open one made 81 log requests once, then one per refresh.
- The optional demo family opens one synthetic record without a wallet and shows a refused request. On BSC testnet, a read-only check with a random throwaway key was refused with `NOT_ENTITLED`.
- Fixed two faults found on the way: changing tabs could drop a refresh in progress, and choosing the current tab again could leave wallet access unchecked.
- `web/` builds without the rest of the project. [Hosting steps](WEB_APP.md#host-on-vercel)

## Testnet run safety (TASKS.md Section A)

23 December 2026. All contract test files passed, 49 tests in total, and the simulator passed 4. Both command-line rehearsals passed after every sending role started with an empty wallet. Nothing was sent to a public network.

- Gas sharing now funds expected use plus one full gas limit. The previous shares failed at the first agency step.
- `full --resume` continues from the saved record and chain state. A test interrupted the small programme at each write, across 11 stages, and resumed to exact balances.
- `preflight` is read-only and runs before every new `full`. Operator failures now have plain messages.
- The live check covers token receipts, refunds, auditor counts, the treasury and two forbidden decryptions. Both live programmes have since passed it.
- The main programme defaults to batches of 6, 1 and 1. Local gas was 45,761,866 small and 367,162,319 main.
- An interruption between a transaction being mined and its receipt being saved leaves that hash out of the record. Payments are unaffected. The live check and the export notice the gap and search the chain for it.

## Launch preparation

- Part 1 recalibrated the full-rate baseline. Across 256 seeds, median shared-records underpayment was UAH 156,510 in the 25% / 50% case and UAH 469,530 in the 50% / 25% case. The previous model is retained as a sensitivity case. Four offline tests passed. [Results](RESULTS.md)
- Part 2 added the operator-only mnemonic generator and guarded gas sharing. The generator test uses a known development mnemonic in a temporary directory and checks exclusive creation and `0600` permissions. No new testnet mnemonic was generated during development. An extra derived address supplies the stranger role for denial checks. Gas sharing tops up only deficits against the estimate plus 30%.
- Part 3 added the read-only live verifier. It reports equality and authoritative false ACL grants separately from request failures, and compares middle-family gas from batch-one receipts. The BSC wrapper exposed global pause controls and `paused()` returned false. The selector scan found none of the probed per-wallet restriction methods. A refused transfer can still block processing, and live decryption and privacy measurements await operator-run transactions.
- Part 4 rehearsed the complete local CLI sequence. All 54 owner checks and family-value ACL checks passed. The batch-one local gas gap was 139,300, 119,411 and 119,409 gas over the three rounds. Local processing HCU was 28,573,304 small and 357,166,300 main. The small and main public-style journals recorded 45,624,370 and 346,110,380 local gas, respectively. The production writer commands remain operator-only. [Checklist](TESTNET_RUNBOOK.md)
- 23 December, contract follow-up. Read all three official Zama skills and kept existing pins. The callback regression failed with `WrongStage` before the approved guard and then passed on all five entry points. `npm test` finished with 27 passing. Benchmark gas at 1/6/7/8 families was 1,740,413 / 9,189,509 / 10,679,330 / 12,169,152. HCU remained 2,381,130 / 14,286,780 / 16,667,910 / 19,049,040.
- 23 December, operator follow-up. A durable nonce and hash per testnet provisioning step lets a restart reconcile already accepted transactions. Tests simulate a lost acknowledgement followed by two retries. The log endpoint has its own setting and reads inclusive chunks of up to 10,000 blocks. The exporter writes public-only records for the web app. Contract and operator tests finished with 29 passing, including both local rehearsals.
- 23 December, operator checks repeated after the guard. Both local CLI rehearsals and event exports passed, with 54 authorised owner checks and 54 household sets of ACL denials. Small/main recorded gas was 45,761,938 / 346,283,633 and event exports contained 30 / 214 events. The read-only BSC wrapper returned six decimals and rate 1. The CLI releases the verifier SDK after clearing permits. [Checklist and estimate](TESTNET_RUNBOOK.md)
- 23 December, web follow-up. The four-screen Next.js app loads public events before querying the separate log RPC. Playwright checked real local calls, the capped offer warning, authorised receipt amounts, agency denial, neutral refund wording, three exact permit scopes and session cleanup. The final run had two passing browser tests (46.5s), and the production build succeeded. Captured desktop and mobile screenshots with private values hidden. The high-level stable SDK stays on the BSC path. [Web setup](WEB_APP.md) · [Skill review](REPORT_3.md)

The final review bundle includes the app and eight screenshots. See the [archive inventory](REVIEW_BUNDLE.md) and [current results and remaining gates](REPORT_3.md).

## Review progress

- Part 1 passed four simulation tests. At the original seed, all UAH 616,352 in second offers to the 40 partial families fits into the remaining room. The WFP amount is a budget for second offers. The larger 75% fraction applies to household caps. Partial families held 50.15% of overlap people against 50.63% of families. Kept the size-independent selection and reported 256 seeds for each scenario. The 50% / 25% median owed is UAH 619,271 with a UAH 597,113–641,923 interval. [Diagnostics and sensitivity](RESULTS.md)
- Part 2 passed all 23 local contract tests. Anyone can cancel a round still awaiting proof after the immutable grace period. The contract returns the actual deposit via one confidential transfer, publishes only the agency ID in its cancellation event, and lets other rounds settle and sweep. The demo uses 120 seconds and the production configuration uses one day. Confirmation and cancellation race after the deadline until one succeeds.
- Part 3 replaces interleaving with an on-chain confirmation queue. The 20 seeded orders matched the plain calculation. The out-of-order test failed before the change. Both rehearsals retained the designed settlement outcomes and the killed keeper resumed across three confirmed rounds. Agencies still agree their intended order off-chain.
- Part 4 scoped the patched `zod@4.6.7` override to `abitype`'s optional peer. CLI imports did not load the optional ABI schema. A direct schema smoke test and both suites passed. The production-only audit found zero. The development audit remains at 14 high and three moderate. [Dependency review](MIGRATION.md#zod-advisory)
- Part 5 specified four screens, in-session-only decryption, matched public progress markers and a three-minute demo. The implementation and local evidence are in the launch follow-up. [Web specification](WEB_APP.md)
- Part 6 reran both suites and local rehearsals. Results were `24 passing (21s)` and four simulation tests passing. All 13 defensive mutants failed their targeted tests. Six-family batches used 14,286,780 HCU and 9,187,114 gas. The refreshed estimate is 0.03937 tBNB combined at the read-only quote of 0.1 gwei. [Final checks](REPORT_2.md)
- Part 7 created the ignored review ZIP. The inventory includes working packages, both reference snapshots and the simulation baseline needed to run offline. [Contents and verification](REVIEW_BUNDLE.md)

## Phase 1 migration

With Node `v24.12.0`, `npm ci` succeeded with the unchanged migration lockfile. `npm test` finished with `9 passing (3s)` in the local cleartext host. The migrated suite uses an explicit 80-account development network for the 16-family cases and retains the original assertions. The original access test measures the old household aggregate in this migration-only checkpoint. The per-person implementation replaces that aggregate with covered people.

| Families | HCU | Depth HCU | Gas |
| ---: | ---: | ---: | ---: |
| 1 | 1.99M | 1.05M | 1,838,799 |
| 6 | 11.94M | 2.13M | 9,539,169 |
| 9 | 17.91M | 2.78M | 14,181,257 |

## Phase 2 per-person limits

The new gap test failed against the original constructor before implementation. The full local suite finished with `16 passing (13s)`. It includes six-decimal per-person limits, size clamping, zero-size refund exclusion, denial checks, uniform calls and events, stale-batch rejection, neutral settlement and 20 seeded three-agency schedules.

| Families | HCU | Depth HCU | Gas |
| ---: | ---: | ---: | ---: |
| 1 | 2,381,130 | 1,329,034 | 1,731,624 |
| 6 | 14,286,780 | 2,414,034 | 9,180,645 |
| 7 | 16,667,910 | 2,631,034 | 10,670,451 |
| 8 | 19,049,040 | 2,848,034 | 12,160,258 |

The initial 2.60M HCU per family exceeded the limit at eight. Removing a redundant encrypted minimum under the documented payment invariant gave 2.38M per family and left the requested default of six comfortably below the local limits. Eight passed. Public-network cost is untested.

## Phase 3 simulation

The dependency-free TypeScript package uses Node 24's type stripping and `npm ci --offline --no-audit`. `npm test` passed all three simulation tests. Regeneration reproduced the JSON, CSV and [results page](RESULTS.md) byte for byte, and every scenario met all four calibration targets exactly. The local contract suite ended with `17 passing (15s)` and matched all 150 transfer receipts and 50 ending balances in the parity fixture.

## Phase 4 readiness

Both programmes settled and swept on a loopback node. Verified all family, agency and treasury balances, the second and third main refunds, held refunds in the small case, and all public cursor events. A keeper child process was terminated after six families and resumed from that cursor without duplicate receipts. The public writer refused to proceed without its confirmation flag. The contracts suite had `19 passing (19s)` and the simulator had three passing tests. The small `full` CLI command also returned `status: complete` locally. Gas breakdown and estimate are in the [runbook](TESTNET_RUNBOOK.md#gas-estimate).

`npm run aegis -- check-network` returned chain ID `97`, gas price `100000000` wei (`0.1` gwei), both token decimals `6`, and the wrapper underlying `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`. Bytecode lengths were ACL `170`, executor `170`, input verifier `170`, KMS verifier `170`, protocol config `170`, HCU limit `170`, registry `176`, cUSDCMock `212` and USDCMock `4482` bytes. No public-network transaction was sent.

## Phase 5 review

Both new regression tests failed before the fixes. The contract now rejects conflicting role addresses and grants a family access to its own initial zero total. All ten isolated mutations caused test failures in a temporary copy. The final contracts suite finished with `20 passing (19s)`, and the simulator passed three tests. The full contracts audit reported 14 high and three moderate affected packages. One high advisory remained in `npm audit --omit=dev` via Zod. The simulator audit reported zero. See the [security findings](REPORT_1.md#security-findings) for dependency exposure, threat assumptions and open design risks.

## Decision log

| Date | Decision and reason |
| --- | --- |
| 22 December 2026 | Run baseline work in a temporary copy so dependency and build output stays outside the reference. |
| 22 December 2026 | Record reference behaviour and migration requirements separately so baseline evidence remains traceable. |
| 22 December 2026 | Evaluate simulated underpayment against the smaller of the family cap and eligible demand. This counts lost entitlement when enough aid was offered to fill the gap. |
| 22 December 2026 | Complete the 50-family, three-agency web run on BSC testnet before expanding to about 200 families, where refund thresholds are easier to meet. Then sequence the donor report, encrypted duplicate-ID check and private spending. Consider AI only if time remains. The [later stages](PLAN.md#later-stages) are deferred and subject to the 10 January 2027 feature freeze. |
| 22 December 2026 | Approve only the funding yes/no as a public decryption. It may drive state and events after `FHE.checkSignatures`. [Privacy rule](PRIVACY.md#public-decryption) |
| 22 December 2026 | Give each agency access to its own total covered people. Only the family may decrypt its own size. The registrar knows it from enrolment. [Access rules](PRIVACY.md#access) |
| 22 December 2026 | Cap the per-person offer at the limit, use the capped rate for funding and full-payment counts, and warn before an above-limit submission. [Contract design](ARCHITECTURE.md#per-person-change) |
| 22 December 2026 | Use the WFP 2022 rate only in the simulation and the UNHCR April 2026 rate only for the live demo. [Rate sources](DATA.md) |
| 22 December 2026 | Make the sweep delay public and immutable, with a 30-day production default and minutes for demo deployments. [Sweep design](ARCHITECTURE.md#sweep-delay) |
| 22 December 2026 | Use minimum group 5 for the 50-family demo and 10 for 200 families. Seed demo coverage at about half the families per agency. [Plan](PLAN.md#plan) |
| 22 December 2026 | Run a second, very small programme on BSC testnet to show a held refund reaching the treasury. [Demo scope](PRODUCT.md#demo-scope) |
| 22 December 2026 | Use a single neutral no-refund message so the app keeps the reason private. [Refund status](PRIVACY.md#refund-status) |
| 22 December 2026 | Follow the brief and memory docs where the reference PDF differs. Restrict public material to the [approved claims](PRODUCT.md#claims). |
| 22 December 2026 | Pin the contracts package to `migration-reference/package.json`, including its npm override. OpenZeppelin does not officially declare support for this combination. Use `ZamaMultiChainConfig`, Node 24 and stable `@zama-fhe/sdk@3.10.0` for live client work. Keep contracts, simulation and future web dependencies separate. |
| 22 December 2026 | Use the public mint on BSC testnet USDCMock (`0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc`), which has six decimals and a 1,000,000-token per-call limit, then wrap into cUSDCMock. Demo amounts use 1 test token = 1 UAH. |
| 22 December 2026 | Set local transaction gas explicitly, with a ceiling of 16,777,216 and a configurable batch size default of six. Make read-only BSC testnet checks and keep all writes local during this work. |
| 22 December 2026 | Initialise Git inside AEGIS for the five requested local commits. The enclosing home-directory repository had no commits. |
| 22 December 2026 | Use a public roster ceiling and cap bound to protect encrypted arithmetic. Include the expected public cursor in `process` so stale batches fail without reapplying payments. [Arithmetic and cursor](ARCHITECTURE.md#per-person-change) |
| 22 December 2026 | Calibrate synthetic second offers to the WFP overlap figure and measure actual above-limit spending separately. Allocate budgets proportionally and count each earlier record once when a different organisation can see it. |
| 22 December 2026 | Use main demo seed 7251 and a fixed four-family sweep fixture. Provision uniform agency test balances so visible wrapping does not disclose the funding amount. The read-only BSC price and the local receipt totals inform the runbook's estimate. |
| 23 December 2026 | Use the same pinned 0.14.10 cleartext client as Hardhat on loopback only, after SDK 3.10.0 rejected the local mock signer. Keep the high-level SDK on BSC. Request the shortest one-day signed permits with explicit scope, release them after each action and clear displayed values after five minutes. [Skill review](REPORT_3.md#review-against-the-three-zama-skills) |
| 22 December 2026 | Reject conflicting on-chain role addresses, let families decrypt their initial zero total and preserve the pinned versions after `npm audit`. Keep design-level recovery and inference limits open. |

## Reference discrepancies

| Reference | Brief and consequence |
| --- | --- |
| Contract and PDF calculate a flat cap and offer per household and fund by household count. The PDF gives agencies that count. | Use encrypted household size and the [per-person design](ARCHITECTURE.md#per-person-change), with the [approved permissions](PRIVACY.md#access). |
| `fund` publishes a boolean, and verified funding results drive round events. | Approved as the sole [public decryption](PRIVACY.md#public-decryption). |
| The PDF frames the demo around two rounds and names BSC testnet as the next step. The tests use two agencies and the config is local-only. | The [plan](PLAN.md) runs the baseline and migration first, implements per-person logic and three-agency tests, then runs both live programmes. |
| The reference has a fixed 30-day sweep delay. | The [sweep delay](ARCHITECTURE.md#sweep-delay) is configurable at deployment for the demo. |
| The PDF includes broader claims about Building Blocks and a reported data breach. | Public material is limited by the [claim rules](PRODUCT.md#claims). The synthetic shared-records policy is a model, with no verified claim about Building Blocks top-ups. |

## Known rough edges

- Baseline batches have little HCU headroom at nine families. Profile migrated costs before sizing the live keeper. Large batches are outside the first release's quality bar.
- The browser checks cover desktop and 390-pixel Chrome layouts. Relayer latency in the browser and wallet-extension compatibility remain untested. Wallet recovery is outside the demo scope. See [known privacy and programme limits](PRIVACY.md#known-limits).

- The family page is slow over Nym, and not every visit works: on the faster page, two of eight demo visits failed. The causes are not known. The page shows a message, and the family can try again. Each visit also leaves a small Nym entry in the browser's storage.

## Open questions

The five prior design questions are closed. [Review questions](REPORT_1.md#review-questions) cover risks found during the current review.
