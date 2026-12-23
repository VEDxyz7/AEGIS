# Agent 2: one hidden list and a fair split

## What you are building

Two new contracts close the two biggest gaps in AEGIS. The reviewer wrote them and tested them. Your job is to attack them, make them easy to run, rehearse them with 200 made-up people, and write the exact live commands for Yash.

| Gap today | What changes |
| --- | --- |
| One registrar holds the whole list, and has to notice when one family enrols twice | Three desks each keep their own list. `Enrolment.sol` finds a person who is on two lists, on encrypted data. No desk, agency or observer is told who it is |
| The first agency pays its whole offer and the last one pays the least, so every agency would rather wait | `AegisFair.sol` pays families at once, as today. When the programme closes, agencies that helped the same family pay equal parts of the cost |
| Donors must take an agency's word for what it spent | An agency can open its own total. Anyone can check it with Zama |

| Question | Hidden list | Fair split |
| --- | --- | --- |
| Is it a real need? | Yes. In Ukraine in 2022, 18 organisations used one shared system to find overlaps | Yes. Insurers that cover the same loss use the same rule, called [contribution by equal shares](https://www.irmi.com/term/insurance-definitions/contribution-by-equal-shares) |
| Why a blockchain? | No desk or agency has to hold the list for the others | No agency has to work out the bill for the others |
| Why Zama? | An ID number is short, so anyone could try them all against a plain hash. A shared list shows who is on it | The split needs every offer and every overlap, and nobody may see either |

## How it works

```text
Desk           checks a person's ID and gives the family a new card
               the ID number becomes a keyed tag on the desk's computer. Only the encrypted tag is sent
Enrolment.sol  compares each new card with the cards from the other desks
               same person: the first card gains the new agencies, and the later card gets a hidden size of zero
               then it enrols every card in AegisFair.sol and locks the list
AegisFair.sol  pays families round by round, exactly as Aegis.sol does
               after closing, settle() splits the cost and refunds what each agency saved
Agency         may open its report: what it spent, and how many people it helped
```

**The split.** Agencies that helped the same family pay equal parts of what it received. Nobody pays more than it offered, and then the others share the rest. The limit here is 12,300 for one person.

| Offers | Today | Fair split |
| --- | --- | --- |
| 10,800 and 12,300 | 10,800 and 1,500 | 6,150 each |
| 10,800, 12,300 and 12,300 | 10,800, 1,500 and 0 | 4,100 each |
| 2,000, 12,300 and 12,300 | 2,000, 10,300 and 0 | 2,000, 5,150 and 5,150 |

Families get the same money either way. On the finished 50-family programme, the three agencies paid 100%, 59% and 29% of their offers. With the split they would have paid 65%, 54% and 60%.

## Already done and tested by the reviewer

| File | What it does |
| --- | --- |
| `contracts/contracts/AegisFair.sol` | `Aegis.sol` plus the split and the donor report. Every function and event of `Aegis.sol` is still there |
| `contracts/contracts/Enrolment.sol` | The desks, the hidden comparison, a review for lost cards, and the hand-over to the programme. It is the programme's registrar, so it also works with `Aegis.sol` |
| `contracts/scripts/idtag.ts` | Turns an ID number into a tag, with a fixed example the website must match |
| `contracts/scripts/programmes.ts` | `jointSmall` (14 people, 20 cards) and `joint` (200 people, 230 cards), and `expectedJoint()` with every right answer |
| `contracts/scripts/wallets.ts` | Wallet numbers for desks (60–62), the list key (63) and cards (100 and up) |
| `contracts/scripts/runtime.ts` | Loads the new contracts by name |
| `simulation/src/model.ts` | The split in plain arithmetic, written another way than the contract |
| `contracts/test/Fair.test.ts`, `Enrolment.test.ts`, `simulation/test/fair.test.ts` | New tests |
| `contracts/test/PerPerson.test.ts`, `Cancellation.test.ts`, `Reentrancy.test.ts` | The old tests now run against both contracts |

- All 115 contract tests and 7 simulation tests pass together. 54 bugs were put into the two contracts on purpose, one at a time, and the tests caught every one.
- The whole 200-person programme ran once on the local chain, in about 720 transactions. Every family, refund, report and treasury amount matched the plain arithmetic, and all 30 repeated cards were found.
- A complete small enrolment, and one settlement, each ran inside a simulated call on the live test network, with Zama's real contracts and the real test token. **Nothing has been deployed for real.**

| Cost | Local chain | Live test network, simulated |
| --- | --- | --- |
| Give out one card | 880,000 gas | 380,000 gas |
| One comparison | 280,000 gas, 245,000 HCU | 110,000 gas |
| Send one card to the programme | 3.1 million gas, 2.8 million HCU | 1.6 million gas |
| Pay one family | 1.0 million gas, 1.9 million HCU | Not measured |
| Settle one agency | 5.2 million gas, 9.6 million HCU | 1.8 million gas |

One transaction may use at most 20 million HCU and 16,777,216 gas. So compare **50** at a time, send **4** and pay **9**.

## Decisions that stay

- Payments to families do not change. Only the refunds do.
- A refund and a report stay hidden, as zero, unless at least `minGroup` families cost the agency its whole offer and at least `minGroup` were shared.
- Cards from the same desk are not compared. A desk sees its own repeats before it sends them.
- A person's first card keeps the family size. Later cards get zero and are never told apart in public.
- The number of repeats becomes public only if it is five or more, and only if the auditor asks.
- Three desks, three agencies, and at most 1,000 cards.

## Rules

- Never send a transaction to BNB Chain. Only Yash runs commands with `--confirm-testnet`. Read-only calls are fine.
- Never ask for, print or open a real private key or recovery phrase. Do not read `contracts/.env` or `web/.env.local`.
- Yash makes every commit and push. Never run `git add`, `commit`, `push`, `reset`, `restore`, `checkout`, `stash` or `clean`.
- `contracts/contracts/Aegis.sol` is frozen, and so is `Gifts.sol` once Yash has run `gifts start`.
- Use only made-up ID numbers from `demoId()`. Never print, log or save a real-looking ID, a tag, the list key, a match or a card's key.
- Test coins only. Never buy, request, hold or send real ZEC. Zcash wallets, keys and receipt codes stay in `~/aegis-zcash-test/`.
- Never weaken or delete a test to make it pass. Keep all pinned versions.
- Say "not tested" when that is true. A local run is not a testnet run.

**Working next to Agent 1.** You own `contracts/` (except `scripts/local-web-fixture.ts` and `scripts/export-events.ts`), `simulation/`, `zcash-test/`, `docs/GIFTS.md`, `docs/ZCASH_TEST.md` and the new `docs/JOINT_PROGRAMME.md`. Agent 1 owns everything else, including `web/`. If a function that Agent 1 uses has to change, write it under **Contract changes** at the end of this file.

**While the live gift round is running**, do not change any file that already exists in `contracts/scripts/` or `zcash-test/`, because Yash is running those commands. New files are fine. He will tell you when the round is finished.

## Step 1. Four live test gifts

Yash has run `gifts start`, so `contracts/deployments/testnet-gifts.json` exists. If it does not, tell him and go to Step 2.

- [x] Make four receipts with `newCode()`, `receiptWallet()` and `memoFor()`. Save the four codes in `~/aegis-zcash-test/receipt-codes.txt`, readable only by you.
- [x] Send four gifts from the donor wallet to the agency's test address, one after another, between 0.002 and 0.01 TAZ each. Each carries its own memo.
- [x] Give Yash the four Zcash transaction IDs. Do not run `count` or `finish`. He does that.
- [x] Pick one of the four codes as the public example for the website. Write only that one under **Handover**. Anyone will be able to open that one test amount.

## Step 2. Try to break the contracts

Read both contracts and spend up to 45 minutes on these goals. If you reach one, write the failing test first, then fix it, and tell Yash.

- [x] Get two limits for one person, or lose the help of an agency from a second desk.
- [x] Learn who is on two lists, as a desk, an agency, the auditor or an observer. Compare events, public counters, handles and access rights.
- [x] Stop the programme for good, for example with a card that the programme refuses.
- [x] Make one agency pay more than it offered, or take more out than is left.
- [x] Learn another agency's cost, or how many families overlap.
- [x] Make it matter who pays first.

Known and accepted: a dishonest desk can invent a family, enrol a number it saw somewhere, or keep a copy of a card it gave out. Write this in the docs as a limit.

## Step 3. The commands

Write `contracts/scripts/joint.ts` and add `"joint"` to `package.json`. Reuse `prepare`, `fund`, `keep`, `settle` and `sweep` from `run-programme.ts`, and `write`, `quiet` and `reflected` from `transactions.ts`. Every command looks at the chain first and sends only what is missing, so it can always be run again.

| Command | Signs | What it does |
| --- | --- | --- |
| `start` | Deployer | Deploys `Enrolment`, then `AegisFair` with `Enrolment` as its registrar, then calls `setProgramme`. Tops up the desks for fees. Saves `deployments/<network>-<name>.json` |
| `enrol` | Desks, keeper | Gives out every card in the order of `rows`, compares, lets the desks finish, and sends every card to the programme |
| `pay` | Agencies, keeper | Funds and pays the three rounds |
| `close` | Keeper | Waits for the closing time, then settles the three agencies and sweeps |
| `report --agency 1` | That agency | Opens the donor report |
| `full` | All of them | Runs `start`, `enrol`, `pay` and `close` in order |
| `check` | Nobody | Prints public progress, and any report that is open |

- [x] `--programme joint-small` is the default. `--programme joint` is the large one. `--network` and `--confirm-testnet` work as in `aegis.ts`.
- [x] Desks and cards come from the test phrase with `walletAt()` and the numbers in `wallets.ts`. On the local chain, use its public development phrase. Do not add anything to `.env`. `runtime()` knows only the 50 families in the roster, so give it `small` and take the cards from the phrase.
- [x] Desks encrypt for `Enrolment`, not for the programme: the tag as `euint64`, then the size and the agencies as two `euint8`. Agency 0 is bit 1, agency 1 is bit 2, agency 2 is bit 4.
- [x] One encryption can cover several cards of the same desk, and its proof works for each `register` call. The limit is 25 cards, or 2,048 bits. Use about 10, so a long run needs far fewer answers from Zama.
- [x] Set the closing time late enough: 2 hours for the small programme and 5 hours for the large one, with an option to change it. Enrolment must end at least 30 minutes before closing.
- [x] Print how many cards, comparisons and payments are left, so Yash can see that a long run is moving.
- [x] Add `joint budget`. It prints the test BNB each wallet has and still needs at the current gas price, and sends nothing. The reviewer expects about 0.3 test BNB for the large programme.

## Step 4. Rehearse with interruptions

- [x] Run `joint full` for the small programme on the local chain. Compare every amount with `expectedJoint()`.
- [x] Stop it after every single write, as `Resume.test.ts` does, and continue. The result must be the same.
- [x] Capture everything it prints and saves. No ID number, tag, list key, family size or match may appear.

## Step 5. An independent check

Write `contracts/scripts/verify-joint.ts`. It only reads, and prints PASS or FAIL lines without amounts.

- [x] Every card opens its own size, limit and total, and all three are right. Repeated cards show zero.
- [x] The token's own transfers add up to what each family received.
- [x] Each agency's refund and report are right. So are the auditor's counts, the treasury amount and the number of repeats.
- [x] A desk, an agency, another family, the auditor and a stranger cannot open a card's tag, size, agencies or match, or a family's payment.
- [x] Repeated and ordinary cards took the same public steps. On testnet, compare the gas of single payments too.
- [x] Each PASS line can fail. Prove it by changing one expected value at a time in a test.

## Step 6. The large rehearsal

- [x] Run the whole 200-person programme once on the local chain through your own commands, then your own check.
- [x] Record the number of transactions, the total gas, and the largest HCU and gas in one transaction.

## Step 7. Three small repairs from the review of Private gifts

Only after Yash says that the live gift round is finished. If he has not said so when you get here, do Step 8 first and tell him that this step is waiting.

- [x] `npm ci` fails in an empty folder with `zcash-test/page/package-lock.json`, because `bufferutil` and `utf-8-validate` are missing from it. Repair the lock file without changing any other version, and prove it with a clean install in a temporary folder.
- [x] `docs/GIFTS.md` names the woman who was sentenced for giving to charity. Say "a US-Russian citizen" instead, as the task file does.
- [x] `gifts.ts` starts the Zcash watcher with the BNB test keys in its environment. Pass on only `PATH` and `HOME`.

## Step 8. `docs/JOINT_PROGRAMME.md`

Two pages at most: the two gaps, the flow, who sees what, the split table, the evidence, the live commands and the limits. Write the commands for the small programme first, then the large one. Do not run them on testnet.

State these limits openly:

- All desks must use the same kind of ID number. A wrong or different number gives a second limit.
- Desks are trusted to check people. A dishonest desk could invent a family, or enrol someone else's number first. A family whose card has no limit can ask its desk for a review, and only the auditor learns which earlier card it matches.
- A desk that keeps a copy of a card can see whether that card has a limit.
- Everyone can see which desk gave out a card. So a desk must not stand for one small place.
- The number of comparisons grows with the square of the list. This suits a few hundred families. A larger programme needs smaller lists, for example one for each district.
- Small programmes often have their refunds and reports held back.
- Prototype, unaudited, test tokens, made-up people and fictional agencies.

Draft claims, waiting for Yash's approval:

> Each desk keeps its own list. AEGIS finds a person who is on two of them, and no desk or agency is told who it is.

> It makes no difference which agency pays first. When the programme closes, agencies that helped the same family pay equal parts.

## Before you hand over

- [x] Run the full contract and simulation suites once. Report the exact counts.
- [x] List every file you changed, what you ran, and what is not tested.
- [x] Leave the exact live commands for Yash in `docs/JOINT_PROGRAMME.md`.

## Contract changes

None. `Aegis.sol`, `AegisFair.sol`, `Enrolment.sol` and `Gifts.sol` are unchanged. The later Step 7 patch only restricts `gifts.ts` child-process environments; its API is unchanged, so Agent 1 needs no contract API migration.

## Handover

23 December 2026. Four live TAZ gifts sent after Zcash start height 4,776,728. All four were observed with at least ten confirmations and matching amounts/memos. Public example receipt: `KH7W-1FKC-A4W4-74QN`. Only this test receipt is public. The other codes remain owner-only outside the project.

- `bbc52ef6cb4d4d832dc28f5027e990ca4d691d592ca7e021cfc0dbfb8ba7c47d`
- `2061bd4e6dec25486db3547666559391f13e237f9efa2b2006fb2b5ef57e3b3d`
- `a53b04661527c1ca771e82f20f8363bc4f652e29f5d816f23531d18a62b2c096`
- `4642b7c3d5ea0a3c72d0c5e77aa67b2869793c9bc93ac8787edf56c230002c37`

Steps 1–6 are implemented and locally exercised; Step 8 is in [JOINT_PROGRAMME](../docs/JOINT_PROGRAMME.md). Agent 2 ran no `count`, `finish` or BNB transaction. Yash has now confirmed the live Gifts round finished with all 11 checks PASS. [Step 7 maintenance](#step-7-completion) is completed below.

Changed files owned by Agent 2:

- `contracts/scripts/joint.ts`: start/enrol/pay/close/report/full/check/budget; public, atomic recovery records and nonce-reserved deployments. Original row order is retained while encrypting up to ten cards per desk. Batches are validated before any write. Uses existing funding, keeper and transaction helpers.
- `contracts/scripts/verify-joint.ts`: read-only receipt recovery, authorised records, aggregate comparisons, all private ACLs, five role-class denial probes, public shapes and a live single-payment gas check.
- `contracts/package.json`: only the `joint` command; dependency pins and lockfile unchanged.
- `contracts/test/Enrolment.test.ts`: one incremental-registration/comparison regression; no exploit found and no contract fix.
- `contracts/test/JointCommands.test.ts`: small programme, no-op resume, every-write recovery (including initially unfunded desks), public logs/record schema, per-desk proof reuse, invalid-batch refusal before writes, opened reports and all 16 local verifier results rejecting a changed expected value.
- `contracts/test/JointLarge.test.ts`: 200-person / 230-card full rehearsal and independent verification with gas/HCU bounds.
- `docs/JOINT_PROGRAMME.md`: flow, access, results, limits, draft claims and exact unexecuted small/large live commands.
- This task's handover and contract-change note. Agent 1's files were left alone.

Commands/evidence:

- Initial `cd contracts && npm test`: 115 passing (3m). `cd simulation && npm test`: seven passing.
- `npx --no-install hardhat test mocha test/Enrolment.test.ts`: 14 passing (7s).
- Targeted joint rehearsals passed; new red checks caught six encryption proofs instead of three and invalid-batch validation after writes. Those operator issues were fixed without changing contracts or weakening assertions.
- Final `cd contracts && npm test`: **120 passing (5m)**. Final `cd simulation && npm test`: **7 passing**, zero failures (3.45s). The refined large rehearsal used 742 transactions and 6,497,767,953 gas; maxima were 14,577,228 gas, 16,983,576 HCU and 2,920,000 depth HCU.
- Standalone budget invocation left the local block number unchanged. Read-only BSC gas price was 100,000,000 wei (0.1 gwei). Unguarded public start exited 1: `Public-network writes require --confirm-testnet`.
- An additional local rehearsal began with all three desks at zero BNB, topped each up, completed, and passed all 16 independent checks.
- SDK 3.10.0 public decryption read the existing main programme's public funding result through the real relayer with an ethers `VoidSigner` (cannot sign/send): PASS. This checks public reading only, not a joint deployment.

Not tested: joint BSC deployment/transactions, live relayer timings, live single-payment gas privacy, real identity workflows, power/disk-failure recovery. The prior reviewer's 54 mutations were not rerun. No new cryptographic algorithm, on-chain grant or public decryption was introduced. No `.env` file was read and no commit/push was made.

Next step: Yash reviews and runs the joint-small programme using JOINT_PROGRAMME. Joint claims there remain drafts awaiting approval; no joint testnet command was run by Agent 2.


## Step 7 completion

23 December 2026, after Yash explicitly confirmed the live Gifts round finished. All three requested repairs are complete:

- Added only three missing optional lock entries, checked against published npm metadata: `bufferutil@4.0.9`, root `utf-8-validate@5.0.10`, and `rpc-websockets`' nested `utf-8-validate@6.0.6`. All 531 existing package entries, the root lock entry and the page manifest are unchanged.
- A clean temporary folder containing only the repaired manifest/lock ran `npm ci --no-audit --no-fund`: exit 0, **488 packages added in 5s**, Node **v24.12.0**, npm **11.6.2**. All three native versions are present and npm left the lockfile unchanged. The original lockfile also installed here (485 packages in 7s), so the reviewer's original failure was not reproduced on this machine. No project node_modules was installed or changed.
- `docs/GIFTS.md` now says “a US-Russian citizen”. Both Zcash child invocations in `gifts.ts` receive only `PATH` and `HOME`. The new environment regression failed before the fix and passed afterward; failure output checks key names/booleans without dumping environment values.

Live evidence: Agent 2 ran `node scripts/gifts.ts check --network testnet` without loading `.env`. It returned **6 gifts, closed, answer yes, total not opened**. Yash reports **all 11 live verifier checks PASS**; Agent 2 did not rerun that private verifier. GIFTS contains both deployed contract addresses and all 28 transaction hashes copied from the public deployment record, validated in order.

The requested full contract suite was run **once** for this maintenance task: `cd contracts && npm test` exited 0 with **121 passing (5m)**. The real `watchLines()` invocation also passed with the isolated child environment; snapshot contents stayed in memory. The environment regression separately passed after its failure-output checks were made safe.

Files changed in this maintenance task:

1. `zcash-test/page/package-lock.json` — three missing native entries only.
2. `contracts/scripts/gifts.ts` — isolated environments for watcher and height helper.
3. `contracts/test/GiftsEnvironment.test.ts` — new child-environment regression.
4. `docs/GIFTS.md` — anonymous historical wording, live result, both addresses, all hashes; removed obsolete pending-run instructions.
5. `zcash-test/README.md` — current live checkpoint and clean-install evidence.
6. `docs/JOINT_PROGRAMME.md` — Step 7 completion status.
7. This task's checklist and handover.

No Solidity contract or deployment record changed. No `.env` read, public transaction, commit or push. Browser tests and the private live verifier were not rerun during maintenance.
