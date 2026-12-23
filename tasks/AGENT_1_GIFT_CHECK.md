# Agent 1: check a gift privately, and test private spending

Two jobs. Both are technical. **Do not polish anything.** Use the styles that exist, plain text and basic buttons. No new colours, fonts, images or animation. Yash will design the final look himself when the technical work is finished.

| Part | What it gives AEGIS |
| --- | --- |
| A. Check my gift | A donor opens their own gift with the receipt code, over Nym. Everyone can see the public result |
| B. Encrypt over Nym | A yes or no: can the family page encrypt an amount without anything leaving outside Nym? Private spending needs this |

## Why the receipt check needs Nym

A donor gave in Zcash so that nobody can see who gave. If they then check the gift over a normal connection, BNB's server and Zama's server see the donor's internet address beside that exact gift. In 2024 a US-Russian citizen was sentenced to 12 years in Russia for giving about $51 to a charity. So the check goes through the same private connection as the family page.

## What exists already

- Agent 2's Private gifts code is in `contracts/`. The reviewer checked it: 80 contract tests pass. Read `docs/GIFTS.md` first.
- `Gifts.sol` has these public reads: `count()`, `closed()`, `rate()`, `totalConfirmed()`, `openedTotal()`, `answer()` (0 none, 1 waiting, 2 yes, 3 no) and `giftOf(address)`.
- `contracts/scripts/receipt.ts` turns a receipt code into a wallet. The code `K7QF-2M9D-XW4R-8TB1` must give `0x814249263C2C0463682fB436Ba1Ba29e2c2B0dB0`.
- `web/app/family/` has the private connection: `gate.ts`, `tunnel.ts`, `combine.ts`, `repeat.ts`, `ahead.ts`, `note.ts` and `stand-in.ts`. Use them. Do not write a second version.
- The live gift round is running now. Its addresses are in `contracts/deployments/testnet-gifts.json`. Its answer comes later.

## Rules

- Never send a transaction to a public network. Only Yash runs commands with `--confirm-testnet`. Read-only calls are fine.
- Never ask for, print or open a real private key or recovery phrase. Do not read `contracts/.env` or `web/.env.local`.
- Yash makes every commit and push. Never run `git add`, `commit`, `push`, `reset`, `restore`, `checkout`, `stash` or `clean`.
- `contracts/contracts/Aegis.sol` and `Gifts.sol` are frozen.
- A receipt code, its key and its amount never go into the address bar, browser storage, a log, an error text or a request outside the tunnel.
- Never put a working donation address for a made-up agency on the website. Giving stays on Agent 2's local page.
- Never add an outside font, script, image or analytics to `/family` or `/gifts/check`. It would go around Nym.
- Never weaken or delete a test to make it pass. Keep all pinned versions.
- Say "not tested" when that is true. The stand-in is not Nym, and a local run is not a testnet run.

**Working next to Agent 2.** You own `web/`, `contracts/scripts/local-web-fixture.ts`, `contracts/scripts/export-events.ts`, `AGENTS.md` and `docs/`, except `docs/GIFTS.md`, `docs/ZCASH_TEST.md` and `docs/JOINT_PROGRAMME.md`. Agent 2 owns the rest of `contracts/`, `simulation/` and `zcash-test/`. Read those, but do not change them. Leave `web/app/home.tsx` alone, because new text for it is waiting.

## Part A. Check my gift

### A1. The public page, `/gifts`

- [x] Show the claim word for word: "Donors give in Zcash, so nobody can see who gave. Each donor can check that their own gift was counted. Everyone can check that families were paid at least the full value of the gifts."
- [x] Show the number of gifts, whether counting is closed, the made-up demo rate, the total if the agency opened it, and the answer. Use plain words: "Families were paid at least the value of these gifts: Yes."
- [x] Say that the agency is made up, the coins are test coins and the exchange rate is made up.
- [x] Explain giving in four short steps, with no address and no pay button.
- [x] Link to `/gifts/check`, to the contract on BscScan, and from the activity page to `/gifts`.
- [x] Take the addresses from a small file, `web/public/events/gifts.json`, with only the chain, the programme, the gifts contract and the first block. A script copies them from `contracts/deployments/testnet-gifts.json` when that file is there. With no file, the page says "No gift round is live yet."

### A2. The private page, `/gifts/check`

- [x] Install the gate before any other code can use `fetch`, and use the same browser rules as `/family` in `next.config.ts`.
- [x] Connect to Nym as the page opens. Then ask for the code: "Type your receipt code. It has 16 letters and digits."
- [x] Turn the code into its wallet with a copy of `receipt.ts` in `web/app/gifts/`. A test fails if the copy differs from Agent 2's file, and another checks the fixed example.
- [x] Ask `giftOf`. If it is empty, say: "This gift has not been counted yet. Gifts are counted in groups, so try again later."
- [x] Otherwise open the amount with that wallet, as the demo family does. The key may only sign decryption requests. Show: "Your gift of 0.005 TAZ was counted." Show the public answer below it.
- [x] Clear the code and the key when the result is shown, when the visitor leaves, and after an error.
- [x] A lost read is repeated once and a failed connection reloads once, as on the family page. There is no option to continue without Nym.
- [x] Keep the "What this page contacted" table.
- [x] If `NEXT_PUBLIC_EXAMPLE_RECEIPT` is set, offer "Try an example receipt". Its code is public on purpose. The build must refuse a value that is not a valid code.

### A3. Tests

- [x] Add a finished gift round to the local fixture, through Agent 2's own commands in `gifts.ts` with `--network local`, a temporary `--record`, `--from` and `--zcash-height`. One of the six gifts uses the example code.
- [x] The example code opens the right amount and shows "Yes". Small letters, spaces and missing dashes also work.
- [x] A valid code with no gift gives the "not counted yet" text. A wrong code gives a clear message and sends nothing.
- [x] No request leaves outside the tunnel. The code, the key and the receipt's wallet address appear in no address bar, storage, page source or console line.
- [x] A read that fails once, a connection that fails once and a connection that fails twice behave as on the family page.
- [x] The public page works with a finished round, an unfinished round and no round.
- [x] Run the whole browser suite and a production build.

### A4. Measure it

- [x] Add the gift check to `scripts/nym-report.mjs` as another flow, with and without Nym.
- [x] Do not measure it on real Nym until Yash says that the gift round is finished and gives you an example code. Then make three visits, one after another, and report all three.
- [x] Add the new flow, its requests and who sees what to `docs/NYM_REPORT.md` and `docs/PRIVACY.md`.

## Part B. Can the page encrypt over Nym?

Later, a family should be able to pay a shop an exact, hidden amount. The page then has to encrypt that amount. Today it never encrypts, because Zama's library does it in a separate worker, which goes around `gate.ts`. Find out whether that can change. This is a test, so keep it small and answer with **go** or **no-go**.

What the reviewer found by reading the library, not yet tested:

- `web({ offloadEncrypt: false })` in SDK 3.10.0 encrypts on the page itself. Then every request should pass through `gate.ts`.
- Encryption needs two public files: a key of 33 KB and a proof file of 4.6 MB. Loading them over Nym would be slow. The option `fheEncryptionKey` accepts them ready-made, so our own site can serve them. `https://relayer.testnet.zama.org/v2/keyurl` names both files and their IDs.
- After that, only one proof request to Zama should be left, and its answer.

Do this:

- [x] Save both files with a script that checks their IDs against `keyurl` and fails if they changed. Tell Yash the size before he commits anything.
- [x] Make a test page that exists only when `NEXT_PUBLIC_ENCRYPT_TEST=1`. `check-build.mjs` must fail if a hosted build contains it.
- [x] On that page, connect, then encrypt one `euint64` of value 1 for the confidential test token with the demo family's address. Send no transaction.
- [x] Check that no worker is started, that the browser rules block nothing, and that every request to Zama is in the gate's own count.
- [x] Make three visits through real Nym, one after another. Report every time, repeat and failure, and the page's longest freeze.

**Go** if all three visits encrypt within two minutes of the connection, with nothing outside Nym. Otherwise **no-go**, with the reason. Write the result in `docs/NYM_REPORT.md`. Do not build private spending yet.

## Before you hand over

- [x] Run the contract suite once, all browser tests and a production build. Report the exact counts.
- [x] Build the review zip as before. Leave out `.env` files, `node_modules`, the two encryption files and Agent 2's files.
- [x] List every file you changed, what you ran, and what is not tested.

## Handover

23 December 2026. Both parts are done.

**Gift check over real Nym.** All three visits opened the example gift. One read was repeated in visit 3, with no reload or failure. See `docs/NYM_REPORT.md`.

**Part B.** Go. Visit 3 missed the two-minute rule, and Yash then accepted a wait of one to three minutes. Private spending has not been started. A contract and a task file come first.

**Different from the task**

- `connection.tsx` is new. It holds the connection code that was inside `family-page.tsx`, so both pages share it.
- "No worker is started" is not fully true. Zama's library starts one tiny test worker that sends nothing.
- Encryption also needs an Ethereum Sepolia server, through Nym.
- Without Nym, the gift check is measured from Node, because the page has no way around Nym.
- `web/public/encryption/` holds 4.6 MB. Nothing uses it until private spending is built, so it can stay out of the commit for now. The script can fetch it again.
