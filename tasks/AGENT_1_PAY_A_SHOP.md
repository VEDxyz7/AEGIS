# Agent 1: pay a shop in private

A family can already hand all its money to a cash agent. Now it can also pay one shop an exact amount. Everyone sees that a wallet paid one of eight shops. Only the family and that shop learn which shop it was, and how much it got.

| Part | What it gives AEGIS |
| --- | --- |
| A. Two missing tests | Small gaps the reviewer found in the gift check |
| B. Pay a shop, on `/family` | The family pays over Nym, with no BNB and no fee |
| C. The shop's till, `/shop` | A shop opens its own payment. Judges can compare two demo shops |
| D. Measure it over Nym | Honest times for the report |

**Do not polish anything.** Use the styles that exist, plain text and basic buttons. Yash designs the final look himself when the technical work is finished.

## Why it is needed

On a public chain, a payment shows the shop's address. That address can show where a family lives, what it believes or that someone is ill, for example when the shop is a pharmacy. Zama's token hides the amount but not the receiver. So all shops share one contract, and the shop number is hidden inside the amount.

## How it works

```text
Family page   puts the shop number into the last digits of the amount, and encrypts that one number on the page
Token         confidentialTransferAndCall(Shops, number, proof, "")     sent once, the fee sponsor pays
Shops.sol     gives every shop its own hidden number for this payment: the amount for the right shop, zero for the others
Shop          opens its own number for "payment 37"
```

## What exists already

| File | What it does |
| --- | --- |
| `contracts/contracts/Shops.sol` | The contract. 11 tests pass, and the bugs put in on purpose were caught |
| `contracts/scripts/shopcode.ts` | `hiddenPayment(amount, shop)`, `readPayment(value)` and the eight made-up shop names |
| `contracts/scripts/wallets.ts` | `shopStart` = 80. The eight shops are wallets 80 to 87 of the test phrase |

Useful reads: `payments()`, `lastPaymentOf(family)`, `paymentOf(number)` with `from`, `previous` and `paid`, `partOf(number, shop)`, `totalOf(shop)`, `shopNumber(address)`, `shopList()`. Event: `Paid(payment, from)`.

- **The amount.** Money has two decimals and the token has six. The hidden number is a few millionths below the amount, so a family can spend everything it has. Always turn an opened number back with `readPayment`. Show a wallet balance rounded down to two decimals, because a payment leaves a few millionths behind.
- **Too little money.** The token then moves zero, and the family's receipt says zero. Nobody was paid.
- **Cost.** One payment takes about 2.3 million gas on testnet with eight shops. That was measured in a simulated call with the real token. The fee sponsor already accepts a gas limit of 2.8 million.
- **Your own test** showed that the page can encrypt over Nym in about a minute. The three-minute worst case comes from Nym changing its route. Yash accepts that wait, so Part B of the last task is a **go**. Say so in `docs/NYM_REPORT.md`, and keep both times for visit 3.

## Rules

- Never send a transaction to a public network. Only Yash does that. Read-only calls are fine.
- Never ask for, print or open a real private key or recovery phrase. Do not read `contracts/.env` or `web/.env.local`.
- Yash makes every commit and push. Never run `git add`, `commit`, `push`, `reset`, `restore`, `checkout`, `stash` or `clean`.
- `Aegis.sol`, `AegisFair.sol`, `Enrolment.sol`, `Gifts.sol` and `Shops.sol` are Agent 2's. If something in `Shops.sol` does not fit the page, write it in the handover.
- The shop, the amount, the payment number, a key or a PIN never goes into the address bar, browser storage, a log, an error text, a note for the report script or a request outside the tunnel. The last argument of the transfer is always `0x`, because everyone can read it.
- No request may leave `/family` outside Nym, and there is no option to continue without it.
- The public demo family never sends a transaction.
- Never weaken or delete a test to make it pass. Keep all pinned versions.
- Say "not tested" when that is true. The stand-in is not Nym, and the local chain does not encrypt.

**Working next to Agent 2.** You own `web/`, `contracts/scripts/local-web-fixture.ts`, `AGENTS.md` and `docs/`, except `docs/GIFTS.md`, `docs/ZCASH_TEST.md`, `docs/JOINT_PROGRAMME.md` and `docs/SPENDING.md`. Agent 2 owns the rest of `contracts/`, `simulation/` and `zcash-test/`, and for this round also `contracts/scripts/export-events.ts`. Leave `web/app/home.tsx` alone. Yash may be running live commands from `contracts/`, so change nothing there except your fixture file.

## Part A. Two missing tests

- [ ] A donor opens a gift on the first page load, and then the tunnel closes. The result stays, the page says that the connection has ended, and it does not load itself again. Today the only test of this happens after a reload, so `mayReload: () => true` goes unnoticed.
- [ ] `answerText(3n)` says "No". Today a round that failed its promise could be shown as "Yes" without a test noticing.

Prove each new test by breaking the code once.

## Part B. Pay a shop

### B1. Settings

- [ ] `web/public/events/shops.json` holds the chain, the Shops contract, the token, the first block and the shop names. A script copies them from `contracts/deployments/testnet-shops.json`, as `sync-gifts.mjs` does. With no file, the page says "Paying a shop is not set up yet."
- [ ] Copy `shopcode.ts` into the website. A test fails if the copy differs.

### B2. Encrypting on the page

- [ ] Move the encryption out of the test page into one shared file, and let both pages use it. Keep what made it work: `offloadEncrypt: false`, one thread, providers as objects, and the Sepolia server on the gate's list.
- [ ] `npm run build` saves Zama's two public files first, with your script, and stops if they changed. If the right files are there already, it downloads nothing. The folder is now in `.gitignore`. Name each file after its hash, and let browsers keep it for a year.
- [ ] Every visit to `/family` loads both files once the connection is ready, whether the family pays or not. Otherwise the website's host could tell who is about to pay.
- [ ] Do everything that does not depend on the amount early, and for every family alike, so that less is left to do after "Pay".

### B3. The screen

Put it under "Get my cash", with the same conditions: every enrolled family has it, paid or not, and it opens when the programme has closed.

- [ ] Choose a shop, type an amount with at most two decimals, and see "You can spend UAH …". An amount above that is refused before anything is encrypted.
- [ ] Ask once more: "Pay UAH 250 to City Pharmacy (demo)? Only you and this shop will know. Other people can see that this wallet paid one of eight shops."
- [ ] While it works: "Preparing your payment. Over the private connection this takes one to three minutes. You can do it before you go to the shop. Keep this page open."
- [ ] After the receipt: "Paid. Tell the shop this number: 37." Then open the family's own receipt and show the shop and the amount. If it says zero: "Nobody was paid, because the wallet did not hold enough money."
- [ ] "Your payments" lists the last five receipts, by following `previous`. Open them together with the balance, in one request. Every family sees this block, also when it is empty.
- [ ] The demo family does everything except sending: it encrypts, builds the transaction, estimates the gas and stops.

### B4. Sending exactly once

- [ ] Use the sending code of `cash.ts` for both, instead of a second version: ask the sponsor first, sign once with a fixed nonce, send once, then look for the result by its hash.
- [ ] While the result of a payment is unknown, both "Pay" and "Get my cash" stay off, and only "Check again" is offered. It asks about the same hash and never signs again.
- [ ] The page never loads itself again after a payment may have been sent.
- [ ] If the family closes the page too early, its next visit shows in "Your payments" whether the money arrived. Say this in the message about a lost connection.

## Part C. The shop's till

`/shop` is a plain page over a normal connection, like the agency page. Say "Normal connection" on it.

- [ ] A shopkeeper connects the shop's wallet. A wallet that is not a shop gets a clear message.
- [ ] `NEXT_PUBLIC_DEMO_SHOP_KEYS` holds two keys with a comma between them. The page offers "View as Green Grocer (demo)" and "View as City Pharmacy (demo)", or whichever two shops they belong to. The keys are public on purpose, and can only sign decryption requests. The build refuses a key that is not a shop in `shops.json`.
- [ ] Type a payment number. The answer is "Payment 37: UAH 250 for your shop.", "This payment was not for your shop." or "There is no payment with this number yet."
- [ ] List this shop's payments among the latest 20. Open its own 20 numbers in one request, and show only those above zero, with number, amount and time.
- [ ] Show the money waiting for the next pay-out.
- [ ] Never show the family's wallet address. A till does not need it.

## Part D. Tests, measurement and docs

Add a Shops contract to the local fixture: `getFactory('Shops')`, the local token, and `walletAt(phrase, shopStart + i)` for eight shops.

- [ ] A family pays UAH 250 to shop 3. The page shows the payment number and the receipt. The till of shop 3 shows UAH 250, and the till of shop 1 says "not for your shop".
- [ ] A family spends its whole balance, and makes two payments one after another.
- [ ] Too much, zero, three decimals and letters are refused, and nothing is sent.
- [ ] A lost answer, a silent answer and a tunnel that closes after sending never lead to a second transaction. "Check again" finds the first one.
- [ ] The sponsor refuses. Nothing is sent, and the message says so.
- [ ] The shop, the amount, the number and the key appear in no address bar, storage, page source, console line or request outside the tunnel.
- [ ] Both encryption files are loaded on a visit that pays nothing.
- [ ] Everything about "Get my cash", the PIN and the reload still passes.
- [ ] Run the whole browser suite and a production build. Then run `nym-report.mjs --probe`. It must say `addressCleared: true`.
- [ ] Add `--pay` to `nym-report.mjs`: the demo family's dry run over real Nym. Make three visits, one after another, and report every time, repeat, reload and failure.
- [ ] Write `docs/WEB_APP.md`, `docs/NYM_REPORT.md` and a section in `docs/PRIVACY.md`. Use this table:

| Who | What they learn from a payment |
| --- | --- |
| The family | Shop, amount and payment number |
| The paid shop | Amount, payment number and the paying wallet |
| The other seven shops | That payment 37 was not for them |
| Everyone | The paying wallet, the time, and that it paid one of eight shops |
| BNB's, Zama's and the sponsor's servers | The same as everyone, from a Nym exit |

Also state these limits: a wallet that pays has probably received money. The shop can look up the wallet's other public steps. A shop that returns money on the chain would show itself, so returns are in cash.

Draft claim, waiting for Yash's approval:

> A family can pay a shop, and nobody else learns which shop or how much.

## Before you hand over

- [ ] Report the exact test counts, every file you changed, and what is not tested.
- [ ] Build one review zip with **all** current files, not only yours, so the reviewer can run it: `git ls-files -co --exclude-standard | zip -q aegis-review.zip -@`. The name is already ignored by git.

## Handover

(If you stop for any reason, write here: what is half done, which files, and the exact next step.)
