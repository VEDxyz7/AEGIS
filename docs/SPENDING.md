# Private spending — test money only

24 December 2026. Eight fictional shops share one address to hide the shop and amount, reducing location and health clues from shop addresses. **1 test token = 1 UAH; all demo data is synthetic.** Agent 2 has not deployed or paid Shops on testnet.

## Flow and access

The family encrypts one number for the token and calls `confidentialTransferAndCall` with Shops as recipient and empty public data. Four bits select the shop. Shops credits what the token actually sent, creates a family receipt and eight encrypted shop parts, and updates every total. Seven parts are zero. Unknown shops are refunded; insufficient funds produces zero. `payOut()` transfers to all eight shops. Receipts survive payout.

| Who | Can open | Public facts / limits |
| --- | --- | --- |
| Family | Its own receipt and token transfers | Paying wallet, time, count and receipt links are public |
| Shop | Its own part of every payment and its current total | The selected shop learns the payer; a zero excludes itself |
| Agency, auditor, stranger, other family | None of these private values | No public decryption; agencies do not choose or process purchases |
| Keeper | No private values | Pays every shop together; anyone may do this |

Permits name each needed contract and expire after one day, the pinned SDK's minimum. Private reads stay in memory. Only `shops open`, acting as that shop, prints an amount/selection. Records save public metadata and pending signed transactions, never signing keys or plaintext purchases. Keep pending journals private.

## Cost and limits

Local mock, eight shops (not live gas-privacy evidence):

| Action | Gas observed | HCU |
| --- | ---: | ---: |
| Deploy | 2,203,687 | Not measured |
| First payment | 4,542,245–4,542,281 | 3,787,192 |
| Later payment | 4,530,493–4,530,541 | 3,787,160 |
| First pay-out | 5,513,389 | 5,984,512 |

The reviewer's real-token simulations estimated 2.0M deployment, 2.3M payment and 3.2M payout gas. Work grows with shop count, not payment history. These commands send no automatic gas top-ups.

The read-only sponsor probe for family 33 **declined** selector `0xde642119` with 2,800,000 gas. At 0.1 gwei, its shortfall was **0.00028 test BNB**. Refresh this policy quote and estimate the real transaction. Local zero-fee receipts emulate sponsorship with zero base fee.

**Open loss finding:** ordinary `confidentialTransfer` bypasses the callback and strands money without a receipt/credit. `review/ShopsDirectTransfer.probe.ts` deliberately fails outside the default suite. Contract unchanged; recovery needs a design decision. Use only AndCall and verify recipient/shop addresses. No key replacement or purchase refunds; shops refund in cash.

Two-decimal prices encode as `nominal − 16 + shopNumber` base units: 6–15 millionths below nominal. Decode individual receipts, never aggregates. Payer, timing, frequency and failures remain public. Colluding shops, token operators or compromised permits/endpoints can defeat privacy. The token/protocol are trusted; refused transfers can block payout. Spam grows storage/reading costs, although local payout work stays fixed. This is a prototype, not an anonymity guarantee.

## Live checklist — Yash executes writes

From `contracts/`, with the existing **test-only** environment and public roster. Never paste keys. The family needs confidential test tokens; check privately. Stop on FAIL.

1. Build and probe sponsorship (read-only):
   ```sh
   npm run build
   npm run shops -- sponsor --network testnet --family 33
   ```
   If declined, add test BNB yourself with a margin above a fresh estimate; the probe's 2.8M gas is not a guarantee.
2. Deploy (public transaction; **Yash only**):
   ```sh
   npm run shops -- start --network testnet --confirm-testnet
   npm run shops -- check --network testnet
   ```
   Expect ready, `deployments/testnet-shops.json`, zero payments. Preserve this record and rerun after interruption; the reserved address/hash is reused. Investigate nonce mismatches; never delete the record. Agent 1's website sync reads its public fields.
3. Family 33 pays once through its page; amount/choice stay in that session. **Example: payment 37 to shop 3; substitute actual identifiers.**
   ```sh
   npm run shops -- check --network testnet
   node --env-file-if-exists=.env scripts/verify-shops.ts --network testnet --payment 37 --family 33 --shop 3
   npm run shops -- open --network testnet --payment 37 --shop 3
   ```
   Expect six PASS lines. Outages are FAIL/unverified. `open` shows this shop's receipt or “This payment was not for shop 3.” Unsponsored gas correctly fails the fee-free check. After a lost response, inspect receipts before paying again.
4. Pay every shop together (public transaction; **Yash only**), then check again:
   ```sh
   npm run shops -- pay-out --network testnet --confirm-testnet
   npm run shops -- check --network testnet
   node --env-file-if-exists=.env scripts/verify-shops.ts --network testnet --payment 37 --family 33 --shop 3
   ```
   Expect one `PaidOut`, unchanged receipts. Rerun safely: reconcile the pending hash, skip completed payouts. Missing history stops writes. `AEGIS_BSC_LOG_RPC_URL` supplies history in ≤5,000-block chunks from the saved first block. Use one operator and shared record; separate machines are not coordinated.
