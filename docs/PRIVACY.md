# Privacy

AEGIS shows each person only what belongs to them. On the chain, every private number is a reference to an encrypted value. Everyone can see the reference. Zama's access list decides who can open the value.

## The rules

1. Every registered family goes through every round with the same calls and events. A family that an agency does not cover receives an encrypted zero.
2. The contracts never branch, stop, skip or write an event because of an encrypted value. Only an answer that Zama has signed for the public may do that, and only the ones [listed below](#public-decryption).
3. An agency cannot open any family's payment, total or coverage, and cannot choose families.
4. A family opens only its own record. The auditor sees totals of agencies only, apart from one [review](#joint-programme) that a family's own desk asks for.
5. The contracts record the amount that the token reports as sent, even if it differs from the amount that was asked for.
6. Opened values stay in the session of the person who may see them. They are never logged, stored or shown elsewhere.
7. Every new access right and every new public answer needs a written reason in this file and a test of who is refused.

## Access

| Role | Permitted information and actions |
| --- | --- |
| Registrar | Knows the identity, household size and coverage from off-chain enrolment. Enrols and locks. Receives no protocol access to payment plaintext. |
| Agency | Knows its own offer, funding and refund. May decrypt its own total covered people to plan its deposit. Covered family counts and individual sizes, payments, totals and coverage remain confidential. |
| Family | Decrypts its own household size to verify its programme limit, and its own token receipts and cumulative AEGIS total to check payments. It can read its encrypted zero total from enrolment so the family view has an authorised starting balance. |
| Auditor | Decrypts aggregate unspent balance and counts paid in full or reduced for each completed round. Has no family plaintext or privileged authority over transfers. |
| Keeper and public | See wallets, round ordering, cursors, timing, ciphertext handles and the approved funding yes/no. The keeper can use the same public progress functions as any caller. |
| Treasury | Receives and can decrypt its pooled confidential transfer. |

Agencies, the auditor and the public cannot decrypt any household size. The authorised family sees only its own.

Member, agency, registrar, auditor and treasury addresses are distinct within the contract. The registrar must still verify that one operator does not control conflicting roles through different wallets.

## Demo family key

The website can publish the key of one made-up family, so that anyone can see a real decryption without a wallet. That family's record is public by choice. No new on-chain access is granted, and every other family stays closed to that key. The key signs decryption requests only. [Details](WEB_APP.md#view-as-a-demo-family)

## The family page

`/family` opens one record, using the family's card: a link and an 8-digit PIN. The link holds the family's key after `#`, encrypted with the PIN. The page removes the card from the address bar as it loads. The key exists only in memory, after the right PIN.

- **Why a PIN:** Chrome saves the full link in its history, and clearing the address bar does not remove it. The history now holds only the encrypted key.
- **What the PIN does:** it stops someone who finds the link from simply opening it.
- **What it does not do:** someone with the link and enough computing time could try all 100 million PINs. A slow key step (scrypt) makes each try cost time and 128 MB of memory. One wrong PIN took about 0.3 seconds on this computer, so trying every PIN one at a time would take about a year. Trying several at once, or using more computers, would need less. A real card would use a chip or the phone's own lock.
- **Before the PIN:** the page already connects to Nym and contacts BNB's and Zama's servers, but sends nothing about the family.
- **A second try:** if the private connection fails before the record opens, the page loads itself again once, because only a page load can start a new connection. For a moment the encrypted card goes back into the address bar, where Chrome's history already holds it. The PIN and the key are never saved, so the family types the PIN again. The page never does this once a transfer may have been sent.
- **Repeated requests:** a lost read may be sent once more, always through Nym. BNB's server or Zama can then see the same question twice, which tells it nothing new about the family. A signed transfer leaves only once.
- **Plain keys:** a link that holds an unencrypted key is refused. The public demo family needs no PIN.

What others can see:

- **Hidden by Nym:** the family's internet address, from the BNB servers, Zama and the fee sponsor for cash. There is no option to continue without Nym. [Routing report](NYM_REPORT.md)
- **Still visible:** the website's host sees a visit, and Nym's directory and entry gateway see that this address uses Nym. The browser rules allow any secure WebSocket address, because Nym picks its entry point while running.
- **Get my cash is a public step.** Anyone can see the wallet, the cash agent, the time and the fact that the wallet collected. The amount stays encrypted.
- **The cash agent learns the amount.** The confidential token gives the receiver of a transfer access to it. This adds no `FHE.allow` in AEGIS. Tests prove that a stranger and the auditor are refused.
- **Same steps for everyone.** Every enrolled family gets the button, paid or not. It opens only after the programme closes, and all families use one agent address. This keeps collection from showing who was paid, by which agency, or in which area.
- **Encryption stays on the page.** Zama's encryption worker would go around the gate, so the page never uses it. Every visit loads Zama's two public files and checks its key as soon as the connection is ready, so nobody can tell from that who is about to pay.
- **The public demo family never sends.** Its key signs decryption requests only.

## Paying a shop

All shops share one contract, `Shops.sol`. The family encrypts one number that holds the amount and the shop. Nothing public names either of them.

| Who | What they learn from a payment |
| --- | --- |
| The family | Shop, amount and payment number |
| The paid shop | Amount, payment number and the paying wallet |
| The other shops | That this payment was not for them |
| Everyone | The paying wallet, the time, and that it paid one of eight shops |
| BNB's and Zama's servers | The same as everyone, from a Nym exit. The fee sponsor is not asked |
| The servers that a shop's till asks | Which shop looked at which 20 payments in a row. Never which of them were for it |

These are the only access rights that `Shops.sol` gives to people. The token adds the family's own amounts and balance, as in any transfer. A test compares both with the full list in the receipt.

| Reader | Value | Why |
| --- | --- | --- |
| The family | Its receipt, with the amount and the shop | It can check what it paid, and see when nobody was paid |
| Each shop | Its own part of every payment. Zero for the others | It can check a customer's payment number |
| Each shop | Its own money waiting for the next pay-out | It can check the pay-out |

- **The rest in the wallet says nothing.** The shop number travels in the last digits of the amount, and the contract sends it back as change. Every payment then leaves 16 millionths in the wallet, whichever shop it was. Without this, the cash agent could read the shop from the last digits of the money it receives later.
- **A till always asks about 20 payments together:** the latest 20, or an older group with fixed edges, such as 21 to 40. A question about payment 37 alone would tell BNB's and Zama's servers that it was probably for this shop.
- **The card pays the fee.** An agency puts a little test BNB on the card first, and everyone can see that. So every family must get the same amount at the same moment, paid or not. Otherwise the fee money would show who is expected to pay. [Fee money](SPENDING.md#costs-and-limits)
- **When Zama is behind,** the family page asks a second time without the newest values. Zama's servers then see the same wallet ask for part of the same list, which tells them nothing new. Nobody gets a new access right.
- **The payment number is public.** The family tells it to the shop. It leads to the paying wallet, like any transaction.

Known limits:

- A wallet that pays has probably received money.
- The shop can look up the wallet's other public steps.
- The till uses a normal connection. A shop that opens it right after each of its own payments could show by the timing which ones were for it.
- A family that later collects cash shows the agent how much is left. An agent that knows the family's size can then guess how much it spent in shops, but not where.
- A shop that returns money on the chain would show itself, so returns are in cash.
- The keys of two demo shops are public by choice, so anyone can read what those two shops receive.

## The gift check

`/gifts/check` opens one gift with the donor's 16-letter receipt code. It uses the same gate, tunnel, browser rules, repeated reads and single reload as the family page, and has no option to continue without Nym. `/gifts` shows only public facts, over a normal connection.

- **Why Nym:** without it, BNB's server and Zama's server would see the donor's internet address beside that exact gift.
- **What the receipt can do:** its key can read one amount. On this page the code refuses every other signature. It holds no money.
- **What the page keeps:** nothing. The code stays in the input, never in the page's HTML, the address bar, browser storage, a log or an error text. The input is emptied as soon as the donor presses the button. The key exists only while the gift opens. The result clears when the donor leaves.
- **After a reload** the donor types the code again, because the page does not save it.
- **The example receipt** is public by choice. Anyone can open that one test gift.

| Who | What they see during a check |
| --- | --- |
| BNB's server | The receipt's address and a request about it, from a Nym exit and not from the donor. Receipt addresses are already public on the chain |
| Zama | A decryption request signed by that receipt's key, also from a Nym exit. The amount travels encrypted for this page |
| The website's host | That this internet address opened `/gifts/check`. Not the code, the receipt or the amount |
| Nym's directory and entry gateway | That this internet address uses Nym |
| Someone who later uses the same tab | Nothing from the check. The browser's history still lists the page itself |

A donor who mistypes one letter usually gets another valid code, so the page then says "not counted yet". It also asks the donor to check for a mistake.

## Public decryption

These are the approved public results. Any other needs a written reason here and a test of who is refused.

| Public result | Contract | Who decides | Why one family stays hidden |
| --- | --- | --- | --- |
| Was a round fully funded? Yes or no | `Aegis.sol`, `AegisFair.sol` | Every round | It says nothing about a family |
| Were families paid at least the value of the gifts? Yes or no | `Gifts.sol` | The agency and the auditor must both agree | It covers a whole round and at least five gifts |
| The total of the gifts | `Gifts.sol` | The agency, after counting closes | At least five gifts. No single gift opens |
| What a programme cost one agency, and how many people it helped | `AegisFair.sol` | That agency, after settlement | Both are zero unless the refund rule below is met |
| How many people were on two lists | `Enrolment.sol` | The auditor, after the list is locked | Zero unless it is five or more |

In a payment round, only the funding answer may change what happens next, and only after `FHE.checkSignatures` has verified it for the current deposit. A yes starts the round. A no lets the agency try again. The deposit, the offer and all family records stay closed.

A cancelled round returns the deposit with the same confidential transfer, whether the deposit was real or zero. The event names only the agency.

## Joint programme

`Enrolment.sol` lets several desks enrol families, and `AegisFair.sol` splits the cost of shared families. They give these people access to something new.

| Role | What it can read | Why |
| --- | --- | --- |
| Desk | The ID, family size and agencies it typed itself. Nothing from another desk, and never a match | It has to check the person in front of it |
| Agency | Its own cost and the number of people it helped | It decides whether to show its donors |
| Auditor | The two group counts, and any amount held back from an agency | It explains a refund that was not released |
| Auditor | The number of people on two lists | It checks that enrolment worked |
| Auditor | For one card, which earlier card belongs to the same person. Only after the desk of that card asks | A family may have lost its first card. Without this it would get nothing |

Nobody can read a tag, a match or another desk's entry. Everyone can see which desk gave out a card, that a review was asked for, and the fixed order of the comparisons.

**The refund rule.** A refund and a report are released only if at least `minGroup` families cost the agency its whole offer and at least `minGroup` were shared. Otherwise both are an encrypted zero.

## Refund status

The first agency to pay normally has zero reduced families and zero unused funding, so no refund is released. A positive unused balance can also be held for privacy. So the website shows the same sentence in both cases:

> No refund released. Either everything was spent or the amount is held for privacy. The auditor can confirm.

The auditor can open the unspent amount and confirm it to the agency, which the agency needs for its own accounts. Held money goes to the agreed treasury after a public delay, in one pooled transfer.

## Threats and checks

Agencies, other families and everyone who watches the chain may be curious, and anyone may send wrong or repeated calls. AEGIS trusts the independent registrar to check people and assign agencies, and it trusts the token and Zama to work as they promise. **No outside audit has taken place.** All tests named here run with `npm test` in `contracts/` or `web/`. The live checks are in the [testnet results](TESTNET_RESULTS.md).

| Threat | What the tests check |
| --- | --- |
| Agency or other wallet opens a family's receipt, balance, total or coverage | Denial checks cover size, limit, totals, receipts, coverage, agency aggregates and unauthorised round information. Families can read their own data. Deployment and enrolment reject overlapping addresses for privileged roles and family wallets. |
| Observer infers coverage from calls, events or gas | Tests compare the calls and events of families with different coverage and payments. On BSC testnet, single payments cost the same gas for paid and unpaid families, up to 4 units apart. [Measured](TESTNET_RESULTS.md#fifty-families) |
| Forged funding proof, short funding or replay | A forged result is refused. A deposit that is one unit short moves no money, and the agency can try again. Old batches and a second funded round are refused. |
| Agency picks targets or pads coverage to isolate someone | The tests reject unauthorised or late enrolment. Funding applies one capped rate to the round. |
| Competing rounds exceed a family limit | Twenty seeded confirmation orders check three-agency transfers against a plain integer model. Out-of-order batches are rejected and an awaiting proof leaves confirmed rounds free to process. A programme with 50 families compares each payment with the [simulation's rule](DATA.md#same-rule-in-both-places). |
| Small or lopsided refund leaks a payment, or settlement repeats | Local checks cover both refund outcomes, zero-size exclusion, indistinguishable neutral settlement, repeated calls and the pooled treasury transfer. |
| Browser shares decrypted data across sessions | Browser tests check which contracts a signature covers, changing the account, reloading, storage, the address bar and the console. The site keeps access in memory and drops it after each action. [Session privacy](WEB_APP.md#session-privacy) |

## Known limits

- AEGIS is a prototype. No outside audit has taken place.
- Nym does not always connect. The private pages then offer a new try, and never a normal connection.
- Only payments made through AEGIS count.
- In `Aegis.sol` alone, two wallets for one family get two limits, and the registrar must catch duplicate identities off-chain. `Enrolment.sol` closes this for cards from different desks.
- The registrar knows who covers whom and must be independent. Without that, AEGIS moves the trust to one place instead of removing it. Someone with outside knowledge of a family and the agency criteria can still infer coverage.
- An aggregate refund can reveal one payment to an agency that already knows all the others. Thresholds reduce this risk. Small programmes will often have refunds held.
- An agency can combine its covered-person count with prior household-size or coverage knowledge. The count and a released refund also reveal aggregate spending. Demo wallets, fixture sizes and coverage are synthetic and reproducible for verification.
- Converting to public tokens reveals the amount.
- Wallet addresses, times and the order of rounds are public.
- If the token refuses a transfer to one wallet, or is paused, a round can stop. The test token has a pause switch.

**Before a real pilot,** AEGIS needs an outside audit, an independent registrar, legal and data protection advice, roles that several people control together, a way to replace a lost card, and tests with phones and slow networks.
