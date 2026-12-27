# Nym routing report

Encryption hides **how much** a family got. It does not hide **who is asking**. Without Nym, the servers of BNB Chain and Zama would see a family's internet address beside its wallet. So two pages of AEGIS talk to the outside only through Nym's mixnet: the family's page, `/family`, and the check of a gift, `/gifts/check`. If Nym cannot be reached, the pages stop. They have no other way out.

| The four questions | Answer |
| --- | --- |
| [1. Which connection does every request use?](#1-every-outbound-flow) | On the two private pages everything outside our own website goes through Nym, except Nym's own way in |
| [2. Which internet address does a server see?](#2-the-internet-address-a-server-sees) | A different one, from a Nym exit |
| [3. Can anything go around Nym?](#3-the-bypass-check) | Four kinds of attempts were made on the real page. All were stopped |
| [4. What does it cost in time?](#4-times-with-and-without-nym) | Seconds for each request. Connecting mostly takes 10 to 35 seconds, and not every visit connects |

Measured between 23 and 27 December 2026 with `@nymproject/mix-fetch` 3.1.2 and a production build in Chrome, on one laptop.

## 1. Every outbound flow

### Through the mixnet

| Flow | Server |
| --- | --- |
| Family page: read the chain | `bsc-testnet.bnbchain.org` |
| Family page: read older blocks | `bsc-prebsc-dataseed.bnbchain.org` |
| Family page: open the hidden amounts | Zama, `relayer.testnet.zama.org` |
| Get my cash: ask the fee sponsor, then send the signed transfer | `bsc-megafuel-testnet.nodereal.io` |
| Get my cash: look for the result | `bsc-testnet.bnbchain.org` |
| Pay a shop: check Zama's public key before encrypting | `ethereum-sepolia-rpc.publicnode.com` |
| Pay a shop: have the family's proof checked | Zama, `relayer.testnet.zama.org` |
| Pay a shop: send the signed payment, then look for the result | `bsc-testnet.bnbchain.org` |
| Gift check: read the chain | `bsc-testnet.bnbchain.org` |
| Gift check: open the one amount | Zama, `relayer.testnet.zama.org` |

### Over a normal connection, with the reason

| Flow | Why it is not through Nym |
| --- | --- |
| The page itself, its saved public files and Zama's two public encryption files, all from our own website | The page must load before Nym can start. The host sees a visit, but not which family: the encrypted card stands after `#` in the link, and browsers never send that part. Every visit loads the same files, so nobody can tell who is about to pay |
| Nym's directory, `validator.nymtech.net`, and its entry gateway | They are the way into Nym. They see that this internet address uses Nym |
| Home, Activity and `/gifts`: read public facts | They ask about no single family and no single gift |
| Agency and registrar pages | Staff work with a wallet extension, which makes its own connections. Their encryption runs in a separate worker, downloads a public key of about 50 MB and also asks the Ethereum Sepolia server |
| The shop's till, `/shop` | A shop uses its own wallet extension. The till always asks about 20 payments in a row, so the question does not show which one was for this shop |

## 2. The internet address a server sees

An echo service, `api.ipify.org`, was asked twice from the same computer. The last two parts of each address are hidden here.

| Connection | Address that the service saw |
| --- | --- |
| Normal | `49.36.x.x` |
| Through Nym | `185.165.x.x` |

Measured on 27 December 2026 with the same Nym library, in Node. The family page cannot run this check itself, because it refuses every server that is not on its list. `node scripts/nym-check.mjs` in `web/` repeats the comparison and prints only yes or no.

## 3. The bypass check

**The gate.** [`gate.ts`](../web/app/family/gate.ts) replaces the browser's `fetch` before any other code runs. A request to another server goes through Nym or fails. There is no code that falls back to a normal connection.

**The browser's own rules.** A strict content security policy allows only this website, Nym's directory and secure WebSocket connections. The browser enforces it, even if our code had a fault.

**The test on the real page.** `node scripts/nym-report.mjs --probe` opens `/family` over real Nym with a card that belongs to nobody, and then tries to escape:

| Attempt | Result |
| --- | --- |
| `fetch` to a server that is not on the list | Refused by the gate |
| `XMLHttpRequest` | Blocked by the browser |
| Beacon | Blocked by the browser |
| Image from another website | Blocked by the browser |

All attempts were stopped in all four visits on 23 December and in all ten visits on 27 December. Wherever we counted the answers that came over a normal connection, Nym's own directory was the only other server.

**With Nym cut off,** the page loads itself again once, then shows an error and a "Try again" button. A direct `fetch` still fails.

**What this check cannot see.** Nym chooses its entry point while running, so the rules must allow any secure WebSocket address. Browser extensions, the operating system and the website's host are outside the check. Nym hides the internet address, not the wallet address inside a request.

## 4. Times with and without Nym

### Four single requests

Five requests each, one after another, in Node with `node scripts/nym-check.mjs`. All 40 requests through Nym were answered.

| Request | With Nym, 27 December | Without, 27 December | With Nym, 23 December | Without, 23 December |
| --- | ---: | ---: | ---: | ---: |
| BNB Chain, state | 762 ms | 150 ms | 1,031 ms | 165 ms |
| BNB Chain, older blocks | 1,936 ms | 298 ms | 2,945 ms | 444 ms |
| Fee sponsor | 842 ms | 185 ms | 1,002 ms | 211 ms |
| Zama, a public signed answer | 4,218 ms | 2,705 ms | 6,521 ms | 3,894 ms |

The numbers are medians. In Chrome the first request to each service takes longer, 5.6 to 27.3 seconds in four measured visits, because it also sets up the connection.

### Three whole tasks in Chrome

| Task | With Nym, median | Without Nym, median | Visits that worked over Nym |
| --- | ---: | ---: | --- |
| Open the demo family's record | 52.7 s | 7.9 s | 8 of 10 |
| Check one gift | 36.1 s | 4.6 s, from Node | 3 of 3 |
| Prepare a payment to a shop | 98.4 s | Not possible, because the page has no way around Nym | 3 of 3 |

The normal time for a family's record comes from an older page of the site, the Family tab, which is labelled "Normal connection". Times over Nym count from opening the page and include connecting.

### Repeat the measurements

```sh
cd web
node scripts/nym-check.mjs
npm run build && npx next start
node scripts/nym-report.mjs --probe
```

The third line keeps running, so use a second terminal for the last one. With the public demo settings of the hosted site, `--runs 10 --nym-only` opens the demo family, `--gift --runs 3` a gift, and `--pay --runs 3` prepares a payment. None of them sends a transaction or prints an address.

## Every visit, also the failures

### The demo family's record, 23 December

| Visit | Result | Connect | Open the record | Total |
| ---: | --- | ---: | ---: | ---: |
| 1 | After a repeated read | 15.9 s | 61.6 s | 77.5 s |
| 2 | First time | 31.5 s | 25.4 s | 56.9 s |
| 3 | First time | 13.4 s | 32.0 s | 45.5 s |
| 4 | After a repeated read | 11.4 s | 37.0 s | 48.4 s |
| 5 | After a reload | 11.9 s | 132.6 s | 144.4 s |
| 6 | First time | 12.9 s | 27.5 s | 40.4 s |
| 7 | First time | 19.0 s | 40.0 s | 59.0 s |
| 8 | **Not opened** | Failed twice | | 155.8 s |
| 9 | **Not opened** | Failed twice | | 158.9 s |
| 10 | First time | 14.5 s | 29.5 s | 43.9 s |
| Median of the eight that opened | | 13.9 s | 34.5 s | 52.7 s |

- **Visits 8 and 9** ended with "operation timed out" while still connecting, four times in a row. Visit 10 then connected in 14.5 seconds. Whether Nym or this internet connection was the cause is not known.
- **Visit 5** lost its route after 92 seconds. Nym reported `exit_silent`. The page loaded itself again and opened the record on a new route.
- **Visits 1 and 4** had reads without an answer after 20 seconds, so the page asked once more.
- **Eight earlier visits** the same day, before the page could repeat a read or reload itself: six opened and two failed. One could not connect, and one connected but did not open the record.
- **The first visit ever** took 74.5 seconds with 36 requests. The page now asks for several things at once and needs far fewer.

### One gift, 23 December

| Visit | Connect | Open the gift | Total | Same reads without Nym |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 8.9 s | 20.2 s | 29.1 s | 6.3 s |
| 2 | 13.4 s | 22.7 s | 36.1 s | 4.3 s |
| 3, one read repeated | 12.4 s | 32.7 s | 45.2 s | 4.6 s |

Each visit sent 4 or 5 requests to BNB Chain and 3 to Zama. Both ways showed the same amount.

### Paying a shop, 25 December

Each visit opened the demo family's record, encrypted the shop and the amount, and made the proof. It stopped before signing.

| Visit | Connect | Open the record | Prepare the payment | Total | What went wrong on the way |
| ---: | ---: | ---: | ---: | ---: | --- |
| 1 | 11.4 s | 62.7 s | 24.3 s | 98.4 s | Three reads repeated |
| 2 | 83.8 s | 68.1 s | 17.2 s | 169.2 s | The first route timed out, so the page reloaded once. Then four reads repeated |
| 3 | 10.9 s | 55.1 s | 21.7 s | 87.7 s | One read repeated |

No visit was free of repeats. Without them and the single reload, none would have finished. The page freezes for about 3.6 seconds while it encrypts on this laptop.

**One real payment went through.** On 24 December 2026 family 33 paid a shop from this page over real Nym. [The transaction](TESTNET_RESULTS.md#paying-a-shop). Its time was not measured.

### Only connecting, 27 December

Ten visits with a card that belongs to nobody, five on each of two builds. All ten connected, in 9 to 78 seconds. In one of them, two services gave no answer in time. The private pages also connected over real Nym in WebKit 26.5 and in Firefox 153.

## How the pages live with a slow network

- **Repeats.** A read that fails, or stays silent for 20 seconds, is sent once more, always through Nym. A signed transaction is sent exactly once.
- **One new try.** If the connection fails before the record is open, the page loads itself again one time, because only that gives a new route. After a transfer may have been sent, it never does.
- **Encryption on the page itself.** Zama's normal encryption worker would go around the gate. The page encrypts by itself instead, with Zama's files from our own website.
- **A new identity for every visit.** Nym saves its keys in the browser under a name. The page uses a new random name each time, so two visits cannot be linked by it.

## Not tested

- A phone.
- Finishing a shop payment or a cash collection over Nym in WebKit or Firefox.
- More than ten visits in a row. The numbers above are too few for a success rate.
