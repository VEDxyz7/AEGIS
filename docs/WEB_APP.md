# The website

Next.js, in [`web/`](../web/). It shows the live programmes on BSC testnet, and lets families, agencies, shops and donors open what belongs to them. Every page says that the money and the families are made up.

## Pages

| Address | For | Wallet |
| --- | --- | --- |
| `/` | Everyone: the idea, one worked example, what stays private and how | None |
| `/#activity` | Everyone: what the chain shows of each programme | None |
| `/#registrar` | The registrar: adds families and locks the list | The registrar's |
| `/#agency` | An agency: offers money, watches its round, opens its refund and its report | The agency's |
| `/#family` | A family with a wallet extension, and the demo family | The family's, or none for the demo |
| `/family` | A family with a card, over Nym | None. The card holds the key |
| `/shop` | A shop's till | The shop's, or none for two demo shops |
| `/gifts` | Everyone: the public result of the gifts in Zcash | None |
| `/gifts/check` | A donor with a receipt code, over Nym | None |

The four working screens share one choice of programme and a label with the network. They check the network, the contract and the wallet's role before any button works.

### Activity

A grid of every family and every round. Each processed family gets the same mark, whether it received money or an encrypted zero. The page never says "paid", because nobody can know. For a joint programme it adds the hidden list and the public agency reports. **Check with Zama** reads the opened numbers from the contracts again and compares them with the saved file.

### Registrar

A form for one family: wallet, size and one yes or no for each agency. The browser encrypts them before anything is sent. The contract counts at most 10 people. Locking the list needs a second click. A joint programme has no form here, because its desks register the cards.

### Agency

- Opens its own number of covered people, then sends an encrypted offer for one person. An offer above the limit is capped, and the page says so first.
- Shows funding, the progress of the round and the settlement.
- If no refund was released, it always shows the same sentence, so the page never gives the reason away: "No refund released. Either everything was spent or the amount is held for privacy. The auditor can confirm."
- In a joint programme the agency opens its report in private, and can then publish it after a second question.

### Family

Opens the family's size, limit, total and each payment. An amount that is not known yet is never shown as zero.

### View as a demo family

Anyone can open one made-up family's record without a wallet. It has one person and received UAH 10,800, then UAH 1,500. **Try to open another family's payment** sends a real request, which Zama refuses.

- The key of this family is public by choice, so treat its wallet as public and never send it money. The code lets it sign decryption requests only.
- The feature appears only if `NEXT_PUBLIC_DEMO_FAMILY_KEY` is set. A build for the internet stops if the key does not belong to a family in the saved file.

## The private family page

`/family` reaches outside services through Nym or not at all. [Privacy](PRIVACY.md#the-family-page) · [Routes and times](NYM_REPORT.md)

| Address | Opens |
| --- | --- |
| `/family` | An explanation and the link to the demo |
| `/family#card=` and the encrypted card | Asks for the 8-digit PIN, then shows the record, with "Get my cash" and "Pay a shop" after the programme closes |
| `/family?demo` | The demo family. Both buttons are dry runs and send nothing |

- **A card** is a link and a PIN. The link holds the family's key, encrypted with the PIN: a 16-byte salt, a 12-byte nonce and the AES-GCM text. The key comes from the PIN through scrypt (N 131072, r 8, p 1). The operator prints one with `npm run -s wallets -- card --family <n> --site <address>` in `contracts/`.
- **Get my cash** hands the whole hidden balance to the cash agent. A sponsor accepts the transaction for free, so the family needs no BNB.
- **Slow or lost answers.** A read is repeated once. A transaction is sent exactly once. If its answer is lost, the page only offers to look for the same transaction again.
- **When Zama is still computing,** the page shows the rest of the record and says that the newest amounts are not ready. Both money buttons wait until the balance is open.

Rules for changing this page: no analytics, no links to other websites, no remote fonts, no other `WebSocket`, and no encryption outside `encrypt.ts`. Link to and from it with a plain `<a href>`, because its browser rules belong to a full page load. After a change, run `node scripts/nym-report.mjs --probe` against a production build.

## Paying a shop

[The contract](SPENDING.md) · [Who learns what](PRIVACY.md#paying-a-shop)

1. The family chooses one of eight shops and types an amount on `/family`. The page compares it with the balance before anything is encrypted.
2. The page asks once more, then encrypts one number that holds the amount and the shop. Over Nym this often takes about half a minute.
3. The card signs one transfer and pays its small fee.
4. The page opens the family's receipt and shows the payment number, which the family tells the shop.

**The till** at `/shop` uses a normal connection and never sends a transaction. "Check this payment" answers for one number: the amount, or that the payment was not for this shop. "Show my payments" lists this shop's payments among the latest 20. The till always asks about 20 payments in a row, because a question about a single one would show that it was probably for this shop.

## Private gifts

[The contract and the Zcash part](GIFTS.md) · [Who sees what](PRIVACY.md#the-gift-check)

`/gifts` shows the public result and explains giving. It has no donation address and no pay button. `/gifts/check` connects to Nym, asks for the receipt code, and opens that one gift. It uses the same connection code as the family page, in `app/family/connection.tsx`. Do not write a second version.

## Session privacy

- Opened amounts, forms, signatures and keys live in memory only. They never go into browser storage, cookies, the address bar, a log or an error text.
- They are cleared when the account, the network, the programme or the page changes, and after five minutes.
- Access to private numbers is asked for named contracts only and for one day, the shortest time the SDK allows. It is dropped after each action.
- Errors are plain sentences from a fixed list, so no server text with private details reaches the screen.

## Run locally

Use Node 24 and an installed Chrome. In the main folder:

```sh
npm --prefix contracts ci
npm --prefix contracts run build
npm --prefix web ci
```

| What you want | Command in `web/` | Address |
| --- | --- | --- |
| The site with the live programmes on BSC testnet | `npm run build && npx next start` | `http://localhost:3000` |
| Everything on a private chain on your computer, with a demo family, shops and gifts | `npm run sync && node tests/start-local.mjs` | `http://127.0.0.1:3022` |
| Your own MetaMask on a private chain | `node scripts/metamask-local.mjs` | [MetaMask test](METAMASK_TEST.md) |
| All browser tests, and the pictures in `docs/screenshots/` | `npm test` | |

On the private chain, stand-ins answer for Zama, Nym and the fee sponsor. It holds made-up data only and disappears when you press Ctrl+C.

## How the site reads the chain

- Activity first shows the saved file in `web/public/events/`. When the file already includes the final transfer, the site reads a few public details once and stops.
- For an open programme it reads new events in steps of 5,000 blocks, then asks again every 10 seconds while the tab is visible.
- The saved file also holds the public, encrypted reference of every payment.
- Old blocks come from BNB Chain's second server, because some public servers delete them after a few hours.
- `web/public/encryption/` holds Zama's public key and its proof data, 33 KB and 4.6 MB. The files are not in Git. The first build downloads them from Zama and checks their content. If Zama changes a file, the build stops. Check the new file, then update `app/family/encryption-files.json`.

## Host on Vercel

1. Import the repository and set **Root Directory** to `web`. Leave the build settings as they are.
2. Under **Settings → General**, set **Node.js Version** to 24.x.
3. Add the settings you want from the table below. For the demo family, `npm run -s wallets -- demo-key` in `contracts/` prints its public key. Copy no other key.
4. Under **Environment Variables**, switch on **Enable access to System Environment Variables**. The site then knows its own address, which the picture of a shared link needs.
5. Deploy, then open Activity, the demo family, the refused request, `/shop` and the dry run on `/family?demo`.

Every `NEXT_PUBLIC_` value is visible to visitors. Never put an operator key or a recovery phrase in Vercel. After changing a setting or a saved file, deploy again. Each build checks itself for development wallets, test pages and operator settings, and stops if it finds any.

| Setting | Needed? | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_DEMO_FAMILY_KEY` | Optional | Turns on the demo family |
| `NEXT_PUBLIC_DEMO_SHOP_KEYS` | Optional | Two shop keys with a comma between them. Turns on two demo shops. Everyone can then read what these two receive |
| `NEXT_PUBLIC_CASH_AGENT` | For "Get my cash" | The cash agent's address |
| `NEXT_PUBLIC_EXAMPLE_COLLECTION` | Optional | The transaction of a real cash collection, shown after the dry run |
| `NEXT_PUBLIC_EXAMPLE_RECEIPT` | Optional | A receipt code that anyone may use. Never a real donor's code |
| `NEXT_PUBLIC_CHAIN_ID` | No | A production build uses 97, BSC testnet |
| `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_LOG_RPC_URL` | No | Other servers for reading the chain |
| `NEXT_PUBLIC_SPONSOR_RPC_URL` | No | Another fee sponsor |
| `NEXT_PUBLIC_EVENTS_BASE` | No | Another folder for the saved files. Default `/events` |
| `NEXT_PUBLIC_MAIN_ADDRESS`, `NEXT_PUBLIC_SMALL_ADDRESS`, `NEXT_PUBLIC_MAIN_BLOCK`, `NEXT_PUBLIC_SMALL_BLOCK` | No | Read from the saved files |

## How it is built

| File | What it does |
| --- | --- |
| `app/base.css`, `app/pages.css`, `app/home/home.css` | Colours, type, controls, then the pages, then the home page |
| `app/site.tsx` | The one logo, the header and the footer |
| `app/draw.tsx`, `app/parts.tsx` | The drawings, and the parts that several pages share |
| `app/home/` | The scroll story: one group of 2,248 blocks in Three.js, loaded only on the home page after the first text |
| `app/chain.ts`, `app/activity.ts`, `app/config.ts` | Reading the chain and the settings |
| `app/family/` | The private pages: the gate, the Nym connection, cards, cash and payments |
| `app/facts.ts`, `app/outline.ts` | Numbers that the server reads from the saved files |

- A picture never says more than the words beside it. An amount that is not known is never drawn or written as zero.
- `/family`, `/gifts`, `/gifts/check` and `/shop` never load the scroll story or Three.js. A test checks this.
- Nothing moves while a page loads. A value that is not here yet keeps its place. A test measures this on every page.
- Only the home page shows dollars. [The rate](DATA.md#dollars-on-the-home-page)
- `app/shopcode.ts` and `app/gifts/receipt.ts` are exact copies of files in `contracts/scripts/`, and a test fails if they differ.

### Encryption test page

`/encrypt-test` measures encryption over Nym. It exists only in a build with `NEXT_PUBLIC_ENCRYPT_TEST=1`. That build ends with an error on purpose, so nobody can host it by mistake, but the finished files work for a local test.

```sh
npm run sync
NEXT_PUBLIC_ENCRYPT_TEST=1 npm run build
npx next start
node scripts/nym-report.mjs --encrypt --runs 3
```

## Pictures

The website tests write these pictures of the local version. Private amounts are hidden, except those of the public demo family.

| Screen | Desktop | Phone |
| --- | --- | --- |
| Home | [1440 px](screenshots/home-desktop.png) | [390 px](screenshots/home-mobile.png) |
| Activity | [1440 px](screenshots/public-desktop.png) | [390 px](screenshots/public-mobile.png) |
| Registrar | [1440 px](screenshots/registrar-desktop.png) | [390 px](screenshots/registrar-mobile.png) |
| Agency | [1440 px](screenshots/agency-desktop.png) | [390 px](screenshots/agency-mobile.png) |
| Family | [1440 px](screenshots/family-desktop.png) | [390 px](screenshots/family-mobile.png) |
| Demo family | [1440 px](screenshots/demo-family-desktop.png) | [390 px](screenshots/demo-family-mobile.png) |
