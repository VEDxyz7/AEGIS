# Zcash tools

The Zcash side of [private gifts](../docs/GIFTS.md): a page on which a donor gives, and a watcher that reads the gifts without being able to spend them. **Zcash's test network only.** Its coins, TAZ, have no value. Never use real ZEC here.

| Path | What it does |
| --- | --- |
| `page/` | The donor's page. Makes a receipt code, connects Noir Wallet and pays a shielded gift. Runs only on `http://localhost:4010` |
| `watch.mjs` | Reads the received gifts from a view-only wallet and prints one line for each |

## Set up

Wallets, keys and the compiled tool stay outside this repository, in `~/aegis-zcash-test/`. The scripts expect that folder.

**1. Build the Zcash command-line tool.** It needs Rust 1.91 or newer. We used 1.95.0.

```sh
mkdir -p ~/aegis-zcash-test && cd ~/aegis-zcash-test
git clone https://github.com/zcash/zcash-devtool && cd zcash-devtool
git checkout 952200c305d68a05402a2ae5b5c628ee76e63194
cargo build --release
```

**2. Make two wallets.** The agency receives. The watcher holds only the agency's viewing key, so it can look but not spend.

```sh
cd ~/aegis-zcash-test && T=./zcash-devtool/target/release/zcash-devtool
echo | $T wallet -w agency init --name agency -i agency.age -n test
umask 077 && $T wallet -w agency list-accounts | sed -n 's/^ *UFVK: //p' > agency.viewkey
$T wallet -w watcher init-fvk --name watcher --fvk "$(cat agency.viewkey)"
```

Never share `agency.age`, `agency.viewkey` or a wallet folder. A viewing key shows every amount and memo.

**3. Install the page's packages,** from the main folder of this repository.

```sh
mkdir -p ~/aegis-zcash-test/page-tools
cp zcash-test/page/package.json zcash-test/page/package-lock.json ~/aegis-zcash-test/page-tools/
npm ci --prefix ~/aegis-zcash-test/page-tools
```

**4. Prepare Noir Wallet** as described in [GIFTS](../docs/GIFTS.md#set-it-up).

## Use

```sh
node zcash-test/page/serve.mjs     # the donor's page
node zcash-test/watch.mjs          # the gifts so far
```

- **The page** shows the receipt code first and asks the donor to write it down. The code never enters the address bar, storage or a log. If the result of a payment is unclear, the page locks the pay button. Look into Noir's activity list before reloading.
- **The watcher** checks the network and that the wallet has no spending key, scans the chain, and opens the wallet's database read-only. It prints a full list each time. Use `outputId` to recognise a gift, and never add two lists together. It stops without a total if the scan is incomplete or a memo is missing.
- **Counting on BNB Chain** is the job of `npm run gifts` in `contracts/`. [Commands](../docs/GIFTS.md#set-it-up)

## Tests

```sh
node --test zcash-test/watch.test.mjs          # 3 tests, no wallet needed
node --test zcash-test/page/standin.test.mjs   # 7 tests in Chrome with a stand-in wallet
```

The second command needs steps 1 to 3 above, and the donor's page running in another terminal.

## Limits

- Noir Wallet's servers can be down, and a new wallet starts about 100 blocks back. Connecting alone does not prove that a payment will work.
- The packages of this test page have known weaknesses, three of them critical in the last audit. Whether they reach the page was not checked. Do not use it as a public service.
