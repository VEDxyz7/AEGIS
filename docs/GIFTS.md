# Private gifts

> Donors give in Zcash, so nobody can see who gave. Each donor can check that their own gift was counted. Everyone can check that families were paid at least the full value of the gifts.

In 2024, Ksenia Karelina received a 12-year sentence after a $51 charity donation. Exchanges, devices or donors' own disclosures can still identify them. [RFE/RL](https://www.ecoi.net/en/document/2113997.html)

**Prototype, unaudited, test coins and a made-up agency.** [Zcash testing passed](ZCASH_TEST.md). The combined Gifts deployment and live proof are **not tested**.

## Flow and access

The donor writes down a receipt code before paying Noir. Its derived address goes in the hidden memo. The view-only auditor shuffles eligible new-round gifts into encrypted batches of at most ten. Eligibility requires ten confirmations and 0.001 TAZ. Closing requires five gifts. Missing/reused memos receive throwaway receipt addresses.

The **made-up demo rate** is 1,000 token base units per zatoshi, or 100,000 test tokens per TAZ, using six token decimals. `finish` notes agency 0's deposit before processing, then its leftover afterward, obtains both ACL consents and confirms Zama's signed `deposit >= leftover + gifts × rate`. Another keeper processing before the deposit note can permanently prevent proof. `Aegis.sol` is unchanged.

| Who | Visibility |
| --- | --- |
| Receipt holder | Their one gift amount. The code stays in-session and on their written copy. |
| Zcash auditor | Amounts, memos and private output-to-receipt journal. Viewing key cannot spend. |
| Agency / AEGIS auditor | Deposit / leftover, respectively, shared with Gifts for comparison. Neither opens individual Gifts records. |
| Public | Count, receipts, timing, rate and signed answer. Total opens only at agency choice after five gifts. |

These are the reasons for the receipt grants, aggregate sharing and two public disclosures. Denial tests and the verifier check them. Family ACLs are unchanged.

## Evidence

Local checks cover recovery, filtering, yes/no answers, receipt derivation and privacy. A failing regression exposed zero-total confirmation replay, fixed with `totalConfirmed`. A local permit-clock regression also passed. Full contract suite: **80 passing (2m)**, including ten command-flow tests. Seven browser stand-in tests and three watcher tests passed. The verifier compares actual token transfers with the aggregates and prints PASS/FAIL. Only `check --receipt` prints a private amount after hidden code entry.

## Step 6 — Yash's commands, unexecuted

Use the existing test-wallet environment. From the project root run these commands.

```sh
cd contracts
npm run build
npm run aegis -- check-network
npm run gifts -- start --network testnet --confirm-testnet
```

Expect `deployments/testnet-gifts.json`, a new four-family programme closing in two days, its Gifts address and Zcash start height. Auditor fees are topped up to 0.002 test BNB. Privately back up the ignored, owner-only `deployments/gifts-journal-<gifts address>.json`. It contains output/receipt links, with no amounts or memos.

After start, Agent 2 sends four fresh TAZ gifts with separate receipt memos. Yash gives twice through Noir. These sends are pending. The seven earlier test gifts will be excluded. Use the tested [Noir configuration](ZCASH_TEST.md).

```sh
# From contracts/, in another terminal
node ../zcash-test/page/serve.mjs
```

Open **http://localhost:4010**. Write down each code and tick its box before preparing payment. After all six gifts have ten confirmations, Yash runs these commands.

```sh
npm run gifts -- count --network testnet --confirm-testnet
npm run gifts -- finish --network testnet --confirm-testnet
npm run gifts -- check --network testnet
node --env-file-if-exists=.env scripts/verify-gifts.ts --network testnet
npm run gifts -- check --network testnet --receipt
```

Expect six gifts, a yes and each receipt's amount. Retry interrupted commands with the same files. Inspect conflicting nonces. Keep other keepers stopped until the deposit note. Optional `finish --open-total --network testnet --confirm-testnet` opens the total with agency consent. Default is off.

## Limits and handover

- The auditor can omit gifts or enter wrong amounts. Receipts reveal that only when donors check. Watcher completeness remains trusted.
- The proof compares values. The agency swaps ZEC for tokens elsewhere; the auditor sets the rate.
- Count, receipt addresses and counting times are public. Shuffle batches and protect the journal.
- Opening the total can expose a final gift to someone knowing all others. A total plus yes gives a spending lower bound. Opening is the agency's choice.
- A second Gifts contract can reuse the same aid round. Everyone can see this on BNB Chain.
- Many countries limit anonymous gifts. A real programme needs a cap and legal advice.

Step 6 is deliberately unexecuted. Next, Yash runs `start` and hands over its public record for the fresh six-gift run. Stop here.
