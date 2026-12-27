# Nym routing report

This report covers the AEGIS family page, `/family`, [a payment to a shop](#paying-a-shop), the gift check, `/gifts/check`, and a [test of encryption over Nym](#can-the-page-encrypt-over-nym). On 23 December 2026 the demo family's record opened through real Nym in Chrome in 8 of 10 visits, with a median of 52.7 seconds from opening the page. The first visit ever measured took 74.5 seconds. The demo family is family 43, in the main programme. The "before" visit used family 2.

| Item | Value |
| --- | --- |
| App | AEGIS, the page at `/family` |
| Runtime | Chrome, Next.js 16.5.3 production build on this computer, `@nymproject/mix-fetch` 3.1.2 |
| Time until the tunnel was ready | Median 13.9 seconds in the eight of the latest ten Chrome visits that opened, from 11.4 to 31.5. 34.0 seconds in Node. |
| Failures | In the latest ten demo visits, two could not connect, even after the page tried a second route. In the eight before that, one could not connect and one connected but could not open the record. Why Nym does not connect is not known. [All 18 visits](#all-18-demo-visits) |

## 1. Outbound flows

| Flow | Route | Why it is not through Nym |
| --- | --- | --- |
| BNB state, `bsc-testnet.bnbchain.org` | Nym | |
| BNB history, `bsc-prebsc-dataseed.bnbchain.org` | Nym | |
| Zama decryption, `relayer.testnet.zama.org` | Nym | |
| Fee sponsor, `bsc-megafuel-testnet.nodereal.io` | Nym | |
| Page files and saved activity | Direct to the website's host | The page has to load before Nym can start. The host sees a visit, but not which family: the encrypted card follows `#` in the link, and browsers never send that part. |
| Nym's directory, `validator.nymtech.net`, and its entry gateway | Direct | They are the way into Nym. They see that this internet address uses Nym. |
| Gift check: BNB state and Zama decryption | Nym | |
| Public gift result, `/gifts`: BNB state | Direct | It shows only public facts and asks about no single gift. |
| Agency and registrar pages | Direct | Staff use a wallet extension. Encryption runs in a separate worker and downloads a public key of about 50 MB. |
| Ethereum Sepolia server used by Zama's SDK when agencies encrypt | Direct | It is part of the same staff-only encryption step. |

## 2. Source IP

Different address: yes, according to `api.ipify.org`. This was checked in Node. The family page cannot run the same check, because it refuses every host outside its list.

## 3. Bypass check

- **The gate.** The page replaces `fetch` before other code runs. An outside request goes through Nym or throws. If Nym fails, nothing falls back to a normal connection. A repeated read also goes through Nym.
- **The browser rules.** A content security policy allows connections to this site, Nym's directory and secure WebSocket addresses only.
- **Result with real Nym in Chrome, all four throwaway-key visits.** A `fetch` to a host outside the list threw. An `XMLHttpRequest`, a beacon and an image were blocked by the browser. In the visit that counted answers, `validator.nymtech.net` was the only outside host to answer over HTTP without the tunnel. WebSocket connections are not in that count.
- **What this cannot catch.** Nym picks its entry gateway while running, so the rules allow any secure WebSocket address. Browser extensions, the operating system and the page's own host are outside these checks. Nym hides the internet address from the services, not the wallet address inside a request.

## 4. Latency

Five requests each, measured in Node on 23 December 2026 with `node scripts/nym-check.mjs`. All 20 requests through Nym succeeded.

| Flow | Median, Nym | Median, direct |
| --- | ---: | ---: |
| BNB state | 1,031 ms | 165 ms |
| BNB history | 2,945 ms | 444 ms |
| Fee sponsor | 1,002 ms | 211 ms |
| Zama decryption, public proof | 6,521 ms | 3,894 ms |

Chrome was slower. In four earlier visits, single first requests took 5.6 to 27.3 seconds. That is the first request to each service, so it includes setting up the connection. The Zama request there fetched a public file and did not decrypt anything.

### All 18 demo visits

The page now repeats a lost read once and loads itself again once if the connection fails. The first eight visits were made before that, on the same day.

| Result | Eight earlier visits | Ten visits now |
| --- | ---: | ---: |
| Opened first time | 6 | 5 |
| Opened after a repeated read | Not possible then | 2 |
| Opened after a reload | Not possible then | 1 |
| Not opened | 2 | 2 |

Ten visits are too few to say the success rate rose: it was 6 of 8 and is now 8 of 10.

`node scripts/nym-report.mjs --runs 10 --nym-only`, a production build, one visit after another:

| Visit | Result | Connect | Open the record | Total | Dry run |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | After a repeated read | 15.9 s | 61.6 s | 77.5 s | 3.8 s |
| 2 | First time | 31.5 s | 25.4 s | 56.9 s | 2.8 s |
| 3 | First time | 13.4 s | 32.0 s | 45.5 s | 2.3 s |
| 4 | After a repeated read | 11.4 s | 37.0 s | 48.4 s | 2.8 s |
| 5 | After a reload | 11.9 s | 132.6 s | 144.4 s | 3.8 s |
| 6 | First time | 12.9 s | 27.5 s | 40.4 s | 3.3 s |
| 7 | First time | 19.0 s | 40.0 s | 59.0 s | 3.3 s |
| 8 | Not opened | Failed twice | | 155.8 s | |
| 9 | Not opened | Failed twice | | 158.9 s | |
| 10 | First time | 14.5 s | 29.5 s | 43.9 s | 3.3 s |
| Median of the eight that opened | | 13.9 s | 34.5 s | 52.7 s | 3.3 s |

What the page and the Nym library reported:

- **Visits 1 and 4.** Reads to BNB had no answer after 20 seconds (two in visit 1, one in visit 4), so the page asked again and the record opened. The first answers may have been slow rather than lost.
- **Visit 5.** One read to Zama and two to BNB had no answer after 20 seconds. The Zama read failed after 72 seconds with "operation timed out". At 91.9 seconds the tunnel state became `failed` with the reason `exit_silent`. The page loaded itself again and the record opened on the new route. "Connect" is the first connection, and "Open" includes the reload.
- **Visits 8 and 9.** All four connection attempts ended with "operation timed out" while the state was still `connecting`, after about 70 to 85 seconds each. They came one after another, and visit 10 then connected in 14.5 seconds. This looks like a few bad minutes, on Nym's side or on this internet connection. Which one is not known.
- No read reported the "dead idle connection" error that the library's source suggested as a cause. The lost requests seen here were silent ones.
- A family whose connection fails twice waited more than two and a half minutes for the error in visits 8 and 9.

A later fix cleared the card from the address bar a second time. It came after these ten visits and does not affect the demo family, which has no card. One throwaway card then connected on the final build in 13.9 seconds.

### The five measured visits before the page could repeat a read

`node scripts/nym-report.mjs`, a production build on this computer, five visits each way in fresh browser contexts. Medians cover the visits that finished.

| Step | Finished | Median through Nym | Median, normal connection |
| --- | ---: | ---: | ---: |
| Connect to Nym | 4 of 5 | 11.9 s | Not needed |
| Open the record | 4 of 5 with Nym, 5 of 5 without | 37.7 s | 7.9 s |
| Finish the "Get my cash" dry run | 4 of 5 | 3.6 s | Not measured |

| Visit | Connect | Open the record | Dry run | Normal connection |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 10.4 s | 30.9 s | 2.8 s | 7.8 s |
| 2 | 13.9 s | 44.5 s | 2.8 s | 9.3 s |
| 3 | 12.4 s | 26.9 s | 4.3 s | 7.9 s |
| 4 | 11.4 s | 45.1 s | 4.8 s | 7.9 s |
| 5 | Connected, time not kept | Failed | | 6.8 s |

- Each finished visit sent 11 requests through the tunnel, 6 to BNB and 5 to Zama, including the dry run. The wallet showed UAH 12,300 each time.
- Visit 5 connected, then the page said the record could not be opened.
- These visits came before the PIN was added. The demo family does not use a PIN. On the next build, two of three more visits opened, at 52.0 and 48.5 seconds from opening the page. The third could not connect. The time for the "before" visit, counted the same way, was 74.5 seconds.
- On that build, a throwaway card that belongs to no family connected in 18.4 seconds. While the page waited for the PIN it had sent one request to BNB and one to Zama.

## The gift check

`/gifts/check` uses the family page's own gate, tunnel, repeated reads and single reload, from one shared file.

**All three visits over real Nym opened the gift**, on 23 December 2026, after the live round was finished. This was a production build in Chrome on this computer, with the public example receipt on BSC testnet: `node scripts/nym-report.mjs --gift --runs 3`, one visit after another. No transaction was sent.

| Visit | Connect | Open the gift | Total | Repeats, reloads and failures | Requests through Nym | Same reads without Nym |
| ---: | ---: | ---: | ---: | --- | --- | ---: |
| 1 | 8.9 s | 20.2 s | 29.1 s | None | BNB 4, Zama 3 | 6.3 s |
| 2 | 13.4 s | 22.7 s | 36.1 s | None | BNB 4, Zama 3 | 4.3 s |
| 3 | 12.4 s | 32.7 s | 45.2 s | One BNB read repeated after 20 s with no answer. No reload, no failure | BNB 5, Zama 3 | 4.6 s |
| Median | 12.4 s | 22.7 s | 36.1 s | | | 4.6 s |

- **Outside Nym:** only Nym's own directory, in every visit.
- **Without Nym** means from Node, because the page has no way around Nym. The browser's own work is not part of that time.
- **Same answer:** both ways showed the same amount each time. The script compares them and never prints the amount.
- **Nym blocked:** with Nym's directory and entry points cut, a production build loaded itself again once, then showed the error with "Try again". A direct `fetch` threw.

To repeat it, set `NEXT_PUBLIC_EXAMPLE_RECEIPT` and run:

```sh
npm run build && npx next start
node scripts/nym-report.mjs --gift --runs 3
```

## Paying a shop

**All three visits over real Nym prepared a payment**, on 25 December 2026. This was a production build in Chrome on this computer, with the public demo family on BSC testnet: `node scripts/nym-report.mjs --pay --runs 3`, one visit after another. Each visit opened the record, encrypted the shop and the amount, and made the proof. It stopped before signing, so no transaction was sent.

| Visit | Connect | Open the record | Prepare, after "Yes, pay" | Total | Repeats, reloads and failures | Requests through Nym |
| ---: | ---: | ---: | ---: | ---: | --- | --- |
| 1 | 11.4 s | 62.7 s | 24.3 s | 98.4 s | Three reads repeated after 20 s with no answer | BNB 8, Zama 7, Sepolia 5 |
| 2 | 83.8 s | 68.1 s | 17.2 s | 169.2 s | The first route timed out, so the page loaded itself again once. Then four reads repeated | BNB 9, Zama 7, Sepolia 5 |
| 3 | 10.9 s | 55.1 s | 21.7 s | 87.7 s | One BNB read repeated | BNB 7, Zama 7, Sepolia 4 |
| Median | 11.4 s | 62.7 s | 21.7 s | 98.4 s | | |

- **Outside Nym:** only Nym's own directory, in every visit. The browser rules blocked nothing.
- **No visit was free of repeats.** Without the repeated reads and the single reload, none of the three would have finished.
- **Longest freeze:** 3.5 to 3.6 seconds on this computer. A phone was not tested.
- **A real payment:** on 24 December 2026, family 33 paid a shop through this page over real Nym, and later opened its receipt. The time was not measured.

## Can the page encrypt over Nym?

**Go. Yash decided this on 23 December 2026, because a wait of one to three minutes is acceptable.** The first rule was stricter: all three visits encrypt within two minutes of the connection, with nothing outside Nym. Visit 3 missed it by about 30 seconds. All three encrypted and nothing went outside Nym. In visit 3 the first Nym route died, the page loaded itself again, and the result came about 150 seconds after the first connection. Counted from the connection that did the work, every visit took 60 to 64 seconds.

23 December 2026, a production build in Chrome on this computer, `node scripts/nym-report.mjs --encrypt --runs 3`, one visit after another. Each visit encrypted one `euint64` of value 1 for the confidential test token with the demo family's address. No transaction was sent.

| Visit | First connection | Encrypted, from the last connection | From the first connection | Repeats and failures | Longest freeze |
| ---: | ---: | ---: | ---: | --- | ---: |
| 1 | 31.9 s | 61.2 s | 61.2 s | None | 3.64 s |
| 2 | 17.4 s | 64.3 s | 64.3 s | Two BNB reads repeated after 20 s | 3.64 s |
| 3 | 11.9 s | 60.2 s | **About 150 s** | Two BNB reads and one Zama read repeated after 20 s. The Zama read failed after 72 s. The tunnel then reported `exit_silent`, and the page reloaded once | 3.62 s |

The 150 seconds is worked out from the start and end times of the whole run. The script did not print it then, and now it does. One trial visit just before these three encrypted in 62.7 seconds, with nothing repeated.

| Check | Result |
| --- | --- |
| Requests outside Nym | None, except Nym's own directory |
| Blocked by the browser rules | Nothing |
| Requests to Zama | 3 on the final load of each visit, all in the gate's own count |
| Workers | Zama's encryption worker did not start. The library did start one very small worker, 262 characters long, that only adds " world!" to a word to see if workers are possible. It sends nothing. Nym runs its own worker, as on every private page. |
| Freeze | The page could not react for about 3.6 seconds, on this computer. A phone was not tested and may be slower. |

What a family page would need:

- `web({ offloadEncrypt: false })` and `runtime: { singleThread: true }`, so the page does the work itself.
- The two public files from our own site, 33,018 and 4,571,368 bytes. `scripts/save-encryption-files.mjs` checks them.
- **One more service than expected.** Zama's library checks the public key against a contract on Ethereum Sepolia before it encrypts. That server, `ethereum-sepolia-rpc.publicnode.com`, has to be on the gate's list. It took 4 requests, all through Nym.
- The network given as a provider object. With a plain address the library stops waiting for a read after 10 seconds, which is too short for Nym.

**Since then,** private spending was built this way. [Paying a shop](#paying-a-shop) has the results. The weak part is still Nym's reliability.

## Before the page was made faster: the first private decryption through Nym

One visit to `/family?demo`, a production build in Chrome. The figures shown matched the demo family's plan. This is the "before" figure: **74.5 seconds** in total. The page made 36 requests, 30 to BNB and 6 to Zama, and all succeeded through the tunnel. Only Nym's directory was seen answering outside it, seven times.

| Stage | From | To | Seconds |
| --- | ---: | ---: | ---: |
| Load the page and connect to Nym | 0.0 | 8.9 | 8.9 |
| Read the chain, 24 requests | 8.9 | 36.0 | 27.1 |
| First private decryption, 4 Zama requests | 36.0 | 55.9 | 20.0 |
| Read the wallet balance, 4 requests | 55.9 | 60.9 | 4.9 |
| Second private decryption, 2 Zama requests | 60.9 | 67.9 | 7.0 |
| Read the closing time, 2 requests, then show the record | 67.9 | 74.5 | 6.6 |

## Identity between visits

Nym saves its client keys in browser storage without encryption, under a name the page chooses. Reusing the name could link two visits, so each page load uses a new random one. Three separate visits used three different names. The old entries stay in the browser until its site data is cleared.
