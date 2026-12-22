# Web app specification

Four screens use the same programme selector and network label. The public view opens without a wallet. The other screens use the connected wallet for authorisation. Check the selected programme, chain ID and contract address before enabling actions. Label demo pages **Synthetic households**, **Test money · 1 test token = 1 UAH**, and **Demo timing · shortened recovery and sweep delays**, with the configured minutes beside the relevant timestamps. Show local rehearsals as local and use **BSC testnet** only for chain 97.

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

## Configure BSC testnet

Use chain 97 and the two deployment journal addresses and start blocks. Configure `NEXT_PUBLIC_LOG_RPC_URL` separately from the transaction and state RPC. PublicNode is the default log endpoint. Static event files are loaded first, validated against the programme’s chain, address and start block, and extended with log queries spanning at most 10,000 blocks. The operator’s [export commands](TESTNET_RUNBOOK.md#operator-checklist) write the files to `web/public/events/`. Restart or rebuild the site after changing public settings.

Private actions require a connected wallet. The app requests one contract scope for an agency aggregate or refund, and only AEGIS plus the token when reading family receipts. The pinned SDK and local permit format accept a minimum signed expiry of one day. The app keeps permit material in memory and closes the SDK after each action. Revealed values clear after five minutes and immediately when the wallet, chain, programme or view changes. The browser flow has been rehearsed on the local host. Chain 97 wallet prompts, relayer proof compatibility and decryption remain to be verified by the operator.

## Review screenshots

| Screen | Desktop | Mobile |
| --- | --- | --- |
| Public | [1440 px](screenshots/public-desktop.png) | [390 px](screenshots/public-mobile.png) |
| Registrar | [1440 px](screenshots/registrar-desktop.png) | [390 px](screenshots/registrar-mobile.png) |
| Agency | [1440 px](screenshots/agency-desktop.png) | [390 px](screenshots/agency-mobile.png) |
| Family | [1440 px](screenshots/family-desktop.png) | [390 px](screenshots/family-mobile.png) |

The screenshots show the local rehearsal. Private amounts were kept visible only during the wallet test and were hidden before capture.
