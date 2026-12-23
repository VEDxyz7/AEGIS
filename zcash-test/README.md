# Zcash test handover

Only TAZ on Zcash testnet. Wallets, age identities, viewing key, compiled tool and npm tools live in `~/aegis-zcash-test/`. Nothing in this folder contains a wallet or viewing key. Node is v24.12.0 and Rust is 1.95.0. The tool is pinned to `952200c305d68a05402a2ae5b5c628ee76e63194`.

## Current checkpoint

**Zcash test Go.** Two watcher runs each returned seven gifts and 6,400,000 zatoshis. Yash confirmed that the two reviewer-page gifts were intentional. The sponsor-kit gift is `5d5b4435c7aefe97c55f7219932caba9ba41431d0ec44d51260b6a9ec5c7caa4`, with recovered memo `AEGIS-KIT-854f4689185cf90b`. [Final Zcash report](../docs/ZCASH_TEST.md)

The Private gifts commands, donor page, tests and verifier are implemented locally. **No Gifts deployment or new six-gift live round was run.** Next, Yash uses [Step 6 in GIFTS](../docs/GIFTS.md#step-6--yashs-commands-unexecuted). After `start`, hand over the public record so Agent 2 can send four new test gifts and Yash can give twice on the receipt page. Earlier gifts are excluded by the new start height. Do not repeat the old test sends.

## Counter

```sh
node --test zcash-test/watch.test.mjs
node zcash-test/watch.mjs
node zcash-test/watch.mjs
```

`watch.mjs` checks the network and address, calls `sync --enhance`, then opens `watcher/data.sqlite` read-only. It requires one imported account with `has_spend_key = 0`. It reads `v_transactions` and `v_tx_outputs` under a single snapshot, including Sapling, Orchard and Ironwood pool codes 2, 3 and 4. It excludes change, internal receivers, outgoing/self-attributed notes, transparent and unmined outputs. Unavailable memos and incomplete scans fail without publishing a total. Non-text memo interpretation is outside this test.

Each JSON line identifies one received output with `outputId = txid:pool:index`, mined height, confirmations, integer zatoshis, decimal TAZ and memo. The summary goes to stderr. Each invocation produces a complete snapshot. Upsert records by `outputId` and replace removed receipts after a reorganisation. Never append totals or treat another snapshot as new donations. No counting ledger is written. The empty real-wallet runs are smoke tests. The three local fixture tests cover positive totals, duplicate/change filtering, read-only enforcement, spending capability rejection, missing memo, incomplete scan and reorganisation removal. They do not replace the funded repeatability test.

## Donor page

Downloaded packages remain in `~/aegis-zcash-test/page-tools/`. The page manifest and lockfile pin adapter **0.2.13** and the test tools. It reuses `contracts/scripts/receipt.ts` directly. Copy this page's package files to the external tools directory and use `npm ci --prefix ~/aegis-zcash-test/page-tools` if reproducing the environment.

```sh
node zcash-test/page/serve.mjs
node --test zcash-test/page/standin.test.mjs
```

Open **http://localhost:4010**, with Noir 2.3.0 in Testnet Mode and the ChainSafe setting recorded in the Zcash report. Other Host values are refused. The code is displayed before payment and requires acknowledgement. It never enters URLs, storage or logs. The browser derives the same address as the fixed receipt test. Connect, Read balance, `getMaxTransfer` and payment use the pinned sponsor kit. Preflight and payment share the exact receipt memo and shielded destination. Uncertain results lock Pay. A clear refusal generates a fresh receipt that must be written down again. Check Noir Activity before reloading after an uncertain result. Session switches clear private fields.

The localhost page server was stopped for handover. Start it with the command above after the new Gifts programme starts.

Seven Chrome stand-in tests pass. Receipt-code giving and the complete Zcash-to-Gifts live proof are not tested on the public networks. The earlier sponsor-kit payment used the diagnostic memo, so it is evidence of kit transport, not a live receipt-contract integration.

## Changed files for the Gifts handover

- `contracts/contracts/Gifts.sol` and `contracts/test/Gifts.test.ts` add the zero-total confirmation replay regression and fix.
- `contracts/scripts/gifts.ts` implements start, count, finish and check, plus shared context for the independent verifier.
- `contracts/scripts/verify-gifts.ts` verifies totals, public answer, actual token receipts and denials without printing amounts.
- `contracts/scripts/runtime.ts` adds the Gifts artifact/factory type and exposes the existing local test client. The live auditor remains address-only there.
- `contracts/package.json` adds the gifts command. Dependency pins and its lockfile are unchanged.
- `contracts/test/GiftsFlow.test.ts` adds ten command/recovery/privacy/clock tests.
- `zcash-test/page/app.mjs`, `index.html` and `standin.test.mjs` add the private receipt and browser tests.
- The preceding Zcash test also created `zcash-test/watch.mjs`, `watch.test.mjs`, `page/serve.mjs`, `page/package.json` and `page/package-lock.json`.
- `docs/GIFTS.md`, `docs/ZCASH_TEST.md` and this handover record evidence, limits and operator commands.

`Aegis.sol` and `receipt.ts` were reused unchanged. No other agent's files were edited.

## Checks run

- `node zcash-test/watch.mjs` twice. Both found seven unique receipts and exactly 0.064 TAZ, including the sponsor-kit transaction and its recovered memo.
- `npx hardhat test mocha test/Gifts.test.ts test/Receipt.test.ts` initially gave ten passing. The zero-total replay test failed first, then the fix gave eleven passing.
- `npx hardhat test mocha test/GiftsFlow.test.ts` exercised fresh local nodes, interruptions, filtering, privacy, yes/no proofs and receipt checks. Full-suite verification then exposed local permit-clock drift. A new regression failed before the local timestamp fix and passed afterward in both clock directions. No test or signature check was weakened.
- `node --test zcash-test/page/standin.test.mjs` gave seven passing. `node --test zcash-test/watch.test.mjs` gave three passing.
- `node contracts/scripts/gifts.ts start --network testnet` refused before connecting, with `Public-network writes require --confirm-testnet`.
- Final `cd contracts && npm test` exited 0 with **80 passing (2m)**, including all ten command-flow tests.

Not tested are the new live Gifts deployment, real receipt-code giving, live ACL sharing/public proofs, and crash durability across an operating-system or disk failure. Process-interruption recovery is tested locally. No commands with `--confirm-testnet` were run, no commits or pushes were made, and no real ZEC was used.
