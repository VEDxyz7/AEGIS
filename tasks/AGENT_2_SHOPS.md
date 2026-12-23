# Agent 2: private spending, and the joint programme for the website

| Job | What it gives AEGIS |
| --- | --- |
| A. Private spending | Commands, an independent check and a rehearsal for `Shops.sol` |
| B. Joint programme on the website | One public file with everything the website needs about the hidden list, the fair split and the donor reports |

## Private spending in short

On a public chain, a payment shows the shop's address, and that can show where a family lives or that someone is ill. So eight shops share one contract. The family encrypts one number: the amount, with the shop number in its last four bits. The contract gives every shop its own hidden number for each payment. It is the amount for the right shop and zero for the other seven.

| Question | Answer |
| --- | --- |
| Is it a real need? | Yes. Aid agencies often pay in vouchers for chosen shops, and the Red Cross and Privacy International warn that such data trails can endanger people |
| Why a blockchain? | The money is already there. The family pays from its own wallet, and no agency or bank keeps a list of its shops |
| Why Zama? | The contract has to add an amount to one of eight totals without learning which one |

## Already done and tested by the reviewer

| File | What it does |
| --- | --- |
| `contracts/contracts/Shops.sol` | Receives payments through the token's `confidentialTransferAndCall`, keeps a private receipt for the family, and pays all shops at once with `payOut()` |
| `contracts/scripts/shopcode.ts` | The amount and shop in one number, and the eight made-up names |
| `contracts/test/Shops.test.ts` | 11 tests. The bugs put into the contract on purpose were caught |
| `contracts/scripts/wallets.ts` | `shopStart` = 80: the shops are wallets 80 to 87 |

| Cost with 8 shops | Testnet, simulated with the real token |
| --- | --- |
| Deploy | 2.0 million gas |
| One payment | 2.3 million gas |
| One pay-out to all shops | 3.2 million gas |

The reviewer also changed `joint.ts`, `verify-joint.ts`, `keeper.ts` and `run-programme.ts`:

- A public BNB server can answer from a machine that is a block behind. `start` could then reserve the address of the contract before it, and a step could be sent twice and fail. Each next step now comes from the last receipt, or from a state that was already seen. `withLaggingServer` in `test/helpers/node.ts` tests a whole programme behind such a server.
- `verify-joint` opened one payment at a time, which would have taken about an hour for 230 cards. Each card now opens everything in one request. Access checks travel 500 at a time.

**Use the same habits in every new command.** Pass `landed` to `write`, and never read a counter again to decide the next step.

## Decisions that stay

- Five to ten shops, fixed at deployment. The demo has eight.
- `payOut()` pays every shop in one transaction, and anyone can call it. A shop that collected alone would show that it had customers.
- A wrong shop number sends the money back. Too little money pays nobody. Both look like any other payment.
- A shop that wants to give money back does it in cash.

## Rules

- Never send a transaction to BNB Chain. Only Yash runs commands with `--confirm-testnet`. Read-only calls are fine.
- Never ask for, print or open a real private key or recovery phrase. Do not read `contracts/.env` or `web/.env.local`.
- Yash makes every commit and push. Never run `git add`, `commit`, `push`, `reset`, `restore`, `checkout`, `stash` or `clean`.
- `Aegis.sol`, `AegisFair.sol`, `Enrolment.sol` and `Gifts.sol` are frozen. They are on testnet, or will be soon. Change `Shops.sol` only for a bug that a failing test proves.
- Never print, log or save an amount, a shop number, a key, an ID number, a tag or the list key. The one exception is `shops open`, which answers the shop itself.
- Test coins only. Zcash wallets, keys and receipt codes stay in `~/aegis-zcash-test/`.
- Never weaken or delete a test to make it pass. Keep all pinned versions.
- Say "not tested" when that is true. A local run is not a testnet run.

**While Yash runs the joint programme on testnet**, do not change a file that already exists in `contracts/scripts/`. New files are fine, and so is one new line in `package.json`. He will tell you when the small joint run is finished.

**Working next to Agent 1.** You own `contracts/` except `scripts/local-web-fixture.ts`, plus `simulation/`, `zcash-test/`, `docs/GIFTS.md`, `docs/ZCASH_TEST.md`, `docs/JOINT_PROGRAMME.md` and the new `docs/SPENDING.md`. For this round you also own `scripts/export-events.ts` and may write `web/public/events/joint.json` and `joint-small.json`. Everything else in `web/` belongs to Agent 1, who is building the family's page and the shop's till now.

## Step 1. Try to break `Shops.sol`

Check marks mean the attack attempts are complete, not that the attack succeeded. See the continuation handover for the open loss finding.

Spend at most 30 minutes. If you reach a goal, write the failing test first, then tell Yash.

- [x] Learn which shop was paid, as another shop, another family, an observer, or by choosing when to call `payOut()`. Compare events, counters, handles, access rights and HCU.
- [x] Take money that belongs to a shop, or leave money in the contract that nobody can claim.
- [x] Make a shop see a payment that was not for it, or miss one that was.
- [x] Make the family's receipt disagree with what the shop got.
- [x] Stop the contract for everyone, for example with many tiny payments or a strange shop address.

Known and accepted: the paying wallet and the time are public, and a shop learns which wallet paid it.

## Step 2. The commands

Write `contracts/scripts/shops.ts` and add `"shops"` to `package.json`. Follow `joint.ts`: look at the chain first, send only what is missing, save before the next step, reserve the address, and refuse testnet writes without `--confirm-testnet`.

| Command | Signs | What it does |
| --- | --- | --- |
| `start` | Deployer | Deploys `Shops` for the test token with the eight wallets. Saves `deployments/<network>-shops.json`: chain, token, contract, first block, shop names and addresses, transactions |
| `check` | Nobody | The number of payments, and when shops were last paid |
| `pay-out` | Keeper | Calls `payOut()` |
| `open --shop 3 --payment 37` | That shop | "Payment 37: UAH 250 for shop 3." or "This payment was not for shop 3." |
| `sponsor --family 33` | Nobody | Asks the fee sponsor whether it would pay for this family's payment, and prints what Yash has to add if not |

For `sponsor`, send `pm_isSponsorable` to `https://bsc-megafuel-testnet.nodereal.io` with the family's address, the token, the method `0xde642119` with empty values, and a gas limit of 2.8 million. The reviewer's question on 23 December was refused for this method, and accepted for the cash method with the same gas.

## Step 3. An independent check

Write `contracts/scripts/verify-shops.ts --payment 37 --family 33 --shop 3`. It only reads, and prints PASS or FAIL lines without amounts.

- [x] The payment was one transaction from that family's wallet to the token. It succeeded, and its gas price was zero.
- [x] The family's receipt names this shop and is above zero.
- [x] This shop opens the same number. Each of the other seven opens zero.
- [x] An agency, the auditor, a stranger and the other shops cannot open the receipt, this shop's number or its total.
- [x] Nothing about the payment is public.
- [x] Each PASS line can fail. Prove it by changing one expected value at a time in a test.

## Step 4. Rehearse

- [x] On the local chain, through the commands: pay a family from a programme, let it pay two shops, then `open`, `pay-out` and the check.
- [x] Stop after every single write and continue. The result must be the same, and no shop is paid twice.
- [x] Run it once behind `withLaggingServer`, without one failed transaction.
- [x] Capture everything it prints and saves. Only `open` may show an amount.

## Step 5. The joint programme for the website

Start this step when Yash says that the small joint run is finished.

24 December 2026: Yash confirmed the small run finished with all 17 checks PASS and released the script freeze. Add these live-derived requirements:

- Testnet registration budget: **650,000 gas per card**, in both `jointGasBudget` and desk top-ups. The observed range was **634,788–682,146**; the old 380,000 estimate could exhaust a desk issuing 81 cards. Keep the 30% margin and spare transaction limit. Local mock estimates remain separate.
- Testnet keeper budget: **125,000 per comparison**, plus **3,500,000 per card for sending and all three payment rounds**.
- `enrol` tops up the keeper from the deployer before its first comparison. Check all remaining desk/keeper deficits, transfer fees and the deployer's gas reserve before any enrolment transaction; print the exact missing test BNB and send nothing if insufficient. Resuming must reconcile a mined top-up and reduce the budget for completed work.
- Record the finished small run in `docs/JOINT_PROGRAMME.md`: programme `0xAE8b33DB6F328A986350367929efE75301b2e4A3`, enrolment `0x1D071dd6E3D952C85Ef048B94e0Eb5aaB47707B1`, 14 people, 20 cards, 17 checks PASS; 103 calls to the two contracts, none failed. Interior single-card calls cost the same for paid/unpaid cards: agency 1 **633,309**, agencies 2/3 **607,920** gas.


- [x] Add `joint repeats`: the auditor opens the number of repeated cards with `openRepeats()`, and the command prints it. The contract shows it only if it is five or more.
- [x] Let `export-events.ts` accept the records of `joint-small` and `joint`. Write the same fields as for the other programmes to `web/public/events/<name>.json`, and add:

```json
{
  "enrolment": { "address": "0x…", "desks": 3, "cards": 20, "comparisons": 132, "repeats": 6 },
  "reports": [{ "agency": 0, "spent": "107700000000", "people": "18", "transaction": "0x…" }, null, null]
}
```

- [x] `repeats` is `null` until the auditor opens it. A report is `null` until its agency opens it. Read opened values from Zama's public decryption, never from `expectedJoint()`.
- [x] A test exports a finished local joint programme, and finds no ID number, tag, size, card key or match in the file.
- [x] Run it for the finished small programme. It only reads.

## Step 6. Docs

- [x] `docs/SPENDING.md`, two pages at most: the gap, the flow, who sees what, the cost, the limits and the live commands.
- [x] `docs/JOINT_PROGRAMME.md`: `start` now has `--close-in 3600` for the small run. Only the small run uses `pay --batch 1`, because it measures the gas. The large run pays nine at a time, and its check then says that gas was not measured. Add the reviewer's changes above, and the result of the small live run when Yash gives it to you.

## Before you hand over

- [x] Run the full contract and simulation suites once. Report the exact counts.
- [x] List every file you changed, what you ran, and what is not tested.
- [x] Leave the exact live commands for Yash in `docs/SPENDING.md`.

## Contract changes

No Solidity changes. `exportEvents(path, output?)` retains its signature and existing fields, accepts joint records, and adds `enrolment` and `reports`; Agent 1 can consume those public fields. `joint repeats` is a new optional auditor command.

## Handover

24 December 2026. This turn completed **Step 5** and its joint-documentation changes. Private spending Steps 1–4 and `docs/SPENDING.md` were not part of this turn; they remain unchecked.

- `joint.ts`: live-derived gas rates; desk/keeper fee preflight with an exact deployer shortage; restart-safe keeper top-up; guarded `joint repeats` using only the approved thresholded public handle. Publication retries use an observed handle and wait for the write to be reflected.
- `export-events.ts`: joint-small/joint records, public enrolment metadata and optional agency reports. Opened values come from Zama public decryption, never `expectedJoint()`. Reports opened outside the operator record are found with bounded public log scans. Private family values are never decrypted by the exporter.
- `JointFunding.test.ts`: estimates, no-write shortage failure, and a mined keeper top-up interrupted before journalling then resumed without repetition.
- `JointWebsite.test.ts`: null-before-opening, public-after-opening, idempotent repeats, write guard, read-only export and absence of IDs/tags/sizes/keys.
- `web/public/events/joint-small.json`: refreshed by a read-only live export; 95 programme events and 60 ciphertext payment references. Repeats are null, agency 0's report is public, agencies 1/2 remain null. No large testnet file was fabricated.
- `docs/JOINT_PROGRAMME.md`: small live evidence, rates, top-up behaviour, one-hour small-run command, large batch size nine, public export commands and limits.

Observed checks: targeted funding tests **3 passing (7s)**; website/history/lagging/recovery tests **11 passing (2m)**; simulation suite **7 passing (2.60s)**. Final `cd contracts && npm test`: **138 passing (6m)**. `cd simulation && npm test`: **7 passing (2.60s)**. The budget regression failed before the rate update, and the export regression failed before joint-record support was added.

Read-only live receipt audit confirmed 103 calls to the two contracts and zero failures, registration gas 634,788–682,146, and interior payment gas 633,309 / 607,920 / 607,920. Yash reports all 17 private/live checks passed; Agent 2 did not rerun private live decryption. All public values in the exported file were read from the chain/Zama.

No Solidity contract, pinned package, `.env` or deployment record changed. No public transaction, commit or push. Agent 1's app files were left alone. Large-programme testnet execution, live keeper top-up and private spending were not tested. Progress is recorded here under the task's file-ownership rule.

Next: Yash may run `joint repeats --network testnet --confirm-testnet` to publish the thresholded count, then rerun the read-only export. Agent 2 has not run that transaction. The independent private-spending job remains next in this task file.


## Spending completion handover — 24 December 2026

This continuation completes Steps 1–4 and the spending part of Step 6. The earlier Step 5 handover above records the preceding work. No Solidity source, pinned version, reference file, deployment record or Agent 1 file changed in this continuation. No public transaction, commit or push. Task progress is recorded here under the file-ownership rule.

### Files changed in this continuation

1. `contracts/scripts/shops.ts` — `start`, `check`, `pay-out`, `open`, `sponsor`; signed transaction journal before broadcast, reserved deployment address, same-hash recovery, confirmed-state waits, bounded public history and duplicate-payout avoidance. Public readers construct no signer. Only `open` prints a private amount/selection. The ready record includes Agent 1's `contract` field; it is not published before confirmation.
2. `contracts/scripts/verify-shops.ts` — independent, read-only six-verdict check. It reads the transaction, actual token transfer/refund, family receipt, eight private shop parts and ACL. All agency keys configured for the programme, the auditor, stranger, other family and shops are checked against prohibited handles. Real refusal probes supplement exhaustive ACL checks; network/decryption failures do not prove refusal. It also checks public-decryption flags and the on-chain token/shop list. Address comparisons ignore checksum formatting.
3. `contracts/package.json` — one `shops` command; no dependency or lockfile change.
4. `contracts/test/ShopsCommands.test.ts` — six tests covering all commands, all six verdicts failing with altered expectations, wrong family/shop, tampered deployment record, case-insensitive address identity, public-write guards, sponsor denial/outage separation, actual local balances, privacy of output/files, restart recovery and a lagging server.
5. `contracts/test/ShopsReview.test.ts` — two additional adversarial regressions: replayed encrypted inputs cannot fabricate funded credit; tiny-payment history and a contract shop do not stop fixed-size payout.
6. `contracts/review/ShopsDirectTransfer.probe.ts` — deliberately failing loss proof, outside the default suite. Include it in the review zip.
7. `docs/SPENDING.md` — flow, access, measured local costs, limits and the exact live checklist for Yash. No fictional deployment address.
8. `tasks/AGENT_2_SHOPS.md` — completion checks and this handover.

### Attack results

| Goal / attempt | Observed result |
| --- | --- |
| Other shops/families, agencies, auditor or stranger open private values | Denied in local tests; all prohibited role/handle ACL pairs checked by the independent verifier |
| Infer selection from events, handles, counters or HCU | Existing test compares all eight destinations, insufficient funds and invalid tags: same event/call shape and HCU after public initialization. Handles alone confer no access. No selection leak found in these checks; live gas privacy is not tested |
| Fake callback, use a different token, add public shop data or reuse another sender's input proof | Rejected; original assertions retained |
| Reuse one's own input after funds run out | Still requires a real debit; subsequent receipts/parts are zero, no fabricated shop credit |
| Invalid shop / insufficient balance / family receipt versus shop credit | Refund/zero paths and exact net token amount agree with receipt and shop parts |
| Strand funds | **OPEN: ordinary `confidentialTransfer` bypasses the callback and strands funds without a receipt or recovery route.** The separate failing probe proves conservation fails for this unsupported route. A receiver cannot reject an ordinary token transfer; adding recovery authority is a design decision, not silently implemented |
| Many tiny payments, adversarial payout timing, unusual contract recipient | 32 tiny payments do not increase payout HCU or event count after recipient slots are initialized. Repeated payout does not pay twice. A contract in the shop list does not trigger a recipient callback or prevent the other shops being paid. Trusted-token refusal remains an availability limit |

The first payout initializes public recipient balance slots, adding 256 HCU in the observed fixture. The history-length test initializes those slots on both sides and retains the exact HCU/event-count equality assertion. It does not claim local gas equality. The new address-casing regression first failed, then passed after fixing the independent checker; no contract change was needed.

### Rehearsals and actual commands

Local mock: real programme payments to a family, two real encrypted purchases, selected/unselected shop openings, one all-shop payout and independent verification after payout. The paying family's balance and all eight shop balances match exact encoded transfers, and remaining shop totals are zero. Repeating `start` and `pay-out` creates no transaction. Each new spending write is interrupted immediately after mining and before its receipt is journalled, then resumes with the same address/hash and no second payment. Existing full-suite recovery tests cover every aid write and killing/resuming the aid process. The new spending interruption test injects the interruption; an OS-level kill of the new spending process is not tested.

The lagging-server run completes the same flow with no reverted transaction. Captured command messages and owner-only saved journals contain no decrypted amount/selection or signing key; only the authorised `open` output has purchase details. The ready deployment record matches the website sync schema. Temporary local records are removed after the tests. Costs are recorded once in `docs/SPENDING.md`.

On Node **v24.12.0**, npm **11.6.2**, from the named package directories:

```text
contracts: npm test
146 passing (9m)

contracts: npx --no-install hardhat test mocha test/Shops.test.ts test/ShopsReview.test.ts test/ShopsCommands.test.ts
19 passing (43s) — rerun after the final independent-checker and check-output changes

simulation: npm test
7 passing, 0 failing; duration_ms 2451.233125

contracts: npx --no-install hardhat test mocha review/ShopsDirectTransfer.probe.ts
0 passing, 1 failing — OPEN loss finding, intentionally outside the default suite

contracts: node scripts/shops.ts sponsor --network testnet --family 33
Fee sponsorship: declined. Add at least 0.00028 test BNB for the planned gas limit; check the estimate before paying.
```

The sponsor probe is read-only, uses the official token, empty arguments for selector `0xde642119` and gas 2,800,000. A positive-fee transfer must FAIL the verifier's fee-free verdict; that check was not weakened. Local zero-fee receipts emulate a sponsor by setting the next block's base fee to zero. They do not demonstrate live sponsorship.

**Not tested:** deployment/purchases/payout on BSC testnet, real sponsor payment, live Shops relayer reads/denials, live gas privacy, and Agent 1's browser UI. The reviewer supplied real-token simulation estimates; they are not Agent 2 live results. Ordinary-transfer recovery remains unresolved. Collusion/compromised keys or permits, public payer/timing metadata and a refusing/upgraded token remain limitations.

**Exact next step:** Yash follows the numbered checklist in `docs/SPENDING.md`, starting with `cd contracts`, `npm run build`, then `npm run shops -- sponsor --network testnet --family 33`. Only Yash executes its `start` and `pay-out` commands with `--confirm-testnet`. Decide whether to accept the unsupported-transfer loss limit or commission a separate recovery design before treating this as more than a prototype.
