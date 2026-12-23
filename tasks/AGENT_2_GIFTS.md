# Agent 2: Private gifts

Start this only after `docs/ZCASH_TEST.md` says **go** or **weak go**.

## What you are building

A donor gives in Zcash, so nobody can see who gave. The agency's gifts are then counted on BNB Chain, where everyone can check two things without seeing any amount:

1. **Each donor** can check that their own gift was counted, with a private receipt code.
2. **Everyone** can check one yes/no: families were paid at least the full value of the gifts.

| Question | Answer |
| --- | --- |
| Is it a real need? | Yes. In 2024 a US-Russian citizen was sentenced to 12 years in Russia for giving about $51 to a US charity that helps Ukraine ([RFE/RL](https://www.ecoi.net/en/document/2113997.html), [CBS](https://www.cbsnews.com/news/russian-american-ksenia-karelina-sentenced-to-12-years)). |
| Why a blockchain? | The agency cannot quietly change the count or the answer later. |
| Why Zcash? | On BNB Chain, Zama can hide an amount but not the wallet that sent it. Zcash hides both, and its view-only key lets an auditor count gifts without being able to spend them. |

## How it works

```text
Donor's page        makes a receipt code, puts its address in the Zcash memo, pays with Noir
Zcash test network  hides the donor, the agency, the amount and the memo
Auditor             reads gifts with the agency's view-only key, records them on BNB Chain, encrypted
Gifts.sol           adds them up without seeing them, and closes only with 5 gifts or more
Aegis.sol           runs the aid round as before. It does not change
Gifts.sol           asks Zama: deposit >= money left + value of gifts? Publishes only yes or no
```

"Paid to families" means the agency's deposit minus the money left after every family was processed. The agency shares its encrypted deposit and the auditor shares the encrypted leftover, each with one call to Zama's access list. Without both, nothing can be proved.

## Already done and tested by the reviewer

| File | What it does | Checked |
| --- | --- | --- |
| `contracts/contracts/Gifts.sol` | The whole contract | Compiles. Unaudited |
| `contracts/test/Gifts.test.ts` | 7 tests | 19 deliberate bugs were put into the contract one at a time. Every one made a test fail |
| `contracts/scripts/receipt.ts` | Receipt code, its key, and the memo format | 3 tests, with a fixed example the website must match |
| `contracts/test/Receipt.test.ts` | Tests for the above | |

- All 69 contract tests passed together: 59 old and 10 new.
- Five gifts in one transaction cost about 1.9 million gas, and ten about 3.5 million. Record at most ten at a time.
- On the live test network, simulated calls showed that the contract deploys and reads both finished programmes, that an agency can share its own deposit, and that a stranger cannot. **It has never been deployed for real.**

## Rules

- **Test coins only.** Never buy, request, hold or send real ZEC. Every Zcash address must start with `utest1`, `ztestsapling1` or `tm`.
- Zcash wallets and keys stay in `~/aegis-zcash-test/`, outside this project. Never print, paste or commit a recovery phrase, a spending key or a viewing key.
- Never send a transaction to BNB Chain. Only Yash runs commands with `--confirm-testnet`. Read-only calls are fine.
- Never ask for, print or open a real private key or recovery phrase. Do not read `contracts/.env` or `web/.env.local`.
- Yash makes every commit and push. Never run `git add`, `commit`, `push`, `reset`, `restore`, `checkout`, `stash` or `clean`.
- `contracts/contracts/Aegis.sol` is frozen.
- Never weaken or delete a test to make it pass. Keep all pinned versions.
- Gift amounts and memos are private. `watch.mjs` prints them for the auditor. `gifts.ts` and `verify-gifts.ts` read them but never print, log or save them. The one exception is `check --receipt`, which shows one amount to the person who typed its code.
- Say "not tested" when that is true. A local run is not a testnet run.

**Working next to Agent 1.** You own `contracts/contracts/Gifts.sol`, `contracts/scripts/gifts.ts`, `receipt.ts` and `verify-gifts.ts`, the tests for them, `zcash-test/`, `docs/GIFTS.md` and `docs/ZCASH_TEST.md`. You may add a few lines to `contracts/scripts/runtime.ts` and `contracts/package.json`. Read each again just before you edit it. Leave everything else alone, including `web/` and all other docs.

## Step 1. Try to break the contract

- [ ] Run `cd contracts && npx hardhat test mocha test/Gifts.test.ts test/Receipt.test.ts`. Expect 10 passing.
- [ ] Read `Gifts.sol` for up to 30 minutes and look for a way to count a gift twice, read someone else's amount, or get a false **yes**.
- [ ] If you find one, write the failing test first, then fix `Gifts.sol`, and tell Yash. If not, say so.

## Step 2. Four commands

Write `contracts/scripts/gifts.ts`. Follow `aegis.ts`, reuse its helpers, and add `"gifts"` to `package.json`. Every command can be run again after a failure: it looks at the chain first and sends only what is missing.

| Command | Signs | What it does |
| --- | --- | --- |
| `start` | Deployer | Deploys a new `small` programme with `deploy()` from `run-programme.ts`, closing in two days. Then deploys `Gifts(programme, 0)`. Tops up the auditor to 0.002 tBNB for fees. Saves the current Zcash test height, because older gifts do not belong to this round. Writes `deployments/testnet-gifts.json` |
| `count` | Auditor | Runs `zcash-test/watch.mjs`. Records every new gift with 10 confirmations and at least 0.001 TAZ, in random order, at most ten per transaction |
| `finish` | Auditor, registrar, agency, keeper | Closes the gifts at the demo rate. Runs `enrol`, `prepare` and `fund` for agency 0. Calls `note()`. Pays the families with `keep`. Calls `note()` again. Shares both numbers. Calls `prove()`, gets Zama's signed answer and calls `confirmAnswer()` |
| `check` | Nobody | Prints the count, whether it is closed, the rate, the opened total if any, and the answer. With `--receipt` it asks for a code, without showing it, and prints that one amount |

Details that matter:

- [ ] The **auditor's** wallet comes from the test phrase, the same way `verify-live.ts` gets it. `runtime.ts` holds only its address on purpose, so keep it that way.
- [ ] The **demo rate** is 1,000 token units per zatoshi, so 1 TAZ counts as 100,000 test tokens. Call it made up wherever it appears.
- [ ] `note()` must run after `fund` and before the first payment. If a payment happens first, this round can never be proved.
- [ ] **Sharing** is `allow(bytes32 handle, address gifts)` on Zama's access list, signed by the agency for the deposit and by the auditor for the leftover. The address is `protocol.acl` on testnet and `0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D` on the local network.
- [ ] `receiptIn(memo)` gives the receipt address. If a memo has none, or its receipt was already used, count the gift under a new random address and throw the key away. The gift still counts, but nobody can open it.
- [ ] Before sending, save each gift's Zcash transaction ID, output index and receipt address in `deployments/gifts-journal-<gifts address>.json`. Git already ignores that name. **Never commit it**, because it links Zcash payments to receipts.
- [ ] A receipt whose `giftOf()` is not zero was already counted.
- [ ] `finish` stops with a plain message if fewer than five gifts were counted.
- [ ] Opening the total is off by default. `finish --open-total` asks the agency to open it and then calls `confirmTotal()`.
- [ ] `count --from <file>` reads saved lines instead of running the watcher, for tests.

## Step 3. A full local rehearsal

Write `contracts/test/GiftsFlow.test.ts` with `withNode` from `test/helpers/node.ts`. Test first, then the command.

- [ ] Six gifts, `start`, `count`, `finish`, `check`: the answer is yes, and each receipt code opens its own amount.
- [ ] `count` twice changes nothing the second time.
- [ ] Stop `count` after the journal is saved but before the transaction is sent, then after it is sent but before it is noted. Running it again must count each gift once.
- [ ] Gifts that are too small, too new or older than `start` are left out. A gift with no receipt or a repeated one is counted once.
- [ ] Four gifts: `finish` stops and sends nothing for the aid round.
- [ ] Gifts worth more than families were paid: the answer is no.
- [ ] Capture everything the commands print and save. No amount or memo appears, except the one that `check --receipt` shows.

## Step 4. The giving page

Turn `zcash-test/page/` into the donor's page, still only on http://localhost:4010 and still with the sponsor's kit.

- [ ] Show the receipt code **before** payment, with "Write this down. It is the only way to check your gift later. Anyone who has it can see this one amount. It cannot move money." Continue only after a tick box.
- [ ] The memo is `memoFor(address)`. For the example code in `Receipt.test.ts` the page must show the same address as the test.
- [ ] Never put the code in the address bar, browser storage or a log.
- [ ] Keep the three buttons, the dry run and the exact wallet errors from the test page.
- [ ] Say clearly: "Demo on the Zcash test network. This agency is made up. Do not send real money." Refuse any address that does not start with `utest1`.

## Step 5. Check it independently

Write `contracts/scripts/verify-gifts.ts`, read-only, like `verify-live.ts`. It prints PASS or FAIL lines, never amounts.

- [ ] The number of gifts on BNB Chain matches the journal.
- [ ] The agency can open its deposit and the auditor can open the leftover. Their difference is what the token's own transfers to families add up to.
- [ ] The public answer is right for the gifts in the watcher and the public rate.
- [ ] On BNB Chain, a stranger, the agency and the auditor cannot open any single gift. Nobody can open the total unless the agency opened it.

## Step 6. The live run

Write the exact commands for Yash in `docs/GIFTS.md`, then stop and hand over. The order is:

1. Yash runs `start`.
2. You send four gifts from the donor wallet, each with its own receipt memo. Yash gives two more with Noir on your page.
3. Wait for 10 confirmations, about 13 minutes. Yash runs `count`, `finish`, `check` and `verify-gifts`.

## Step 7. `docs/GIFTS.md`

Two pages at most: the problem, the flow, who sees what, the live evidence, the commands and the limits.

Use this claim, word for word:

> Donors give in Zcash, so nobody can see who gave. Each donor can check that their own gift was counted. Everyone can check that families were paid at least the full value of the gifts.

State these limits openly:

- The auditor counts the gifts. It could leave one out or enter a wrong amount. A donor's receipt shows that, but only if the donor checks.
- The answer proves value, not the same coins. The agency swaps ZEC for tokens elsewhere, and the auditor sets the public rate.
- The number of gifts, the receipt addresses and the counting times are public. That is why gifts are counted in shuffled batches, not one by one.
- If the total is opened, someone who made every gift but one can work out the last one. A total and a yes together also show the least this agency spent, so opening is the agency's choice.
- An agency could use the same aid round for a second gifts contract. Everyone could see that on BNB Chain.
- Many countries limit anonymous gifts. A real programme would need a cap and legal advice.
- Prototype, unaudited, test coins and a made-up agency.

Never write that donors are untraceable or anonymous in every case. Their exchange, their device or their own words can still give them away.

## Not in this task

The website pages for giving and for checking a receipt come later, after Agent 1 has finished with `web/`.

## Before you hand over

- [ ] Run the full contract suite once. Report the exact counts.
- [ ] List every file you changed, what you ran, and what is not tested.
- [ ] Leave the exact live commands for Yash in `docs/GIFTS.md`.

## Handover

(If you stop for any reason, write here: what is half done, which files, and the exact next step.)
