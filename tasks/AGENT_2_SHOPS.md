# Agent 2: private spending, and the joint programme for the website

| Job | What it gives AEGIS |
| --- | --- |
| A. Private spending | Commands, an independent check and a rehearsal for `Shops.sol` |
| B. Joint programme on the website | One public file with everything the website needs about the hidden list, the fair split and the donor reports |

## Private spending in short

On a public chain, a payment shows the shop's address, and that can show where a family lives or that someone is ill. So eight shops share one contract. The family encrypts one number: the amount, with the shop number in its last four bits. The contract gives every shop its own hidden number for each payment. It is the untagged amount minus 16 millionths for the right shop and zero for the other seven. The shop tag returns to the family as change; its own receipt retains the tag.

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
| `contracts/test/Shops.test.ts` | 13 tests. The bugs put into the contract on purpose were caught |
| `contracts/scripts/wallets.ts` | `shopStart` = 80: the shops are wallets 80 to 87 |

| Cost with 8 shops | Testnet, simulated with the real token |
| --- | --- |
| Deploy | 2.0 million gas |
| One complete payment, including proof checking | About 3.1 million gas; plan 4 million |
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

Check marks mean attack attempts were completed, not that an attack succeeded. The revised-flow review and unchanged unsupported-transfer limit are recorded below.

Review the changed lines for about 15 minutes. If you reach a goal, write the failing test first, then tell Yash.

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

For `sponsor`, send `pm_isSponsorable` to `https://bsc-megafuel-testnet.nodereal.io` with the family's address, the token, the method `0xde642119` with empty values, and a gas limit of 4 million. All public Shops transaction limits/budgets use 4 million. The reviewer reports acceptance; Agent 2's current read-only probe still declines. See SPENDING.md; do not label a policy probe as a completed sponsored payment.

## Step 3. An independent check

Write `contracts/scripts/verify-shops.ts --payment 37 --family 33 --shop 3`. It only reads, and prints PASS or FAIL lines without amounts.

- [x] The payment was one transaction from that family's wallet to the token. It succeeded, and its gas price was zero.
- [x] The family's receipt names this shop and is above zero.
- [x] This shop opens the actual net debit (nominal amount minus 16 millionths), without a shop tag. Each other shop opens zero.
- [x] An agency, the auditor, a stranger and the other shops cannot open the receipt, this shop's number or its total.
- [x] No private value is publicly decryptable. Payer, time, payment number and receipt links remain public.
- [x] Receipt time and all three token transfers match. The family balance fits every purchase and all subsequent inflows/outflows at the checked block.
- [x] Shop reads use fixed groups of 20, not a selected customer alone.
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

24 December 2026. **Steps 1–4 and 6 updated for the revised Shops contract.** Step 5 remains complete; its live result and commands are in [JOINT_PROGRAMME](../docs/JOINT_PROGRAMME.md). The four protected files (`Shops.sol`, `shopcode.ts`, `Shops.test.ts`, and `PRIVACY.md`) retain their initial SHA-256 hashes. No dependency version, `.env`, public deployment record or Agent 1 file changed. No public transaction, commit or push.

### Review

The changed-line review ran about 15 minutes (approximately 06:32–06:48 UTC). Five new regression tests cover different shop histories followed by cash collection; maximum valid uint64 prices; tag-only/invalid/short inputs; operator-versus-family change routing and denied reuse; and five/ten-shop boundaries. No new bug was found in the revised supported flow under the configured token's standard transfer behaviour.

Four faults in isolated temporary contract copies were caught by `ShopsChange.test.ts` (the equal-history/cash regression): omitted change, crediting tagged money, sending change to the token, and omitting receipt time. Each copy produced a failing test; the original protected source was never edited. Copies were removed.

For an actual incoming amount S, a valid tag returns S mod 16 and credits S minus that tag. An invalid tag credits zero, returns no change and leaves the full amount available to the token's refund. Thus the standard token leaves custody equal to its prior liability plus the new untagged price; cash sees no shop-dependent residue. Ordinary outgoing transfers invoke no recipient callback in the installed token. A refusing/malicious/upgraded token is outside that guarantee; live behaviour must still be checked.

The old manual plain-transfer probe was rerun and still failed conservation (0 passing / 1 failing). It was retired during the requested `contracts/review/` cleanup, not fixed or counted as a passing test. Ordinary `confidentialTransfer` to Shops remains an unsupported route that strands uncredited tokens. The removed probe never belonged to the default suite; no regression assertion was deleted to make that suite pass.

### Commands and verifier

- `shops.ts`: same five commands; 4M public gas limit and sponsor quote, explicit local cap; `open` reads a fixed 20-payment group and rejects a legacy tagged shop part. Only `open` prints private purchase details. Durable signed transaction/address recovery remains intact.
- `verify-shops.ts` plus `shops-ledger.ts`: seven PASS/FAIL verdicts. Distinguish payment, change and empty refund around the public Paid event; tagged receipt equals actual gross payment, selected shop part equals net debit, all other parts are zero. Check receipt time and the entire family receipt chain. Agencies, auditor, stranger, cash agent, other family and shops are denied prohibited receipt/flow/balance/part/total handles; no handle is publicly decryptable.
- Balance reconciliation opens a pre-deployment balance and a closing balance at one fixed block, then sums actual token transfer events from deployment through that block. Self-transfers count on both sides. Later aid, minting and cash collection are included; neither a synthetic expected programme nor a journal supplies the private answer. Missing history/decryption errors fail closed. Values stay only in the family's session memory. Historical reads depend on an RPC retaining that history.
- `joint.ts`: before a fresh start saves a closing deadline or deploys anything, require deployer reserve plus all desk/keeper deficits and transfer fees. Agencies must separately have their own fee budgets. `joint budget` prints the combined deployer pool and individual shortages. Existing runs retain progress-aware enrolment/top-up recovery. This changes no aid gas rates: 4M is the Shops budget; joint registration/comparison/card rates remain based on its live run.

### Local rehearsals and results

The paying family's balance and all eight shop balances match untagged actual net transfers. Each purchase emits exactly three token transfer events; family receipt time matches the block. Normal and lagging-server flows run through aid, two purchases, both open answers, payout and verification. Later income, a self-transfer and full cash collection also reconcile. Altering the expected balance produces only the balance FAIL line. All seven verdicts have negative expected-value tests. Captured output/journals expose no private values or keys except authorised `open` output. All new spending writes resume after a mined-before-journal interruption with no duplicate transfer. Existing aid recovery includes an OS process kill; a new Shops-process OS kill is not tested.

Final `cd contracts && npm test`, run once after the code changes: **155 passing (6m), exit 0**. This includes all 26 spending tests, the five funding tests, local/lagging/recovery rehearsals and the 200-person/230-card joint programme. Focused spending/review rerun: **13 passing (51s)**; focused funding: **5 passing (6s)**. `cd simulation && npm test`: **7 passing, 0 failing**, duration **2400.592416 ms**. Node **v24.12.0**, npm **11.6.2**. One earlier broader targeted run received SIGTERM (exit 143; cause unverified), after its completed checks passed; it was not counted as successful. Split reruns and the final full suite then passed.

### Every file changed in this update

- `contracts/scripts/shops.ts`
- `contracts/scripts/verify-shops.ts`
- `contracts/scripts/shops-ledger.ts` (new)
- `contracts/scripts/joint.ts`
- `contracts/test/ShopsCommands.test.ts`
- `contracts/test/ShopsReview.test.ts`
- `contracts/test/ShopsChange.test.ts` (new)
- `contracts/test/JointFunding.test.ts`
- `contracts/review/ShopsDirectTransfer.probe.ts` (removed; directory removed)
- `docs/SPENDING.md`
- `docs/JOINT_PROGRAMME.md`
- `tasks/AGENT_2_SHOPS.md`

### Not tested and questions

No live Shops deployment, purchase, payout, relayer permission check or gas-privacy test was run. Agent 1's browser UI was not tested. Local zero-gas-price purchases are a zero-base-fee stand-in, not a live sponsor result. Endpoint compromise/collusion and token upgrades remain limits.

**Sponsor discrepancy:** the reviewer reports 4M accepted, but the official-token/family-33 empty-argument probe returned `sponsorable:false` at 4M. Checksum token, explicit zero gas price, selector-only data and family 1 also declined. API shape was checked against MegaFuel's documented fields. The current fallback estimate is 0.0004 test BNB at 0.1 gwei. An async question requests the reviewer's accepted public request fields, excluding all keys/private headers. No alternative endpoint, transaction or policy bypass was attempted.

### Exact live commands — Yash only

The numbered [spending checklist](../docs/SPENDING.md#live-checklist--yash-executes-writes) has expected results and recovery. From the project root:

```sh
cd contracts
npm run build
npm run shops -- sponsor --network testnet --family 33
# Resolve a decline before claiming fee-free spending. Only Yash sends the following transactions.
npm run shops -- start --network testnet --confirm-testnet
npm run shops -- check --network testnet
```

Family 33 now pays through its page. The following uses example payment 37/shop 3: replace both with the real values. No command contains a purchase amount.

```sh
node --env-file-if-exists=.env scripts/verify-shops.ts --network testnet --payment 37 --family 33 --shop 3
npm run shops -- open --network testnet --payment 37 --shop 3
npm run shops -- pay-out --network testnet --confirm-testnet
npm run shops -- check --network testnet
node --env-file-if-exists=.env scripts/verify-shops.ts --network testnet --payment 37 --family 33 --shop 3
```

For the new large joint run, check and fund the printed pool/agency budgets first. A shortage must send nothing and create no closing deadline:

```sh
npm run joint -- budget --programme joint --network testnet
npm run joint -- start --programme joint --network testnet --confirm-testnet
npm run joint -- enrol --programme joint --network testnet --confirm-testnet
npm run joint -- pay --programme joint --batch 9 --network testnet --confirm-testnet
npm run joint -- close --programme joint --network testnet --confirm-testnet
node --env-file-if-exists=.env scripts/verify-joint.ts --programme joint --network testnet
```

Optional agency/auditor publication and the read-only public export remain in JOINT_PROGRAMME.md. All `--confirm-testnet` commands above are for Yash; Agent 2 has not run them.

**Next step:** Yash compares the accepted sponsor request or resolves the decline before live spending, and may follow the funding-checked large-joint checklist. The independent verifier must return seven PASS lines; a policy approval alone does not prove a sponsored payment. Progress and decisions are recorded in this task handover under the concurrent file-ownership rule.
