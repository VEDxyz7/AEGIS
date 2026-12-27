<p align="center"><img src="docs/brand/aegis-logo.svg" width="132" alt="The AEGIS logo"></p>

<h1 align="center">AEGIS</h1>

<p align="center"><strong>One shared limit. No shared records.</strong></p>

AEGIS gives each family one encrypted limit that all aid agencies share. Every payment fills only what is still missing, and no agency learns what another one gave.

![The opening of the AEGIS website: thousands of loose blocks above the words "One shared limit. No shared records."](docs/screenshots/readme-opening.jpg)

<!-- Live site, video and X post. Add the links to the start of the next line, like this:
[Live site](https://...) · [Video](https://...) · [Post on X](https://...) ·
-->
[Contracts on BscScan](#contracts) · [The proof](#it-runs) · [Try it](#try-it) · [Documents](#documents-and-licence)

## The problem

Ukraine, 2022. Many aid organisations help at once, often the same families. From May to August, 18 of them check 1,124,073 households with Building Blocks, the World Food Programme's system. In four months it prevents about **$35 million** of double payments, planned for 78,623 households. ([WFP report, 31 August 2022](https://docs.wfp.org/api/documents/WFP-0000146541/download/))

So overlap is real, it is large, and it has been measured.

The usual way to find it is to compare records about families. In a war, such a list is dangerous to share. And a plain "already helped" can stop a family that received only a part.

> **Overlap is a proven, multi-million-dollar problem. Today's fix exposes families' records and can cut off people who are still owed money. AEGIS stops the overlap without doing either.**

## The answer

The limit for one person is UAH 12,300 for three months, about $273. That is UNHCR's 2026 rate in Ukraine. The first agency paid UAH 10,800. Now a second agency offers UAH 12,300.

| | Second payment | Result |
| --- | ---: | --- |
| No check | UAH&nbsp;12,300 | UAH&nbsp;10,800 too much |
| Shared records that refuse a second payment | UAH&nbsp;0 | UAH&nbsp;1,500 never arrives |
| **AEGIS** | **UAH&nbsp;1,500** | **Exactly the limit** |

**Payment = the smaller of the offer and what is left under the limit.**

The contract calculates this on encrypted numbers. It never sees the offer, the limit or the result. A family that an agency does not cover goes through the same steps with an encrypted zero, so nobody outside can see who was helped.

![One payment, two views. The agency sees only "Processed, amount hidden". The family sees UAH 1,500, its second payment](docs/screenshots/readme-two-views.jpg)

## It runs

All of this ran on BNB Chain's public test network, where anyone can look it up. **The chain, the encryption and the transactions are real. The families, the agencies and the money are test data.**

![The activity page for 200 families on BSC testnet: three rounds with 230 identical marks each, 690 of 690 steps recorded](docs/screenshots/readme-activity.jpg)

| 200 families, 3 agencies, 3 registration desks | |
| --- | ---: |
| Encrypted family cards | 230 |
| Encrypted comparisons between the desks' lists | 17,607 |
| Repeated cards found, and nobody was told whose they are | 30 |
| Encrypted payment steps, every card in every round | 690 |
| Automatic checks passed | 16&nbsp;of&nbsp;16 |

- **A public report without a single family in it:** UAH 2,271,250 spent, 346 people helped. [Transaction](https://testnet.bscscan.com/tx/0x735afb2bdea032b76548a5af1828c07ca75e0fece0afdff52da8636adc6be0ff)
- **A full programme with 50 families,** from the first registration to the final settlement. Every family opened its own record, and it matched the plan. [Contract](https://testnet.bscscan.com/address/0x4AB80C6bcF98233Efd5D0926840cA314573C8b03)
- **A purchase over the real Nym network,** with shop and price hidden. 7 of 7 checks passed. [Transaction](https://testnet.bscscan.com/tx/0xb1bac61814b8e7afa543c17f72fe1f423543bc38a6204c71701b44b740d36744)
- **Cash for a family that holds no BNB.** 4 of 4 checks passed. [Transaction](https://testnet.bscscan.com/tx/0xfd688185822e9182b2534cb9ff19a6c225f0f06f4eea0f91691b4f0ce2ea5db2)
- **Six shielded Zcash gifts.** The chain confirmed that families were paid at least their full value. 11 of 11 checks passed. [Transaction](https://testnet.bscscan.com/tx/0x1167e23620f878a430052a32f61676ec9f130b55398582537318f028543765a2)
- **309 automatic tests pass:** 175 for the contracts, 7 for the simulation, 127 for the website.

[Every run, transaction and check](docs/TESTNET_RESULTS.md)

## How it works

```mermaid
flowchart TB
  R["Registrar<br>checks families"]
  A["Aid agencies<br>offer money"]
  D["Donor"]
  C["AEGIS<br>on BNB Chain<br>fills the gap"]
  F["Family"]
  S["Shop or cash"]
  D -->|"Zcash hides<br>who gave"| A
  R -->|"Zama hides size<br>and agencies"| C
  A -->|"Zama hides<br>the offer"| C
  C -->|"Zama hides<br>the amount"| F
  F -.->|"Nym hides<br>who asks"| C
  F -->|"Zama hides<br>price and shop"| S
  classDef core fill:#0248e8,stroke:#042c80,color:#ffffff
  classDef side fill:#fef5e7,stroke:#141522,color:#141522
  class C core
  class R,A,D,F,S side
```

1. A registrar, independent of the agencies, checks each family. It enters the family's size and its agencies in encrypted form.
2. Each agency offers one amount for one person. The contract collects exactly what is needed, or nothing.
3. Every family goes through every round and receives the open part of its limit, or an encrypted zero.
4. At the end the agencies get unspent money back, if that cannot give a family away.

**Who can see what**

| | Can see | Cannot see |
| --- | --- | --- |
| Family | Its own size, limit and every payment | Any other family |
| Agency | Its own offer, refund and number of covered people | Any family's payment, total or size, or which families it covers |
| Registrar | What it entered: sizes and which agency covers whom | Payments |
| Auditor | Totals of each agency | Any family's payment |
| Shop | Payments made to it, and the wallet that paid | Payments to other shops |
| Donor | Its own gift, with a receipt code | Any other gift |
| Everyone | Wallet addresses, times, and that every family was processed | Amounts, and who was helped |

[Every access right, with its reason](docs/PRIVACY.md)

## Why these technologies

### Zama

Without Zama there is no AEGIS. Several agencies must calculate with one limit that none of them may see. A normal contract would show every number to the whole world.

With Zama's FHEVM the numbers stay encrypted while the contract calculates. This is the heart of a payment, copied from [`Aegis.sol`](contracts/contracts/Aegis.sol):

```solidity
euint64 room = FHE.sub(limit, received[h]);
euint64 pay = FHE.min(offer, room);
FHE.allowTransient(pay, address(token));
sent = token.confidentialTransfer(households[h], pay); // record what actually moved
```

`FHE.min` picks the smaller number without anyone learning which one it was. The confidential ERC-7984 token then moves the hidden amount, and the contract adds what really moved to the family's hidden total.

- **No visible "if".** `FHE.min` and `FHE.select` replace every decision about a family, so calls and events do not show who was paid. Neither does the gas, the work that a transaction costs: 814,589 or 814,593 for one payment, paid or not.
- **Permission for each number.** `FHE.allow` lets a family decrypt its own total. No agency gets that right.
- **Few public answers.** `FHE.makePubliclyDecryptable` is used for five kinds of results, such as "was this round funded?". Each has a [written reason](docs/PRIVACY.md#public-decryption), and the contract checks Zama's signature with `FHE.checkSignatures` before it acts on one.

### Nym

Encryption hides the amount. It does not hide **who is asking**. A server could see a family's internet address next to its wallet.

So the family's page and the donor's check reach outside services only through Nym's mixnet. It mixes requests from many people, so those servers do not see the family's own internet address. If Nym cannot be reached, the page stops. [It has no way to use the normal connection](web/app/family/gate.ts). Even paying a shop works this way.

The price is time. Connecting mostly takes 10 to 35 seconds, and not every visit connects: the demo family's record opened in 8 of 10 measured visits. The [routing report](docs/NYM_REPORT.md) has every route, the attempts to get around Nym, and all times, failures included.

### Zcash

Giving to people in a war can put the donor in danger. With shielded Zcash nobody sees who gave. But how can anyone then know that the gifts reached families?

AEGIS answers with an encrypted count and one public yes or no on BNB Chain. Each donor can check that their own gift was counted. Everyone can check that families were paid at least the full value. In the live round the answer was yes for six gifts. Donors pay with Noir Wallet from [our test page](zcash-test/), and [`Gifts.sol`](contracts/contracts/Gifts.sol) does the counting. [How it works](docs/GIFTS.md)

### BNB Chain

Every family goes through every round, also when the hidden amount is zero. That protects families, and it costs many transactions. Low fees make it possible. The programme with 50 families took 195 transactions and 190,849,439 gas, for **0.0191 test BNB** in total. The one with 200 families took 765 transactions and 0.2952 test BNB.

## Contracts

All on BSC testnet, chain 97.

| Contract | Address | What it does |
| --- | --- | --- |
| Joint programme, 200 families<br>[`AegisFair.sol`](contracts/contracts/AegisFair.sol) | [`0xa06f…6De7`](https://testnet.bscscan.com/address/0xa06f1a58833d59c7dA1e1Ac56805297e94726De7) | Pays 230 cards in three rounds, then splits the cost fairly |
| Its hidden list<br>[`Enrolment.sol`](contracts/contracts/Enrolment.sol) | [`0x56d3…F8e1`](https://testnet.bscscan.com/address/0x56d37d5b77fF8Ec8db8Ce2606cA62D6C161CF8e1) | Takes cards from three desks and finds people who are on two lists |
| Programme with 50 families<br>[`Aegis.sol`](contracts/contracts/Aegis.sol) | [`0x4AB8…8b03`](https://testnet.bscscan.com/address/0x4AB80C6bcF98233Efd5D0926840cA314573C8b03) | One hidden limit per family, three agencies |
| Shops<br>[`Shops.sol`](contracts/contracts/Shops.sol) | [`0x2f39…5573`](https://testnet.bscscan.com/address/0x2f3997BA7De155692a1F843cC4d3a501d0F95573) | Eight shops behind one address |
| Gifts<br>[`Gifts.sol`](contracts/contracts/Gifts.sol) | [`0xA707…A746`](https://testnet.bscscan.com/address/0xA70747788e36097a7d439921A5E6Ecab9cB3A746) | Counts six Zcash gifts and gives the public answer |
| Programme paid from the gifts<br>[`Aegis.sol`](contracts/contracts/Aegis.sol) | [`0x3332…0201`](https://testnet.bscscan.com/address/0x333216782ac014f8C90Bc655f9294C2C9eA80201) | Four families, paid from the gifts |
| Joint programme, 14 families<br>[`AegisFair.sol`](contracts/contracts/AegisFair.sol) | [`0xAE8b…e4A3`](https://testnet.bscscan.com/address/0xAE8b33DB6F328A986350367929efE75301b2e4A3) | A small joint programme |
| Its hidden list<br>[`Enrolment.sol`](contracts/contracts/Enrolment.sol) | [`0x1D07…07B1`](https://testnet.bscscan.com/address/0x1D071dd6E3D952C85Ef048B94e0Eb5aaB47707B1) | 20 cards from three desks |
| Programme with 4 families<br>[`Aegis.sol`](contracts/contracts/Aegis.sol) | [`0x0FF7…2062`](https://testnet.bscscan.com/address/0x0FF73a07cE50d254C39d69a141E0dc9c3B122062) | Shows a refund that is held back for privacy |

The money is Zama's confidential test token, [`cUSDCMock`](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78). One test token stands for one hryvnia (UAH).

## Try it

### Without a wallet, in one minute

On the website, these pages open for everyone:

1. **Activity:** choose a joint programme. Every mark looks the same, whether a family was paid or not. **Check with Zama** compares the public numbers with the chain.
2. **Family:** open the demo family's record. Then try to open another family's payment and see Zama refuse.
3. **Private gifts:** six gifts counted, and the public answer.
4. **`/shop`:** the till of a demo shop.

### On your own computer

You need Node 24, Chrome and an internet connection.

```sh
npm --prefix contracts ci
npm --prefix contracts run build
npm --prefix web ci
cd web
npm run sync
node tests/start-local.mjs
```

Installing took us about two minutes, and starting about half a minute. Then open **http://127.0.0.1:3022**. You see the whole site on a private chain, with a demo family, two demo shops and a gift to check. Stand-ins answer for Zama and Nym, so everything is quick and nothing is sent to a public network.

To see the live programmes on BSC testnet instead, stop it with Ctrl+C, then run this in `web/` and open **http://localhost:3000**:

```sh
npm run build
npx next start
```

The demo family and the demo shops do not appear there, because their public demo keys are not in this repository.

### Check the live chain yourself

No key, no wallet. These commands only read. Start in the main folder:

```sh
cd contracts
npm run aegis -- check-network
npm run gifts -- check --network testnet
npm run shops -- check --network testnet
npm run aegis -- export-events --record deployments/testnet-joint.json --out joint-now.json
diff joint-now.json ../web/public/events/joint.json
```

You should see 6 gifts with the answer `yes`, and 1 payment to a shop. The last two commands read the whole programme of 200 families from the chain again, in about two minutes, and compare it with the file that the website shows. Only the line `throughBlock` differs, because the chain has grown.

### Run the tests

```sh
npm --prefix contracts test
npm --prefix simulation test
npm --prefix web test
```

On our laptop the contracts take about 7 minutes, the simulation a few seconds and the website about 11 minutes. You should see 175, 7 and 127 tests pass.

## The repository

| Folder | What is inside |
| --- | --- |
| [`contracts/`](contracts/) | The five contracts, their tests, the operator's commands and the records of all live runs |
| [`web/`](web/) | The website and its browser tests |
| [`simulation/`](simulation/) | An offline comparison of three rules with made-up families |
| [`zcash-test/`](zcash-test/) | The donor's page and the watcher for shielded gifts |
| [`docs/`](docs/) | Everything in detail |

**About the simulation.** In a simulation matched to WFP's published totals, AEGIS stopped the same overlap without showing any agency another's records. The size of the overlap is WFP's own figure, and the zeros for AEGIS follow from its payment rule. [Results](docs/RESULTS.md)

## Known limits

- **A prototype.** No outside audit has taken place.
- **The registrar knows who covers whom.** It must be independent of the agencies.
- **Wallet addresses and times stay public.** Only amounts, sizes and coverage are hidden.
- **Only payments through AEGIS count.** Money paid outside is not seen.
- **Refunds follow a fixed rule. No person decides.** An agency gets unspent money back only if at least five families were paid in full and at least five in part, or ten in the largest run. Otherwise the refund could reveal one family's payment, so the money is held and later goes to a treasury that all agencies agreed on. For the agency's accounts, the auditor can open the unspent amount and confirm it.
- **Nym does not always connect.** The page then offers a new try, and never a normal connection.

**Before a real pilot,** AEGIS needs an outside audit, an independent registrar, legal and data protection advice, roles that several people control together, a way to replace a lost card, and tests with phones and slow networks.

## Documents and licence

[Architecture](docs/ARCHITECTURE.md) · [Privacy](docs/PRIVACY.md) · [Testnet results](docs/TESTNET_RESULTS.md) · [Nym report](docs/NYM_REPORT.md) · [Zcash gifts](docs/GIFTS.md) · [Joint programme](docs/JOINT_PROGRAMME.md) · [Paying a shop](docs/SPENDING.md) · [Data and sources](docs/DATA.md) · [Simulation results](docs/RESULTS.md) · [Website](docs/WEB_APP.md) · [Operator checklist](docs/TESTNET_RUNBOOK.md) · [MetaMask test](docs/METAMASK_TEST.md)

[MIT licence](LICENSE). The two fonts have their own licences, beside the font files.
