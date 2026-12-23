# Web app specification

The site opens on **Home**, which explains the problem, one worked example, the simulation’s lead case and who can see what. **Activity**, **Registrar**, **Agency** and **Family** share a programme selector and network label. Home and Activity need no wallet. The other screens use the connected wallet for authorisation. Check the selected programme, chain ID and contract address before enabling actions. Label demo pages **Synthetic households**, **Test money · 1 test token = 1 UAH**, and **Demo timing · shortened recovery and sweep delays**, with the configured minutes beside the relevant timestamps. Show local rehearsals as local and use **BSC testnet** only for chain 97.

## Registrar

**Purpose.** Enrol wallets from the registrar’s off-chain eligibility review, then lock the roster.

| Field | Behaviour |
| --- | --- |
| Wallet and programme | Connected registrar address, network, programme name and enrolled-wallet count. |
| Family wallet | Required valid EVM address. Reject previously enrolled or reserved programme wallets with a generic validation error. |
| Household size | Required whole number from 0 to 255. Show the effective cap of 10 before submitting. Explain that size zero receives no payment. |
| Coverage | One required yes/no control per agency, with its fictional name. Controls start unselected. |
| Roster status | Enrolment open or locked, with confirmed submissions and their transaction status. |

**Actions and calls.** Read `registrar()`, `locked()`, `enrolled(wallet)`, `householdCount()` and `MAX_SIZE()`. Encrypt the `euint8` size and agency booleans client-side as one proof. Call `enrol(wallet, sizeHandle, coverageHandles, proof)`. Confirm the receipt and reset the form. Lock via a separate confirmation dialog and `lock()`.

**States and copy.** Use “Connect the registrar wallet,” “Encrypting this enrolment,” “Approve enrolment in your wallet,” and “Family enrolled.” On a duplicate, show “This wallet is already enrolled.” On lock, show “The roster is locked. No more wallets can be added.” Keep an unsuccessful form in memory for retry and reread roster state on a timeout. The lock button is enabled only for the registrar with at least one enrolled wallet.

**Keep private.** No names, identity documents or decrypted family payments. Size and coverage are visible only as the registrar’s live enrolment inputs. Do not recreate an eligibility list from chain or include those inputs in a receipt link, roster export or other screen.

## Agency

**Purpose.** Review one agency’s coverage aggregate, fund a round and see its own settlement.

| Field | Behaviour |
| --- | --- |
| Agency and programme | Connected agency name and address, network, roster-locked status, close time and per-person limit. |
| Covered people | One private aggregate for the connected agency after lock. Use “Reveal covered people.” |
| Offer per person | User-entered decimal amount, up to six fractional digits. Show the capped rate and total required deposit locally after the aggregate is revealed. |
| Funding and progress | Operator approval, proof status, queue position when confirmed, processed wallets out of roster size, and recovery eligibility time if awaiting proof. |
| Settlement | Public round status and a private “Reveal my refund” action. Cancelled rounds can instead show “Reveal returned deposit.” |

**Actions and calls.** Read `agencyId(wallet)`, `locked()`, `closesAt()`, `cap()`, `cancelDelay()`, `roundOf(agency)`, `processingRound()`, and `householdCount()`. Read token operator approval and use `setOperator` if needed. Decrypt only the agency’s `covered` handle using its wallet. Encrypt the submitted offer with the agency wallet and use `fund(offerHandle, proof)`. The operator can relay the signed public result to `confirmFunding(agency, funded, proof)`. Offer `cancelUnconfirmed(agency)` only while awaiting proof once its public grace period has elapsed. Read the agency’s own settlement or cancellation transfer receipt from the token and decrypt its amount in-session.

**States and copy.** Use “Waiting for the registrar to lock the roster,” “Encrypting your offer,” “Waiting for the funding proof,” “Earlier confirmed rounds are still processing,” and “This round was cancelled. You can check your returned deposit privately.” An above-limit submission requires acknowledging “Your offer is above the programme limit. Your per-person offer will be capped at [limit]. Your deposit will use the capped rate.” On rejected funding show “The deposit was not collected in full. Check your balance and operator approval before retrying.” On settlement with an authorised zero receipt show this normal status exactly:

> No refund released. Either everything was spent or the amount is held for privacy. The auditor can confirm.

On an unclear receipt or slow decryption, show “Refund amount is still loading. Try again.” A loading or failed read must never display a zero. Treat wallet rejection as a cancelled UI action and use a fresh state read after a timeout.

**Keep private.** No family list, sizes, payments, totals, eligibility flags, covered-family count, another agency’s offer or totals, auditor counters, or reason a zero settlement occurred. Public status and cancellation display no returned amount. Session calculations stay on this screen with the agency wallet.

## Family

**Purpose.** Let the connected household verify its own limit and check its own receipts.

| Field | Behaviour |
| --- | --- |
| Wallet and programme | Connected wallet, programme name, network and enrolment status. |
| Household size and limit | Authorised clamped size and the resulting family limit. |
| Received and remaining | Authorised cumulative total, then limit minus total. Display an actual authorised zero distinctly from unavailable data. |
| Private receipts | The connected family’s amount per processed round, round label and public receipt time. |

**Actions and calls.** Match the active wallet to `enrolled(wallet)` and its roster index using `Enrolled` or `households(index)`. Read `householdSizeOf(index)`, `limitOf(index)` and `receivedOf(index)`. Obtain one scoped wallet authorisation for session decryption. Query token `ConfidentialTransfer` from the programme to the connected wallet and associate it with that wallet’s `Processed` event in the same transaction. Decrypt only the matching receipt handles. Refresh via a user action or newly confirmed public events.

**States and copy.** Use “Connect the wallet you enrolled with,” “Approve access to see your balance,” “Loading your private receipts,” and “This wallet is not enrolled in the selected programme.” A rejection or SDK timeout shows “Your amounts are hidden. Try again when you’re ready.” If no round processed this wallet yet, show “No payments have been processed yet.” Clear the previous screen instantly on account or programme change.

**Keep private.** Do not expose any other family’s records, coverage flags, agency aggregate spending or a breakdown that identifies another family's confidential amount. The family’s decrypted values remain in its own wallet session.

## Public

**Purpose.** Show programme progress and demonstrate that all enrolled wallets have the same visible activity pattern.

| Field | Behaviour |
| --- | --- |
| Programme | Network, contract link, enrolled count, lock state, public closing time and shortened demo timing. |
| Round activity | Agency name, public status, confirmation order, active round and processed wallets out of total. |
| Wallet activity grid | Rows are public household indices and columns are rounds in confirmation order. Every `Processed` event gets the same marker and tooltip. Labels are “Processed” and “Pending” only. Rounds that never start carry a single column-level status. |
| Settlement | Public `Settled`, `RoundCancelled` and `Swept` activity with timestamp and transaction link. |

**Actions and calls.** Select main or four-family programme. Read `locked()`, `householdCount()`, `roundOf(agency)` public status and cursor, `processingRound()`, `nextRoundIndex()`, `closesAt()`, `cancelDelay()`, `sweepDelay()` and `swept()`. Read public `RoundStarted`, `Processed`, `Settled`, `RoundCancelled` and `Swept` events. This screen makes no decryption requests and requires no approval.

**States and copy.** Use “Every enrolled wallet is processed in each funded round. The public record shows a step for each wallet, with payment amounts kept private.” Use a neutral load indicator, preserve the last confirmed grid on a read error with “Updates paused. Retry,” and show “No confirmed rounds yet” when the queue is empty.

**Keep private.** Give every processed wallet identical visual treatment. Do not use colour, icons, titles, sorting, filters or hover text to distinguish zero, partial and full payments. Show no sizes, flags, decrypted values, balances, secret refund reasons, or attempt to infer them from timing. Do not label a marker “Paid.”

## Joint programmes

The programme list adds a joint programme only when its file is in `public/events/`: `joint-small.json` for 14 people, `joint.json` for 200. One row is a card, because one person can hold two.

| Screen | Difference |
| --- | --- |
| Activity | Adds "One hidden list" and "Agency reports". Saved numbers are called checked only after "Check with Zama" reads the opened handles from the contracts and gets the same values. |
| Registrar | No form. Three desks registered the cards. |
| Agency | After settlement, the agency opens its own two numbers in private. It can then publish them with `openReport()`, after a second question. |
| Family | A card with the hidden size zero gets its own explanation and no amounts. |

## Session privacy

Keep decrypted fields, enrolment forms and permit material in memory for the current authorised session. Clear them on account, network or programme switch, disconnect, expiry and reload. Use session-scoped in-memory SDK storage and disable decrypted result persistence and telemetry. Do not put decrypted values, user signatures or permits in local storage, session storage, IndexedDB, cookies, URLs, browser history, logs, analytics, crash payloads, service-worker caches or shared exports. Use allow-listed plain-language errors to avoid exposing RPC payloads. Public requests may cache public status and event IDs only.

## Three-minute demo

| Time | Walkthrough |
| --- | --- |
| 0:00–0:25 | State the duplicate-payment problem and identify the synthetic data, test tokens and network. |
| 0:25–0:55 | Registrar enters a synthetic family and locks the 50-family roster. |
| 0:55–1:25 | Agency shows only its covered-people aggregate, submits an encrypted offer and watches the signed funding result and confirmation queue. |
| 1:25–2:05 | Compare public activity across two rounds, then switch to the one-person family wallet. Show its UAH 10,800 first receipt, UAH 1,500 top-up and UAH 12,300 total in the authorised session. Mark amounts as **1 test token = 1 UAH**. |
| 2:05–2:40 | Show a completed agency settlement and the neutral message for the first agency. Switch to the four-family programme and show the public treasury sweep marker with the shortened demo timer label. |
| 2:40–3:00 | Show the three policies and 256-seed sensitivity. Explain that the WFP overlap total was an input and that the payment-rule checks ran locally. |

Use confirmed snapshots or edit across waiting periods, with the true network and status shown throughout. Run the walkthrough against the staged programme deployments and show the active network throughout.

## Run locally

Use Node 24. Install and build the contract package first, then install the web dependencies. Playwright uses installed Chrome and starts a loopback Hardhat node and Next.js. The browser uses development wallets with real local contract calls and Zama’s cleartext test client. The mock processes plaintext internally. Use synthetic inputs.

```sh
npm --prefix contracts ci
npm --prefix contracts run build
npm --prefix web ci
npm --prefix web test
npm --prefix web run build
```

For manual use, start the [local operator rehearsal](TESTNET_RUNBOOK.md#rehearse-on-the-local-cleartext-host), then set the values from its two public deployment records in `web/.env.local`. Use the fields in [the configuration template](../web/.env.example). Set the chain to 31337, the RPC to the loopback node and each programme’s address and saved deployment block. Run `npm --prefix web run dev` and connect the correct local development wallet. Start with a freshly deployed unlocked programme to exercise enrolment and funding.

## How the site reads the chain

- Activity shows the saved file from `web/public/events/` before any network call.
- When that file includes the final sweep, the site never scans logs for that programme. It reads its public details once and does not refresh.
- Otherwise one request per 5,000 blocks covers every event type. The site remembers the last block, then refreshes every 10 seconds with one log request. It pauses while the tab is hidden.
- The saved file also holds the public, encrypted reference of every payment. Only payments made after the export, and agency refunds, are read from the receipts of known transactions.
- The main server is BNB Chain's `bsc-testnet.bnbchain.org`. When it has no answer for an old block, the site asks BNB Chain's second server, `bsc-prebsc-dataseed.bnbchain.org`, which accepts up to 5,000 blocks per log request. Do not go back to PublicNode: from India it had already deleted blocks that were a few hours old.

| 400,000 blocks after the saved file | Before (calculated) | After (measured in Chrome) |
| --- | ---: | ---: |
| Log requests, finished programme | 200 every 2.5 seconds | 0 |
| Log requests, open programme | 200 every 2.5 seconds | 81 once, then 1 every 10 seconds |

A finished programme needed 15 requests in total. Development mode can repeat a few of these.

## View as a demo family

This optional feature lets anyone open one synthetic family’s record without a wallet. It uses the family with one person, whose payments are 10,800 and then 1,500 in the main programme. It is family 43, because the wallets of families 1 to 4 also hold money from the small programme. The key is public by design, so treat that wallet as public and never send it money.

- The key can only sign decryption requests. The code refuses transactions, messages and any other signature.
- A hosted build stops if the key does not belong to a family in `web/public/events/main.json`, so an operator key cannot be published by mistake.
- “Try to open another family’s payment” sends a real request. Only an access refusal counts as refused. A slow or failed connection is reported as unfinished.

With no key set, the feature does not appear.

## The private family page

`/family` is a separate page. It reaches outside services through Nym or not at all. [Privacy](PRIVACY.md#the-family-page) · [Routing report](NYM_REPORT.md)

| Address | Opens |
| --- | --- |
| `/family` | An explanation and the demo link |
| `/family#card=` plus the encrypted card | Asks for the 8-digit PIN, then shows that family's record, and "Get my cash" once the programme closes |
| `/family?demo` | The demo family. "Get my cash" is a dry run and sends nothing. |

- **Cards.** In `contracts/`, `npm run -s wallets -- card --family 10 --site http://localhost:3000` prints a link and a PIN, shown as two groups of four. Each run makes a new PIN, and older cards for that family still open.
- **Card format.** The hex after `#card=` is a 16-byte salt, a 12-byte nonce and the AES-GCM ciphertext. The AES-256 key comes from the PIN through scrypt (N 131072, r 8, p 1).
- **Browser rules.** `web/next.config.ts` sets a strict content security policy for this route. Link to and from it with a plain `<a href>`, because the rules and the gate belong to a full page load.
- **Never add** encryption, analytics, outside links, remote fonts or another `WebSocket` to this page.
- **Speed.** Nym adds 4 to 7 MB to the first visit, depending on how the host compresses it. Connecting took about 11 seconds in Chrome, and each request takes seconds. So the page asks for everything at once: `combine.ts` sends questions asked together as one request, `ahead.ts` asks Zama's own checks early, and the record and the wallet open in one decryption. Opening a record and doing the dry run took 11 requests in the measured visits. Opening alone took 36 before. Expect some visits to fail: [measurements](NYM_REPORT.md#all-18-demo-visits).
- **Address bar.** In a production build, Next.js writes the link back after the page has cleared it, so the page clears it twice. The browser tests run in development mode, which does not do this. After any change here, run `node scripts/nym-report.mjs --probe` against a production build and look for `addressCleared: true`.
- **Lost reads.** `repeat.ts` sends one more copy of a listed read: at once if it fails, or after 20 seconds of silence. It gives up after 90 seconds. Anything not on its list, above all `eth_sendRawTransaction`, is sent exactly once. Never add a method that changes something.
- **Failed connections.** Nym starts only once per page load, so `card.ts` loads the page again by itself, one time, and the page says "Trying another private route". After that the family gets a "Try again" button. Once a transfer may have been sent, the page never reloads itself.
- **Diagnostics.** `note.ts` raises an event inside the page that only `scripts/nym-report.mjs` listens to. It carries a service name, a time and the Nym library's error text.
- **Comparison.** The Family tab keeps the older demo, labelled "Normal connection".
- **Local tests** use a stand-in for Nym and for the fee sponsor. They do not test either service.

## Private gifts

[What the gifts contract proves](GIFTS.md) · [Privacy of the check](PRIVACY.md#the-gift-check)

| Address | Shows |
| --- | --- |
| `/gifts` | The claim, the public result of the round and how giving works. No donation address and no pay button |
| `/gifts/check` | Connects to Nym, asks for the receipt code, then shows that one amount and the public answer |

- **Addresses.** `scripts/sync-gifts.mjs` copies the chain, the programme, the gifts contract and the first block from `contracts/deployments/testnet-gifts.json` to `web/public/events/gifts.json`. It runs before every dev, test and build command. With no file, both pages say "No gift round is live yet."
- **Receipt code.** `app/gifts/receipt.ts` is an exact copy of `contracts/scripts/receipt.ts`. A test fails if they differ.
- **Shared connection.** `app/family/connection.tsx` installs the gate and holds the connection, the single reload and the "What this page contacted" table for every private page. Do not write a second version.
- **Never add** an outside font, script, image, link or analytics to `/gifts/check`.

### Encryption test page

`/encrypt-test` exists only in a build made with `NEXT_PUBLIC_ENCRYPT_TEST=1`. `npm run build` then ends with an error on purpose, so that build cannot be hosted by mistake. The finished files still work for a local test.

```sh
cd web
node scripts/save-encryption-files.mjs
NEXT_PUBLIC_ENCRYPT_TEST=1 npm run build   # ends with "The build contains the encryption test page"
npx next start
node scripts/nym-report.mjs --encrypt --runs 3
```

The first command saves two public files, 33 KB and 4.6 MB, in `web/public/encryption/`. It fails if Zama's list names other files, or if their content changed.

## Host on Vercel

Do this after both live programmes are checked and their files are exported and pushed to GitHub.

1. Sign in at [vercel.com](https://vercel.com) with GitHub. Choose **Add New**, then **Project**, and import the AEGIS repository.
2. Set **Root Directory** to `web`. Vercel then detects Next.js. Leave the build, output and install settings as they are.
3. Under **Settings → General**, set **Node.js Version** to 24.x.
4. To offer the demo family, run `npm run -s wallets -- demo-key` in `contracts/` on your computer. It prints a public test key. Add it in Vercel as the environment variable `NEXT_PUBLIC_DEMO_FAMILY_KEY`. Copy no other key.
5. Choose **Deploy**. When it finishes, open the site and check Activity, the demo family and the refused request.

| Setting | Needed? | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_DEMO_FAMILY_KEY` | Optional | Turns on the demo family. |
| `NEXT_PUBLIC_CHAIN_ID` | No | Hosted builds use 97, BSC testnet. |
| `NEXT_PUBLIC_RPC_URL` | No | Address for reading state. Defaults to `https://bsc-testnet.bnbchain.org`. |
| `NEXT_PUBLIC_LOG_RPC_URL` | No | Address for reading events. Defaults to `https://bsc-prebsc-dataseed.bnbchain.org`. |
| `NEXT_PUBLIC_CASH_AGENT` | For "Get my cash" | The cash agent's address. Without it the page says collection is not set up. |
| `NEXT_PUBLIC_SPONSOR_RPC_URL` | No | The fee sponsor. Defaults to `https://bsc-megafuel-testnet.nodereal.io`. |
| `NEXT_PUBLIC_EXAMPLE_COLLECTION` | Optional | Hash of a real collection, shown after the demo's dry run. |
| `NEXT_PUBLIC_EXAMPLE_RECEIPT` | Optional | A receipt code that anyone may use. Shows "Try an example receipt". The build stops if it is not a valid code. Never use a real donor's code. |
| `NEXT_PUBLIC_MAIN_ADDRESS`, `NEXT_PUBLIC_SMALL_ADDRESS` | No | Contract addresses. Read from the saved event files. |
| `NEXT_PUBLIC_MAIN_BLOCK`, `NEXT_PUBLIC_SMALL_BLOCK` | No | Deployment blocks. Read from the saved event files. |
| `NEXT_PUBLIC_EVENTS_BASE` | No | Folder of the saved event files. Defaults to `/events`. |

Every `NEXT_PUBLIC_` value is visible to visitors. Never put an operator key or phrase in Vercel. After changing a setting or an event file, deploy again.

`web/` builds without the rest of the project. The simulation figures are copied into `web/app/simulation.json`, and refreshed from `simulation/results.json` when that file is present. Each hosted build then checks itself for development wallets, test pages, local-only code and operator settings, and fails if it finds any.

The site sends the two headers that let Chrome encrypt on several threads. Independent testing measured 9 to 12 seconds with them and 14 to 18 without, on a two-core computer.

Private actions request access to named contracts only, for one day, which is the shortest the SDK allows. The access is discarded after each action. Revealed values clear after five minutes, or at once when the wallet, network, programme or tab changes. Wallet prompts and authorised decryption on chain 97 are not tested yet.

## Review screenshots

| Screen | Desktop | Mobile |
| --- | --- | --- |
| Home | [1440 px](screenshots/home-desktop.png) | [390 px](screenshots/home-mobile.png) |
| Activity | [1440 px](screenshots/public-desktop.png) | [390 px](screenshots/public-mobile.png) |
| Registrar | [1440 px](screenshots/registrar-desktop.png) | [390 px](screenshots/registrar-mobile.png) |
| Agency | [1440 px](screenshots/agency-desktop.png) | [390 px](screenshots/agency-mobile.png) |
| Family | [1440 px](screenshots/family-desktop.png) | [390 px](screenshots/family-mobile.png) |
| Demo family after decryption | [1440 px](screenshots/demo-family-desktop.png) | [390 px](screenshots/demo-family-mobile.png) |

The screenshots show the local rehearsal. The demo family’s amounts are synthetic. Other private amounts were hidden before capture.
