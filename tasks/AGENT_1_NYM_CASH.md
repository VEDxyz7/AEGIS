# Agent 1: private family page (Nym) and "Get my cash"

## What you are building

Today a family opens its record over a normal connection. Zama's server and the BNB node can see the family's internet address next to its wallet address. Family wallets also hold 0 BNB, so a family cannot pay a network fee and cannot use its money.

You will add one page, `/family`, that fixes both:

1. **Private connection.** Every request this page makes to an outside service goes through the Nym mixnet, or it is refused.
2. **Get my cash.** One tap moves the family's whole encrypted balance to a local cash agent. Zama hides the amount from the public. BNB Chain's fee sponsor (MegaFuel) pays the fee.

`Aegis.sol` does not change.

## Working next to another agent

Agent 2 works in this folder at the same time. This replaces the "only one agent" rule in `TASKS.md`.

- **You own:** `web/`, `docs/NYM_REPORT.md`, `docs/PRIVACY.md`, `docs/WEB_APP.md`, `docs/PROGRESS.md`, `AGENTS.md`, and `contracts/scripts/`, `contracts/test/` and `contracts/package.json` from Task 5 onward.
- **Agent 2 owns:** `zcash-test/` and `docs/ZCASH_TEST.md`. Do not open or edit them.
- **Do not touch `contracts/` before Task 5.** The live runs there are finished and verified, so nothing in it needs changing until then.

## Rules

- Never send a transaction to a public network. Yash does that himself. Read-only calls are fine.
- Never ask for, print or open a real private key or recovery phrase. Do not read `contracts/.env` or `web/.env.local`.
- Yash makes every commit and push. Never run `git add`, `commit`, `push`, `reset`, `restore`, `checkout`, `stash` or `clean`.
- Never write a secret into a tracked file. Never deploy.
- Never weaken or delete a test to make it pass. Keep all pinned versions, including `@zama-fhe/sdk` 3.10.0.
- Follow the privacy rules in `AGENTS.md` and the approved claims in `docs/PRODUCT.md`.
- Say "not tested" when that is true. A stand-in is not Nym, and a local run is not a testnet run.

**Save credits.** Open only the files each task names. Run the targeted test while working and the full suites once, in Task 7.

## Already checked, so do not repeat it

- Both programmes have finished on testnet and passed every live check. Their saved activity is in `web/public/events/`. The figures are in `docs/PROGRESS.md` under "Live testnet runs".
- The site reads old payments from BNB Chain's main server, then from its second server, `bsc-prebsc-dataseed.bnbchain.org`. That one accepts at most 5,000 blocks per log request. Never use PublicNode for old blocks: from India it had already deleted blocks a few hours old.
- `tasks/starter/` holds working code. It ran in Chrome with a production build and on a local chain: family 10 opened its record (limit 12,300, earlier 10,800, now 1,500) and collected its cash with 0 BNB.
- With the strict browser rules on, a `fetch` to an unknown host, an `XMLHttpRequest`, an image and a beacon all failed to get out. When the tunnel was cut halfway, nothing more left the page. Opening one record made 28 requests, and all 28 used the tunnel, including Zama's private decryption request.
- `@nymproject/mix-fetch` 3.1.2 builds in this Next.js app, and its worker starts under those rules. **It has never been connected to Nym.** That is Task 1.
- Zama's **encryption** runs in a separate worker that skips the page's `fetch`. Four requests went around the tunnel. So this page must never encrypt anything. "Get my cash" does not need to.
- On the live chain, a simulated hand-over worked for all 50 families, including 7 that were paid nothing, and a stranger was refused in the small programme. Gas was 408,838. Three families used 13 less because their public reference contains one more zero byte. That is harmless.
- The gas needed differs between networks, so it must be estimated each time. A fixed limit failed locally.

## Starter files

Copy each file to the same path without `tasks/starter/`. Do not rewrite them. If one needs a change, say why in the handover.

| File | What it does |
| --- | --- |
| `web/app/family/gate.ts` | Wraps `fetch`. Outside requests go through the tunnel or throw. |
| `web/app/family/tunnel.ts` | Starts Nym, or the stand-in on the local chain. |
| `web/app/family/stand-in.ts` | Plays Nym in local tests. |
| `web/app/family/cash.ts` | `prepare`, `collect` and `confirm` for the hand-over. |
| `web/next.config.ts` | Adds the strict browser rules for `/family`. Everything else is unchanged. |
| `web/tests/tunnel-server.mjs` | Other end of the stand-in, plus a stand-in fee sponsor. |
| `web/scripts/nym-check.mjs` | The go/no-go check in Task 1. |
| `contracts/test/CashHandover.test.ts` | Two passing tests for the hand-over. Copy it in Task 5. |

---

## Task 1. Go or no-go: do the services answer through Nym?

Do this first. Everything else depends on it.

- [x] In `web/`, run `npm install --save-exact @nymproject/mix-fetch@3.1.2` and `npm install --save-dev --save-exact ws@8.23.4`.
- [x] Copy `nym-check.mjs`. Run `node scripts/nym-check.mjs --direct`. Expect four rows of `5/5` and `PASS`.
- [x] Run `node scripts/nym-check.mjs`. Expect a connection time, a line ending `different address through Nym: yes`, four rows of `5/5`, and `PASS`.
- [x] (Not needed.) If a service fails, wait ten minutes and run it again, up to three runs in total.
- [x] Save the tables in `docs/NYM_REPORT.md`. Never write an IP address into it.

| Result | What to do |
| --- | --- |
| All pass | Go to Task 2. |
| `Zama decryption` or `BNB state` keeps failing | **Stop.** Give Yash the table. The feature does not work without these. |
| Only `BNB history` fails | Continue. Finished programmes read their saved file, so they do not need it. Tell Yash. |
| Only `Fee sponsor` fails | Continue to Task 3, then stop and tell Yash. |

**Evidence:** `node scripts/nym-check.mjs` passed on the first attempt: 34.0 s to connect, a different address, and 5/5 for all four services. `--direct` passed too. Suggested commit: `Check the services through Nym`.

## Task 2. The gate

**Files:** copy `gate.ts`, `tunnel.ts`, `stand-in.ts`, `next.config.ts`, `tunnel-server.mjs`. Edit `web/scripts/check-build.mjs` and `web/tests/start-local.mjs`. Create `web/tests/family.spec.ts`.

- [x] In `check-build.mjs`, add `'the test tunnel': /aegis-stand-in/` to `banned`.
- [x] In `start-local.mjs`, start `startTunnelServer({ port: 3998, rpc: settings.rpc, sponsorHost: 'sponsor.test' })` before the app, close it in `stop()`, and pass the app `NEXT_PUBLIC_TEST_TUNNEL` and `FAMILY_TEST_TUNNEL`, both `ws://127.0.0.1:3998`.
- [x] Create a minimal `/family` page. Its client component calls `installGate()` at the top level of the module, behind `typeof window !== 'undefined'`, so it runs before any other code can use `fetch`. Do not call it inside an effect, because development mode runs effects twice.
- [x] Check the typings and README in `node_modules/@nymproject/mix-tunnel`: does Nym keep a client identity in the browser between visits? If it does, pass `setupMixTunnel` a fresh `clientId` on every page load, so two visits cannot be linked. Note the answer in `docs/NYM_REPORT.md`.

Rules for this page, now and later:

- No encryption, no outside links, no analytics, no remote fonts or images, no other `WebSocket`.
- Link to and from it with a plain `<a href>`, never Next's `<Link>`. The browser rules and the gate belong to a full page load.
- There is no "continue without Nym" option anywhere.

**Tests in `family.spec.ts`:**

- [x] Before the tunnel is ready, `page.evaluate` of a `fetch` to the local chain throws.
- [x] After it is ready, a `fetch` to `https://example.com` throws, and the chain request works.
- [x] `XMLHttpRequest`, an image and `sendBeacon` to the local chain are blocked. Listen for `securitypolicyviolation`.

**Evidence:** `npx playwright test`: 14 passed. A fetch before the tunnel and a fetch to `example.com` both threw, and the browser blocked the `XMLHttpRequest`, image and beacon. Suggested commit: `Add the private family page gate`.

## Task 3. The family page

**Files:** create `web/app/config.ts`, `web/app/family/page.tsx`, `family-page.tsx` and `card.ts`. Edit `web/app/page.tsx`, `home.tsx`, `workspace.tsx` and `chain.ts`.

- [x] Move `programme()` and `demoFamilyKey()` from `page.tsx` into `config.ts` and use them in both pages.
- [x] `card.ts`: read the family's key from a link ending in `#card=` plus 64 hex characters. Remove it from the address bar at once with `history.replaceState`. Keep it in memory only. `/family?demo` uses the public demo key instead.
- [x] In `chain.ts`, add an optional `timeout` to `Connection`, default `90_000`. This page passes `240_000`, because Nym is slower.
- [x] Load the saved activity file first and pick the programme where this wallet is enrolled: main first, then small. The demo family is family 43, in the main programme.
- [x] Start with `startTunnel(() => { closeGate(); /* show the failed state */ })`. When it resolves, call `openGate` with only the chain, history, Zama and sponsor addresses. Then call the existing `readFamily` inside `withDemoFamily`. In the same session, also open `confidentialBalanceOf(wallet)` on the token.
- [x] On the home page, "View as a demo family" becomes `<a href="/family?demo">`. Keep the older demo inside the Family tab and label it "Normal connection". Task 6 needs it for comparison.

**Screen states:**

| State | Text |
| --- | --- |
| No card | Short explanation, plus "View as a demo family" |
| Connecting | "Connecting privately. This can take up to a minute." |
| Ready | "Private connection on" |
| Failed | "The private connection failed. Nothing was sent. Load this page again to retry." |

**The statement** shows the limit, received earlier, this payment, what the family can still receive, and the money in its wallet. Add one plain sentence, for example: "Your limit is UAH 12,300. You had already received UAH 10,800, so this payment was UAH 1,500." It must also read well for a family that was paid nothing.

Add a closed panel, "What this page contacted", with each host and how many requests it got. Use the gate's `onFlow`. Never show a wallet address or request content there.

**Tests:**

- [x] The local family at account index 17 sees 12,300, 10,800 and 1,500.
- [x] After loading a card link, the key is not in the address bar, `localStorage`, `sessionStorage` or the page text.
- [x] When the tunnel server closes halfway, the page shows the failed state and sends nothing more.

**Evidence:** same run. Account 17 saw 12,300, 10,800 and 1,500, the key was not left behind, and a cut tunnel stopped the page. Suggested commit: `Open a family record over a private connection`.

## Task 4. Get my cash

**Files:** copy `cash.ts`. Edit `family-page.tsx`, `config.ts` and `family.spec.ts`.

**Settings:** `NEXT_PUBLIC_CASH_AGENT` (address), `NEXT_PUBLIC_SPONSOR_RPC_URL` (default `https://bsc-megafuel-testnet.nodereal.io`) and `NEXT_PUBLIC_EXAMPLE_COLLECTION` (transaction hash, optional).

For local tests, `start-local.mjs` also passes `NEXT_PUBLIC_SPONSOR_RPC_URL=http://sponsor.test` and a spare local account as `NEXT_PUBLIC_CASH_AGENT`.

`withDemoFamily` uses a wallet that refuses to sign transactions, and it must stay that way. To collect, create a normal ethers `Wallet` from the card's key. Never do that with the public demo key.

**Privacy rules, because collecting is a public step:**

- Offer the button to **every** enrolled family, paid or not, with the same steps. If only paid families saw it, using it would show who was paid.
- Open it only **after the programme closes**. Collecting straight after one agency's round would hint that this agency covers the family. Before that, show: "Collection opens when the programme closes, so the timing cannot show which agency paid you."
- Use one agent address for everyone. Different addresses for different shops would show which area a family lives in.

**Steps on screen:**

- [x] Confirm: "Give all the money in your wallet (UAH 12,300) to Corner Shop (demo)? They pay you in cash and will see the amount. Other people can see that this wallet collected, but not how much."
- [x] Send with `collect`. Disable the button while anything is in progress.
- [x] If it throws `pending`, keep the hash and offer "Check again", which calls `confirm` with the **same hash**. Never call `collect` while a hash is waiting.
- [x] Done: "Show this code to Corner Shop (demo)", using the first 8 characters of the hash after `0x`, and the full hash as plain text.
- [x] The public demo family must never send. Run `prepare` only, then say: "This is a public demo family, so nothing was sent." If an example hash is set, show it as a real collection.

| Error | Message |
| --- | --- |
| `never-paid` | "There is no money in this wallet." |
| `not-sponsored` | "The fee sponsor did not accept this request. Nothing was sent." |
| `failed` | "The transfer failed. Your money is still in your wallet." |

**Tests:** set the family's local balance to 0 BNB first and restore it at the end, because all tests share one chain.

- [x] Account index 17 collects. Its wallet then shows UAH 0, and its record still shows UAH 12,300.
- [x] The button is closed on a programme that has not closed.
- [x] The demo family's dry run sends no `eth_sendRawTransaction` to the stand-in sponsor.
- [x] `not-sponsored` shows the right message and sends nothing.

**Evidence:** same run. Account 17 collected with 0 BNB and one `eth_sendRawTransaction`, including a lost answer and "Check again". The demo family's dry run test is in `workspace.spec.ts`. Local stand-in only. Suggested commit: `Add Get my cash`.

**Stop here and tell Yash.** Give him the "Steps for Yash" section below. Continue with Task 5 while you wait.

## Task 5. Operator commands

The live runs are finished, so you can start this straight away. When a script needs an older transaction, read it through `scripts/history.ts`, which tries several servers.

- [x] **Commands that never exit.** Zama's SDK keeps threads alive after encrypting. At the end of `scripts/aegis.ts` and `scripts/verify-live.ts`, add `.finally(() => process.stdout.write('', () => process.exit()))` after the existing `.catch(...)`. The full contract suite passed with this change.
- [x] Copy `CashHandover.test.ts`. With it, the contract suite has 57 passing tests before you add your own.
- [x] In `wallets.ts`, add `cashAgentIndex = strangerIndex + 1`, and two commands:
  - `wallets cash-agent` prints that address only.
  - `wallets card --family 10 --site http://localhost:3000` prints that family's `/family#card=` link and a warning not to share it. Families are numbered 1 to 50. Refuse family 43, because its key is public.
- [x] Add `scripts/verify-cash.ts` and `npm run verify-cash -- --hash 0x… --family 10`. It is read-only and prints PASS or FAIL for each line, never an amount:
  1. The transaction succeeded, came from that family's wallet and had a gas price of 0.
  2. The cash agent can open the amount, and it equals what the family was paid. Families 1 to 4 are in both programmes, so add both.
  3. A stranger is refused. Use the existing `attemptForbidden`, and count only `refused` as a pass.
  4. The family's wallet balance now opens as 0.
- [x] Test `card`, `cash-agent` and `verify-cash` on the local chain.

**Evidence:** `npm test` in `contracts/`: 59 passing. A local collection by family 10 got PASS on all four `verify-cash` lines, and the wrong family and a paid fee both got FAIL. Not run on testnet. Suggested commit: `Add cash card and collection check commands`.

## Task 6. Real Nym in the browser, and the routing report

Yash sets `NEXT_PUBLIC_DEMO_FAMILY_KEY` in `web/.env.local`. You do not need to see it.

- [x] Run `npm run build`, then `npx next start`. Open `/family?demo` in Chrome. The demo record must open through real Nym. This is the first real private decryption through Nym, so record exactly what happened.
- [x] Write `web/scripts/nym-report.mjs`. With Playwright and Chrome, open `/family?demo` five times in fresh browser contexts. Record the time to connect, open the record and finish the dry run, plus the counts from "What this page contacted". Open the same record five times through the "Normal connection" demo.
- [x] Finish `docs/NYM_REPORT.md` in Nym's format (https://nym.com/docs/developers/routing-report):

| Part | Content |
| --- | --- |
| Header | App name, runtime, time until the tunnel was ready |
| 1. Outbound flows | One row per service: flow, route, reason if not through Nym |
| 2. Source IP | "Different address: yes", and the echo service's name. No real addresses. |
| 3. Bypass check | The gate, the browser rules, the three blocked escape attempts, and what they cannot catch |
| 4. Latency | Connection time, then the median of five runs with and without Nym for at least three flows |

List these direct connections honestly in part 1:

- Loading the page files from the website's host. It sees a visit, but not which family, because the part of a link after `#` is never sent.
- Nym's directory (`validator.nymtech.net`) and entry gateway. They see that this address uses Nym.
- The agency and registrar pages. Staff use a wallet extension, and encryption runs in a worker and downloads a public key of about 50 MB.
- Zama's SDK contacts a public Ethereum Sepolia server when agencies encrypt.

**Evidence:** `nym-report.mjs`: 4 of 5 visits through Nym opened the demo record, with a median of 37.7 s, against 7.9 s without Nym. The first visit before the speed changes took 74.5 s in total. Suggested commit: `Measure the family page over Nym`.

**Added afterwards: a PIN for the family card.** `wallets card` prints an encrypted link and a PIN, now 8 digits. Contracts 59 passing, web 19 passed. Suggested commit: `Protect the family card with a PIN`.

**Added afterwards: a second try.** `repeat.ts` repeats a lost read once and never a transfer. The page loads itself again once after a failed connection. Ten visits through real Nym: 5 opened first time, 2 after a repeated read, 1 after a reload, 2 not at all. Web 27 passed. Suggested commit: `Repeat lost reads and retry a failed Nym connection once`.

## Task 7. Docs and wrap-up

- [x] `docs/PRIVACY.md`, new section "The family page". Say what Nym hides, and that these stay visible: the wallet, the cash agent, the time, and the fact that the wallet collected. The agent learns the amount. The browser rules allow any secure WebSocket address, because Nym picks its entry point while running.
- [x] `docs/WEB_APP.md`: the route, the settings and the browser rules. Note that Nym adds 4 to 7 MB to the first visit, depending on how the host compresses it.
- [x] `docs/PROGRESS.md`: one section, "Nym and Get my cash", with real output and what is not tested.
- [x] Run `npm test` in `contracts/` and `web/`, then `npm run build` in `web/`.
- [x] Rebuild `aegis-review.zip` as `docs/REVIEW_BUNDLE.md` describes. Check it holds no key, `.env` file or roster.

After each task, tick it here, add one line of real evidence, and suggest a commit message for Yash.

**Evidence:** contracts 59 passing, web 14 passed, hosted build check passed. The zip leaves out Agent 2's files. Suggested commit: `Document the private family page`.

---

## Steps for Yash

Agent: give Yash these after Task 4. Prepare anything he has to paste.

**A. Fee sponsor account**

1. Log in with GitHub at https://nodereal.io/meganode and create an API key. Keep it private and never paste it to an agent.
2. Open https://dashboard.nodereal.io/megafuel and choose Create Policy. Pick **BSC Testnet**, a small spending limit such as 0.01 BNB, and your DEPLOYER wallet's address as the funding address.
3. Limit what it pays for:
   - Contract: `0xbD875FBC6048461f703691793049Da082CeF9e78`
   - Method: `0x5bebed7e`
   - Sender: family 10's wallet only. Never add family 43, because its key is public and anyone could spend your sponsor money. Leave out family 2 too, because it was the demo family before.
4. Send 0.005 test BNB from that DEPLOYER wallet to NodeReal's **testnet** receiver address. Copy the address from https://docs.nodereal.io/docs/megafuel-sponsor-guidelines, not from this file.
5. Ask the agent to run a read-only `pm_isSponsorable` for family 10's wallet. It should answer `true`.

**B. One real collection (after Task 5)**

1. In `contracts/`, run `npm run -s wallets -- cash-agent`. Put the address in `web/.env.local` as `NEXT_PUBLIC_CASH_AGENT`. In `web/`, run `npm run build`, then `npx next start`.
2. Run `npm run -s wallets -- card --family 10 --site http://localhost:3000`. It prints a link and a PIN. Open the link in Chrome, enter the PIN, and press "Get my cash". Family 10 was paid 10,800 and then 1,500, the same story as the home page.
3. Run `npm run -s verify-cash -- --hash 0x… --family 10`. Every line should say PASS.
4. Put the hash in `web/.env.local` as `NEXT_PUBLIC_EXAMPLE_COLLECTION` and build again.

## Handover

- **Waiting on Yash:** one real collection (part B). Yash reports the fee sponsor is ready, so skip part A. The agent has not checked it.
- **Old card links no longer work.** Make a new card with `wallets card`, which now also prints a PIN.
- **Known problem:** two of the latest ten demo visits could not connect to Nym, even on a second route. Why is not known.
- **Failing tests:** none.
