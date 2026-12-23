# Agent 2: one-day Zcash test

## The question

Can an aid agency receive a hidden Zcash gift and count it automatically, using a key that can read gifts but never spend them?

If yes, AEGIS can add "Private gifts". Zama already hides amounts, but a donor's wallet address stays public. Zcash can hide the donor too.

**This is a test, not a build.** The result is one report, `docs/ZCASH_TEST.md`, that says go or no-go. Stop after one working day, whatever the result.

## Working next to another agent

Agent 1 works in this folder at the same time.

- **You own:** `zcash-test/` and `docs/ZCASH_TEST.md`. Create both.
- **Do not edit anything else**, including `web/`, `contracts/`, `docs/PROGRESS.md` and `AGENTS.md`.
- Use port 4010 if you need a local page.

## Rules

- **Test coins only.** The coins are called TAZ and have no value. Never buy, request, hold or send real ZEC. Every address must start with `utest1`, `ztestsapling1` or `tm`. If one does not, stop.
- Keep wallets, keys and downloaded tools in `~/aegis-zcash-test/`, outside this project. Never copy them into it.
- Never run `display-mnemonic`. Never print, paste or commit a recovery phrase, an identity file or a viewing key.
- Never send a transaction on BNB Chain or any other public network. Test payments on the Zcash test network are the only exception.
- Yash makes every commit. Never run `git add`, `commit`, `push`, `reset`, `restore`, `checkout`, `stash` or `clean`.
- Say "not tested" when that is true. Report real output.
- If one step blocks you for an hour, write down why and move to the next step that does not depend on it.

## Already checked

- Zcash's test network upgraded to NU8 on 11 December 2026. Older wallets may fail on it, so use the tools below.
- `zcash-devtool` is the Zcash project's own command-line tool. At commit `952200c305d68a05402a2ae5b5c628ee76e63194` its source supports NU8, uses the test network by default, connects to `testnet.zec.rocks:443`, and can open a wallet from a viewing key. **Its source was read, but nobody has run it yet.**
- The faucet at https://faucet.testnet.valargroup.dev was online on 23 December. It pays 0.125 TAZ, **once per internet address every 24 hours**. So you get one payout for this test. Plan around that.
- Noir Wallet's current Chrome extension has a Testnet Mode switch in its Developer Settings. No separate test download is needed.
- The sponsor's website kit is `@rhea-finance/zcash-wallet-adapter` 0.2.13 (https://github.com/NoirWallet/zcash-wallet-adapter).
- Test transactions can be looked up at `https://testnet.zecblock.com/tx/<transaction id>`.

## Step 1. Build the tool

- [ ] Check for Rust 1.91 or newer with `rustc --version`. If it is missing, ask Yash before installing it from https://rustup.rs.

```bash
mkdir -p ~/aegis-zcash-test && cd ~/aegis-zcash-test
git clone https://github.com/zcash/zcash-devtool && cd zcash-devtool
git checkout 952200c305d68a05402a2ae5b5c628ee76e63194
cargo build --release
cd .. && ./zcash-devtool/target/release/zcash-devtool wallet --help
```

These two git commands act on the downloaded tool, not on this project, so they are allowed.

## Step 2. Three wallets

The donor sends. The agency receives. The watcher holds only the agency's viewing key.

```bash
cd ~/aegis-zcash-test && T=./zcash-devtool/target/release/zcash-devtool
echo | $T wallet -w donor  init --name donor  -i donor.age  -n test
echo | $T wallet -w agency init --name agency -i agency.age -n test
$T wallet -w donor get-info          # note the chain height
$T wallet -w donor list-addresses    # the address for the faucet
$T wallet -w agency list-addresses   # the address for gifts
umask 077 && $T wallet -w agency list-accounts | sed -n 's/^ *UFVK: //p' > agency.viewkey
$T wallet -w watcher init-fvk --name watcher --fvk "$(cat agency.viewkey)"
```

`echo |` sends an empty line, which tells the tool to make a new phrase without showing it.

- [ ] Confirm all three wallets exist and both addresses start with `utest1`.

## Step 3. Test coins

- [ ] Ask Yash to open the faucet and request the payout to the **donor** address. Do not use the payout anywhere else.
- [ ] Run `$T wallet -w donor sync`, then `$T wallet -w donor balance`. New coins usually need 10 confirmations, about 13 minutes.

## Step 4. The main test: one hidden gift

```bash
MEMO="AEGIS-$(openssl rand -hex 4)"
$T wallet -w donor send -i donor.age --address "<agency address>" --value 1000000 --memo "$MEMO"
```

`1000000` is 0.01 TAZ. Note the transaction id and the time.

- [ ] Repeat `$T wallet -w watcher sync --enhance` until the gift appears in `$T wallet -w watcher list-tx`. `--enhance` is needed to read the memo.
- [ ] The watcher shows the right amount and memo. Record the minutes from sending to first sight, and to 10 confirmations.
- [ ] Try to spend from the watcher with the same `send` command and `-w watcher`. It **must fail**. Record the error.
- [ ] Look up the transaction on the explorer. Record what a stranger can see. It should show no sender, receiver or amount.

## Step 5. Can a program do the counting?

- [ ] Write `zcash-test/watch.mjs`, for Node 24. It syncs the watcher wallet, then reads the wallet's own SQLite file **read-only** with `node:sqlite` (views `v_transactions` and `v_tx_outputs`). It prints one JSON line per received gift: transaction id, height, confirmations, amount and memo.
- [ ] It must never count a gift twice, count change as a gift, or need a key that can spend.
- [ ] Send three more gifts of different sizes. Run the script twice. Both runs must give the same total.

## Step 6. Noir Wallet from a web page

This decides how strong the entry is, because Noir is one of the track's sponsors.

- [ ] Ask Yash to install Noir Wallet from the Chrome Web Store, create a **new** wallet (never import one he uses), and turn on Testnet Mode in Developer Settings. He sends you only its shielded test address.
- [ ] From the donor wallet, send it 0.04 TAZ. This uses your own coins, because the faucet pays only once a day.
- [ ] Make one small page in `zcash-test/page/` on port 4010. Install `@rhea-finance/zcash-wallet-adapter@0.2.13` exactly. Use `NoirZcashWalletAdapter` with `network: 'testnet'`.
- [ ] The page connects, shows the shielded balance, and calls `signAndSendTransaction` with the agency address, `amount: '0.005'`, a memo and `fundingSource: 'shielded'`. Yash approves it in the wallet.
- [ ] `watch.mjs` must find this gift too.

## Step 7. The report

Write `docs/ZCASH_TEST.md` with this table, then half a page at most. Include transaction ids. Leave out viewing keys and wallet files.

| Check | Result | Evidence |
| --- | --- | --- |
| Hidden gift arrives on the current test network | | |
| Watcher reads amount and memo with a view-only key | | |
| Watcher cannot spend | | |
| A stranger sees no sender, receiver or amount | | |
| Script counts gifts correctly, twice in a row | | |
| Noir pays from a web page | | |
| Minutes to first sight, and to 10 confirmations | | |

| Decision | When |
| --- | --- |
| **Go** | Every check passes. |
| **Weak go** | Only Noir fails. The track accepts other wallets, but say clearly what failed. |
| **No-go** | Any of the first five fails, or the day is over. |

End with the three biggest risks you saw. Then **stop**. Do not start building "Private gifts".

## What this is for (background only)

If the answer is go, the planned feature is:

1. A donor sends a hidden gift and gets a private receipt code in the memo.
2. The agency's program sees it with the view-only key and adds it to an encrypted running total on BNB Chain.
3. The total opens only after at least five gifts.
4. Zama proves the agency put at least that total into its aid round, by publishing only yes or no.

This is why amount, memo, no double counting and view-only access matter most.

## Handover

(If you stop for any reason, write here: what is half done, which files, and the exact next step.)
