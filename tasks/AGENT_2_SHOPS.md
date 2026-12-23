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

Spend at most 30 minutes. If you reach a goal, write the failing test first, then tell Yash.

- [ ] Learn which shop was paid, as another shop, another family, an observer, or by choosing when to call `payOut()`. Compare events, counters, handles, access rights and HCU.
- [ ] Take money that belongs to a shop, or leave money in the contract that nobody can claim.
- [ ] Make a shop see a payment that was not for it, or miss one that was.
- [ ] Make the family's receipt disagree with what the shop got.
- [ ] Stop the contract for everyone, for example with many tiny payments or a strange shop address.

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

- [ ] The payment was one transaction from that family's wallet to the token. It succeeded, and its gas price was zero.
- [ ] The family's receipt names this shop and is above zero.
- [ ] This shop opens the same number. Each of the other seven opens zero.
- [ ] An agency, the auditor, a stranger and the other shops cannot open the receipt, this shop's number or its total.
- [ ] Nothing about the payment is public.
- [ ] Each PASS line can fail. Prove it by changing one expected value at a time in a test.

## Step 4. Rehearse

- [ ] On the local chain, through the commands: pay a family from a programme, let it pay two shops, then `open`, `pay-out` and the check.
- [ ] Stop after every single write and continue. The result must be the same, and no shop is paid twice.
- [ ] Run it once behind `withLaggingServer`, without one failed transaction.
- [ ] Capture everything it prints and saves. Only `open` may show an amount.

## Step 5. The joint programme for the website

Start this step when Yash says that the small joint run is finished.

- [ ] Add `joint repeats`: the auditor opens the number of repeated cards with `openRepeats()`, and the command prints it. The contract shows it only if it is five or more.
- [ ] Let `export-events.ts` accept the records of `joint-small` and `joint`. Write the same fields as for the other programmes to `web/public/events/<name>.json`, and add:

```json
{
  "enrolment": { "address": "0x…", "desks": 3, "cards": 20, "comparisons": 132, "repeats": 6 },
  "reports": [{ "agency": 0, "spent": "107700000000", "people": "18", "transaction": "0x…" }, null, null]
}
```

- [ ] `repeats` is `null` until the auditor opens it. A report is `null` until its agency opens it. Read opened values from Zama's public decryption, never from `expectedJoint()`.
- [ ] A test exports a finished local joint programme, and finds no ID number, tag, size, card key or match in the file.
- [ ] Run it for the finished small programme. It only reads.

## Step 6. Docs

- [ ] `docs/SPENDING.md`, two pages at most: the gap, the flow, who sees what, the cost, the limits and the live commands.
- [ ] `docs/JOINT_PROGRAMME.md`: `start` now has `--close-in 3600` for the small run. Only the small run uses `pay --batch 1`, because it measures the gas. The large run pays nine at a time, and its check then says that gas was not measured. Add the reviewer's changes above, and the result of the small live run when Yash gives it to you.

## Before you hand over

- [ ] Run the full contract and simulation suites once. Report the exact counts.
- [ ] List every file you changed, what you ran, and what is not tested.
- [ ] Leave the exact live commands for Yash in `docs/SPENDING.md`.

## Contract changes

(Write any changed function, event or rule here, with the reason.)

## Handover

(If you stop for any reason, write here: what is half done, which files, and the exact next step.)
