# Private spending — test money only

24 December 2026. Eight fictional shops share one address to hide the shop and amount, reducing clues from shop addresses. **1 test token = 1 UAH; all demo data is synthetic.** Agent 2 has not deployed or paid Shops on testnet.

## Flow and access

For a two-decimal price `A` and shop `s`, the family encrypts `A − 16 + s` base units for the token and calls `confidentialTransferAndCall`, naming Shops and empty public data. Three token transfers occur: payment, change, then the token's empty refund. Shops returns `s` millionths as change. The family's net debit and the shop's credit are **`A − 16`**, independent of the shop. Invalid shops are refunded; insufficient funds pays zero. Every call creates eight encrypted parts. `payOut()` pays all eight together.

| Reader | Can open |
| --- | --- |
| Family | Its tagged receipt, token transfers and balances |
| Shop | Its untagged part of every payment and waiting total; other shops' parts are denied |
| Agencies, auditor, stranger, cash agent | No tagged receipt, change, shop part or waiting total |
| Keeper/public | No private values |

`paymentOf(n)` keeps public payer, previous receipt and `time`, plus the family's encrypted tagged receipt. Shop parts/totals contain no tag; `readPayment(part)` returns the nominal price and `shop: 0`. Decode individual parts, never aggregate totals. Each shop read fetches a fixed group of 20; future, uninitialized handles are excluded from decryption. Permits name only needed contracts, expire in one day (the pinned SDK minimum), and private values stay in memory. Only `shops open` prints purchase details.

## Costs and limits

Local mock, eight shops; these are not live gas-privacy measurements:

| Action | Representative gas | HCU |
| --- | ---: | ---: |
| Deploy | 2,307,875 | Not measured |
| First payment | about 5,239,600 | 4,441,224 |
| Later payment | about 5,227,860 | 4,441,192 |
| First pay-out | 5,513,389 | 5,984,512 |

The reviewer estimates **3.1M testnet gas per complete payment including proof checking**; the earlier 2.3M omitted that check. All Shops public gas limits/budgets and sponsor probes use **4M**. Local writers retain the explicit 16,777,216 cap because the plaintext mock costs more. No automatic gas top-up is sent.

**Sponsor:** the policy pays only for listed families and listed methods. On 24 December 2026 it listed family 10 with `confidentialTransfer` (`0x5bebed7e`), so family 33 with `confidentialTransferAndCall` (`0xde642119`) was refused, as it should be. The accepted request at 4M gas was family 10's and only showed that the gas limit is not a problem. Yash adds family 33 and the new method to the policy before step 1 below. Without the sponsor, the fallback quote was **0.0004 test BNB at 0.1 gwei**. Request fields follow [MegaFuel's API](https://nodereal.readme.io/reference/pm-issponsorable-1). Live sponsorship of a payment to a shop remains unverified. Local zero-fee tests use zero base fee.

Ordinary `confidentialTransfer` to Shops bypasses the callback and strands money without a receipt/credit. This unchanged unsupported-route limit remains; the retired manual review probe was removed, not fixed. Verify recipient/shop addresses. There is no key replacement or purchase refund; shops refund in cash. Payer, timing and frequency remain public. Collusion, token operators or compromised permits/endpoints can defeat privacy. A cash agent learns the remaining amount and may infer aggregate spending, but the returned change removes the shop-dependent residue. A refusing/upgraded token can block transfers. Spam increases storage/reading costs; payout work stays fixed.

## Live checklist — Yash executes writes

From `contracts/`, with the existing test-only wallet environment and public roster. Never paste keys. The family needs confidential test tokens; check privately. Stop on FAIL.

1. Build and query the current policy (read-only):
   ```sh
   npm run build
   npm run shops -- sponsor --network testnet --family 33
   ```
   Resolve a decline before testing fee-free payment. A policy approval is not a transaction receipt.
2. Deploy (**Yash only**), preserving the record:
   ```sh
   npm run shops -- start --network testnet --confirm-testnet
   npm run shops -- check --network testnet
   ```
   Expect ready, `deployments/testnet-shops.json` and zero payments. Rerun after interruption to reuse the reserved address/hash. Investigate nonce mismatches; never delete the record. Agent 1's website sync reads its public fields.
3. Family 33 pays once through its page. **Example: payment 37 to shop 3; replace identifiers with the actual ones.**
   ```sh
   npm run shops -- check --network testnet
   node --env-file-if-exists=.env scripts/verify-shops.ts --network testnet --payment 37 --family 33 --shop 3
   npm run shops -- open --network testnet --payment 37 --shop 3
   ```
   Expect seven PASS lines. The checker compares all three transfers, receipt time, untagged credits, denials and the family's balance. It reconciles an opening balance before Shops deployment with **all subsequent token inflows/outflows**, including later aid and cash, at one checked block. Missing historical balances/logs or decryption outages mean FAIL/unverified. `open` prints this shop's receipt or its negative answer. Unsponsored gas correctly fails the fee-free verdict. Inspect receipts before retrying a payment with a lost wallet response.
4. Pay all shops together (**Yash only**), then verify again:
   ```sh
   npm run shops -- pay-out --network testnet --confirm-testnet
   npm run shops -- check --network testnet
   node --env-file-if-exists=.env scripts/verify-shops.ts --network testnet --payment 37 --family 33 --shop 3
   ```
   Expect one `PaidOut`, unchanged receipts and seven PASS lines. Rerun safely: reconcile the pending hash and skip completed payouts. `AEGIS_BSC_LOG_RPC_URL` supplies history in ≤5,000-block chunks from the saved first block; use a server retaining historical balances. One operator must share the same record; separate machines are not coordinated.
