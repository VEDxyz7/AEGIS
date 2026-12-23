# AEGIS task list

**Finished on 23 December 2026.** The current work is in `tasks/`, one file per agent. The rules below still apply. The known facts are from before the live runs, so check [PROGRESS](docs/PROGRESS.md#live-testnet-runs) first.

Shared by every coding agent on this project. Only one agent works in this folder at a time. Any agent may be cut off when its credits run out, so the next one must be able to continue from this file alone.

## How to work

1. Read `AGENTS.md`, this file, and the last "Handover" note at the bottom. Read other docs only when a task needs them.
2. Run `git status` and `git log --oneline -10`. Uncommitted changes are normal here: they are finished or half-finished work waiting for Yash to commit. Never discard them. Check them against the ticked tasks, then finish whatever is partial.
3. Do the first unticked task. When it works, tick it here, add one line of evidence (test name or real output) and one suggested commit message. Then do the next one without waiting.
4. If you stop for any reason, update the Handover note: what is half done, which files, the exact next step, and any failing test.

**Save credits.** Open only the files named in each task. Run the targeted test while working and the full suites once at the end of each section. Do not reinstall packages that are already installed. Take screenshots only in task B7. Keep replies short.

## Rules

- Never send a transaction to a public network. Only Yash runs commands with `--confirm-testnet`. Read-only calls are fine.
- Never ask for, print or open a real private key or recovery phrase. Do not read `contracts/.env`.
- Yash makes every commit and push himself. Agents never run `git add`, `commit`, `push`, `reset`, `restore`, `checkout`, `stash` or `clean`. Reading git status, diffs and history is fine.
- Never write a secret into any file that git tracks. Never deploy.
- `contracts/contracts/Aegis.sol` is frozen. If you prove a bug with a failing test, stop and tell Yash.
- Never weaken or delete a test to make it pass.
- Keep all pinned versions, including `@zama-fhe/sdk` 3.10.0.
- Follow the privacy rules in `AGENTS.md` and the approved claims in `docs/PRODUCT.md`.
- Never say something works unless you ran it. Say "not tested" when that is true.

## Known facts (already checked independently)

- All 29 contract tests, 4 simulation tests and 2 browser tests pass at the starting point.
- SDK 3.10.0 on BSC testnet: encryption works in Node and Chrome. Five public decryption proofs were accepted by Zama's on-chain verifier, and altered values were rejected. A stranger's decryption was refused.
- Still unproven: an authorised family decryption on testnet, and live gas privacy.
- `https://bsc-testnet.bnbchain.org` works from a browser but refuses `eth_getLogs`. `https://bsc-testnet-rpc.publicnode.com` accepts it, up to 10,000 blocks per request (about 75 minutes of chain time), and still served logs from 28 days ago.

---

## Section A: make the testnet run safe (do this first)

- [x] **A1. Fix gas sharing. This blocks the first live run.**
  Files: `contracts/scripts/wallets.ts`, `contracts/test/Wallets.test.ts`.
  Agencies receive 4M x 1.3 gas, but every transaction uses `gasLimit` 16,777,216 and the network requires that full amount upfront. The run fails at the first agency step.
  Fund each role with (expected gas + one full `GAS_LIMIT`) x gas price x 1.3. Expected gas: registrar 120M, keeper 270M, each agency 6M. Apply the same rule to the deployer reserve.
  Done when: a new test sets the role balances to zero on a local node, shares, and completes both programmes. It must fail before the fix.
  **Evidence:** `DrainedWallets.test.ts` failed before the fix ("Sender does not have enough funds") and passes after it, completing both programmes from empty role wallets.
  **Suggested commit:** `Fund each role for expected gas plus one full gas limit`

- [x] **A2. Clear errors.**
  Files: `contracts/scripts/aegis.ts`, `wallet-cli.ts`, `verify-live.ts`.
  Replace "Command failed" with plain messages for: not enough tBNB (role, balance, amount needed), nonce conflict, network timeout, relayer failure, reverted transaction (with its hash) and programme closed. Never print keys, decrypted values or raw request data.
  Done when: each cause has a test.
  **Evidence:** `OperatorErrors.test.ts`: 8 message tests pass, one or more per cause, and none shows raw request data.
  **Suggested commit:** `Explain operator failures in plain words`

- [x] **A3. One-command resume.**
  Files: `contracts/scripts/aegis.ts`, `run-programme.ts`, `deployment-record.ts`.
  Add `full --resume --programme <name>`. It reads the saved record and continues from the real chain state through enrolment, prepare, fund, confirm, process, settle and sweep. After each write, wait until reads reflect that block, so a slow node cannot cause a skipped step.
  Done when: a test interrupts the run at every stage and resumes to the correct final result, with nothing minted, wrapped or paid twice.
  **Evidence:** `Resume.test.ts`: interrupted at every write across all 11 stages, then resumed to exact balances with one mint per agency and 12 payments. A killed command-line run also resumes.
  **Suggested commit:** `Resume a full programme from saved public state`

- [x] **A4. Preflight.**
  Add a read-only `preflight --programme <name>`: chain, contracts, gas price, every role's balance, complete settings (never their values), roster, and whether the token is paused. `full` runs it before deploying.
  **Evidence:** `OperatorErrors.test.ts`: 3 preflight tests pass, covering an empty role, incomplete settings and a wrong chain. The testnet run of preflight is not tested because it needs the operator settings.
  **Suggested commit:** `Add a read-only preflight before full runs`

- [x] **A5. Complete the live check.**
  File: `contracts/scripts/verify-live.ts`.
  Also check, without printing values: each family's token receipts add up to its total; every agency refund; the auditor's counts; the treasury amount. Attempt real decryptions that must be refused: an agency opening a family's payment, and one family opening another's.
  **Evidence:** `Verification.test.ts`: the live check passes on both programmes locally, covering receipts, refunds, auditor counts and treasury, with both forbidden decryptions refused. The live version is not tested on BSC.
  **Suggested commit:** `Check every payment record and forbidden decryption`

- [x] **A6. Reliable gas privacy check.**
  Files: `contracts/scripts/verification.ts`, `aegis.ts`, `run-programme.ts`.
  The small programme compares one covered and one uncovered family per round, so requiring exactly equal gas can raise a false alarm. Print every figure and fail the small programme only above 1,000 gas.
  Let `--batch-size` accept one value per round, and use `6,1,1` for the main programme. Rounds 2 and 3 then give 96 middle-family measurements. Fail those rounds if the covered and uncovered averages differ by more than 200 gas or their ranges do not overlap.
  **Evidence:** `Verification.test.ts`: threshold tests pass at 1,000 and 200 gas, and a main run with sizes 6,1,1 yields 96 middle-family figures. Live gas is not tested.
  **Suggested commit:** `Compare gas with one batch size per round`

- [x] **A7. Settings and public files.**
  Files: `contracts/scripts/networks.ts`, `contracts/scripts/export-events.ts`, `.gitignore`.
  Use `https://bsc-testnet.bnbchain.org` as the default BSC address, because the current default uses port 8545, which some networks block.
  Allow git to include `contracts/deployments/testnet-*.json` and `web/public/events/*.json`. Keep `.env`, the roster and local files ignored.
  Keep the deployment and event file formats unchanged, except for adding `time` (Unix seconds) to each exported event.
  **Evidence:** `check-network` returned chain 97 through the new default address. Each exported event has `time`. `git check-ignore` allows the public files and still ignores the environment file, roster, journals and local records.
  **Suggested commit:** `Use the port 443 BSC address and track public records`

- [x] **A8. Beginner runbook.**
  Rewrite `docs/TESTNET_RUNBOOK.md`: exact commands, expected output, waiting times, and what to do for each error. Tell Yash to send 0.1 tBNB to the deployer. Add the known facts above to `docs/REPORT_3.md`.
  **Evidence:** The runbook commands were rehearsed locally with drained wallets, and testnet `preflight` ran read-only. Live waiting times are estimates.
  **Suggested commit:** `Rewrite the operator runbook for a first run`

- [x] **A9. Checkpoint.**
  Run every contract and simulation test, and both local rehearsals with drained wallets. Create `aegis-review.zip` in the project root with source, docs, tests and lockfiles, but no secrets, `node_modules`, build output or git data.
  Tell Yash it is ready, then continue with Section B.
  **Evidence:** 49 contract tests and 4 simulation tests pass, both drained-wallet rehearsals exit 0, and `aegis-review.zip` passed its integrity and secret checks.
  **Suggested commit:** `Record Section A results and refresh the review bundle`

---

## Section B: the website

Improve the existing `web/` app. Do not rebuild it.

- [x] **B1. Fast and reliable for weeks.**
  File: `web/app/workspace.tsx`.
  The site scans every block since the saved event file, with five separate filters, every 2.5 seconds. Three weeks after a run that is about 2,000 requests per refresh.
  Show the saved event file before any network call. If the programme is finished and the file includes the final sweep, do not scan logs at all. Otherwise use one request for all event types, remember the last block read, and refresh every 10 seconds.
  For family payments and agency refunds, take transaction hashes from known events and read those receipts directly.
  Done when: a test simulates a chain 400,000 blocks past the saved file and records the number of requests.
  **Evidence:** Browser test at 400,000 blocks past the saved file: a finished programme made 15 requests with 0 for logs. An open one made 41 log requests, then 1 per refresh. The old design is calculated at 200 log requests per refresh.
  **Suggested commit:** `Load saved activity first and stop repeated log scans`

- [x] **B2. Encryption wait.**
  Files: `web/next.config.ts`, `web/app/chain.ts`.
  Live encryption in Chrome took 14 to 18 seconds on a 2-core machine. These headers cut it to 9 to 12: `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. Add them. Show honest progress text, raise the 25-second decryption timeout to 90, and prevent double submission.
  **Evidence:** Browser tests confirm both headers and cross-origin isolation, and that a double click enrols once. Live encryption time in this build is not tested.
  **Suggested commit:** `Speed up encryption and show honest progress`

- [x] **B3. A home page judges understand in 30 seconds.**
  Make it the first screen and move the activity grid to its own tab.
  - The problem in plain words, using the approved main claim.
  - One worked example for a one-person family: limit UAH 12,300, already received 10,800, a second agency offers 12,300. No check pays the full second offer, UAH 10,800 over the limit. Shared records refuses it, leaving UAH 1,500 still owed. AEGIS pays exactly UAH 1,500.
  - The simulation's lead case across the three policies: money above the limit, money still owed, records exposed. Read the numbers from `simulation/results.json` at build time. State that the overlap total comes from WFP, that family sizes and partial payments are our assumptions, and that AEGIS's zeros follow from its rule.
  - Who can see what: family, agency, registrar, auditor, public.
  - Links to the live activity, the family demo and the public contract.
  **Evidence:** Browser test compares every home page figure with `simulation/results.json` and checks the worked example.
  **Suggested commit:** `Add a home page that explains the problem in plain words`

- [x] **B4. Let judges try it without a wallet.**
  Add "View as a demo family". It uses a throwaway key for one synthetic family from `NEXT_PUBLIC_DEMO_FAMILY_KEY`. When that is not set, hide the feature completely. Never commit a key. Label it as a public test key for a synthetic family.
  It performs a real decryption through the SDK and shows received earlier, received now, total and limit. Use the one-person family whose payments are 10,800 and then 1,500.
  Add "Try to open another family's payment". It makes a real request that must be refused, and explains why in one sentence.
  The key may only sign decryption requests. It must never send a transaction.
  **Evidence:** Browser test opened 10,800 and 1,500, was refused another family, and sent no transaction. A live check with a throwaway key was refused by the SDK on BSC testnet with NOT_ENTITLED. Opening the real demo record live is not tested.
  **Suggested commit:** `Let judges open one synthetic family without a wallet`

- [x] **B5. Design.**
  Keep the calm green style. Improve the hierarchy and fill the empty family and agency screens with short, useful explanations. Explain above the activity grid why every row looks identical. No gradients, glow effects, decorative cards or crypto jargon. Check phone and desktop widths, keyboard use, contrast and reduced motion.
  **Evidence:** Screens checked at 1440 and 390 pixels with no sideways scroll. Keyboard, heading contrast and a reduced-motion rule are covered.
  **Suggested commit:** `Clarify the screens and fill the empty states`

- [x] **B6. Ready to host.**
  Make `web/` build on its own. It imports a file from `contracts/`, so copy that small function into `web/`. Make sure the simulation numbers are available without the rest of the project.
  Write simple Vercel steps in `docs/WEB_APP.md`, with every setting explained. Do not deploy. Confirm the production build contains no test wallets, local-only code or secrets.
  **Evidence:** A copy of `web/` alone built successfully. The build check passed for hosting, caught a deliberate local build and rejected a wrong demo key.
  **Suggested commit:** `Make the website build on its own for hosting`

- [x] **B7. Final check.**
  Extend the browser tests to cover Section B. Run every test and a production build. Update `docs/screenshots/`, including the family screen after decryption with synthetic data. Create a new `aegis-review.zip`.
  Report what works, real test output, request counts before and after, anything untested, and questions.
  **Evidence:** 49 contract, 4 simulation and 7 browser tests pass, the production build check passes, screenshots are refreshed, and `aegis-review.zip` is rebuilt.
  **Suggested commit:** `Record Section B results, screenshots and review bundle`

---

## Handover

23 December 2026: every task in Sections A and B is finished, tested locally and uncommitted. No test is failing.

Next step is Yash's: step 1 of `docs/TESTNET_RUNBOOK.md`, then the Vercel steps in `docs/WEB_APP.md` once both live programmes are checked and exported.

Not tested, because it needs the live run: transactions on BSC testnet, an authorised family decryption there, live gas privacy, live waiting times, browser wallet extensions, and encryption speed in this build.
