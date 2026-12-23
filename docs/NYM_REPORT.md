# Nym routing report

This report covers the AEGIS family page, `/family`. The demo family's record opened through real Nym in Chrome on 23 December 2026, in one visit. **The report is not complete:** the [five measured visits](#still-to-measure) have not been run.

| Item | Value |
| --- | --- |
| App | AEGIS, the page at `/family` |
| Runtime | Chrome, Next.js 16.5.3 production build on this computer, `@nymproject/mix-fetch` 3.1.2 |
| Time until the tunnel was ready | 8.9 to 12.4 seconds in Chrome over five separate visits. 34.0 seconds in Node. |
| Failures | One of two visits started at the same moment failed to connect. The page showed its failure message. The cause is not known. |

## 1. Outbound flows

| Flow | Route | Why it is not through Nym |
| --- | --- | --- |
| BNB state, `bsc-testnet.bnbchain.org` | Nym | |
| BNB history, `bsc-prebsc-dataseed.bnbchain.org` | Nym | |
| Zama decryption, `relayer.testnet.zama.org` | Nym | |
| Fee sponsor, `bsc-megafuel-testnet.nodereal.io` | Nym | |
| Page files and saved activity | Direct to the website's host | The page has to load before Nym can start. The host sees a visit, but not which family: the key follows `#` in the link, and browsers never send that part. |
| Nym's directory, `validator.nymtech.net`, and its entry gateway | Direct | They are the way into Nym. They see that this internet address uses Nym. |
| Agency and registrar pages | Direct | Staff use a wallet extension. Encryption runs in a separate worker and downloads a public key of about 50 MB. |
| Ethereum Sepolia server used by Zama's SDK when agencies encrypt | Direct | It is part of the same staff-only encryption step. |

## 2. Source IP

Different address: yes, according to `api.ipify.org`. This was checked in Node. The family page cannot run the same check, because it refuses every host outside its list.

## 3. Bypass check

- **The gate.** The page replaces `fetch` before other code runs. An outside request goes through Nym or throws. If Nym fails, nothing falls back to a normal connection.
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

Chrome was slower. In four visits, single first requests took 5.6 to 27.3 seconds. That is the first request to each service, so it includes setting up the connection. The Zama request there fetched a public file and did not decrypt anything.

## First private decryption through Nym

One visit to `/family?demo`, a production build in Chrome. The figures shown matched the demo family's plan. The page made 36 requests, 30 to BNB and 6 to Zama, and all succeeded through the tunnel. Only Nym's directory was seen answering outside it, seven times.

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

## Still to measure

Five visits through Nym and five without, with medians. This waits, because the page may change first to make it faster. Then build and start the site, and run `node scripts/nym-report.mjs` in `web/`.
