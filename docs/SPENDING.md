# Private spending — test money only

24 December 2026. Eight fictional shops share one address to hide the shop and amount, reducing clues from shop addresses. **1 test token = 1 UAH; all demo data is synthetic.** Agent 2 has not deployed or paid Shops on testnet.

## Flow and access

For price `A` and shop `s`, the family encrypts `A − 16 + s` base units for `confidentialTransferAndCall`, naming Shops and empty public data. Three transfers occur: payment, change and the token's refund. Returning `s` as change makes the net debit and shop credit **`A − 16`**, independent of the shop. Invalid shops are refunded; insufficient funds pays zero. Every call creates eight parts; payout pays all shops.

| Reader | Can open |
| --- | --- |
| Family | Its tagged receipt, token transfers and balances |
| Shop | Its untagged part of every payment and waiting total; other shops' parts are denied |
| Agencies, auditor, stranger, cash agent | No tagged receipt, change, shop part or waiting total |
| Keeper/public | No private values |

`paymentOf(n)` stores public payer, previous receipt and time, plus the encrypted tagged receipt. Shop parts/totals have no tag; `readPayment(part)` returns the nominal price and `shop: 0`. Decode parts, never totals. Reads fetch fixed groups of 20. Permits name needed contracts, expire after one day, and private values stay in memory. Only `shops open` prints purchase details.

## Costs and limits

Local mock, eight shops; these are not live gas-privacy measurements:

| Action | Representative gas | HCU |
| --- | ---: | ---: |
| Deploy | 2,307,875 | Not measured |
| First payment | about 5,239,600 | 4,441,224 |
| Later payment | about 5,227,860 | 4,441,192 |
| First pay-out | 5,513,389 | 5,984,512 |

The reviewer estimates **3.1M testnet gas per complete payment including proof checking**; the earlier 2.3M omitted that check. All Shops public gas limits/budgets use **4M**. Local writers retain the explicit 16,777,216 cap because the plaintext mock costs more. No automatic gas top-up is sent.

**Fee money:** the card pays its own fee, from native test BNB supplied by the deployer. `shops fees` targets **0.0005 test BNB** for every eligible family, regardless of coverage. **Families 2 and 43 are excluded:** their keys are public. Preview shows the wallet count, top-up total and estimated fees. A 4M limit at 0.1 gwei needs 0.0004 test BNB; increase `--target` if gas prices rise.

Without `--confirm-testnet`, `fees` only reads. With it, the deployer fills deficits, saving each signed transaction **before** broadcast. Resume uses the same hash and never repeats confirmed transfers in that pass. Later runs may refill spent fees. Journals are owner-only and git-ignored in `contracts/fee-journals/`; retain the same roster/target on resume. Wait for the live programme's deployer work to finish before funding fees.
Ordinary `confidentialTransfer` to Shops strands uncredited money: use AndCall and verify addresses. Shops refund in cash; there is no key replacement. Payer, timing and frequency remain public. Collusion, compromised keys/permits and a refusing/upgraded token remain risks. Cash agents see the remaining amount, without a shop-dependent residue. [Full privacy limits](PRIVACY.md#paying-a-shop).

## Live checklist — Yash executes writes

From `contracts/`, with the existing test-only wallet environment and public roster. Never paste keys. The family needs confidential test tokens; check privately. Stop on FAIL.

1. Build and preview the uniform fee pass (read-only):
   ```sh
   npm run build
   npm run shops -- fees --network testnet
   ```
   When the deployer is free and has the quoted total, **Yash only** funds the eligible wallets:
   ```sh
   npm run shops -- fees --network testnet --confirm-testnet
   ```
   The default target is 0.0005; add `--target 0.0007` to both commands if needed. A repeat preview should show no remaining deficits unless wallets have spent fee money.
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
   Expect seven PASS lines, checking transfers, receipt time, untagged credits, refusals and the family's full token balance history. Failures name history, old balance, receipt, transfers, shop parts or refusals without private error text. If only new values fail, it suggests waiting for Zama. Historical balances and receipts try every configured history server. Public servers forget balances after about a day, so `testnet-shops.json` keeps each family's public balance reference from just before the shops started (`openings`, no amounts). `open` prints only this shop's answer. The family pays its own fee; inspect receipts before retrying a lost response.
4. Pay all shops together (**Yash only**), then verify again:
   ```sh
   npm run shops -- pay-out --network testnet --confirm-testnet
   npm run shops -- check --network testnet
   node --env-file-if-exists=.env scripts/verify-shops.ts --network testnet --payment 37 --family 33 --shop 3
   ```
   Expect one `PaidOut`, unchanged receipts and seven PASS lines. Rerun safely: reconcile the pending hash and skip completed payouts. `AEGIS_BSC_LOG_RPC_URL` supplies history in ≤5,000-block chunks from the saved first block; use a server retaining historical balances. One operator must share the same record; separate machines are not coordinated.
