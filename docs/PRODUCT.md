# Product

Multiple aid agencies can owe support to the same family under one shared programme limit. Sending both offers in full can overspend. Rejecting every repeat recipient can withhold support the family still qualifies for. With a $500 limit, A's $350 payment leaves a $150 gap. B offers $250, the family receives $150, and $100 stays reserved for B's refund.

**Pitch.** “Duplicate checks stop the second payment. AEGIS gets it right.”

## Users and workflow

1. An independent registrar applies the agencies' published criteria, checks family identity off-chain and enrols each wallet with an encrypted household size and one encrypted yes/no per agency. The registrar locks the roster before funding.
2. Each agency submits one encrypted per-person offer. The app warns before submitting an above-limit offer. The contract funds at the [capped rate](ARCHITECTURE.md#per-person-change) and collects the full required deposit or zero. Zama's signed yes/no confirms funding.
3. A keeper processes funded rounds in confirmation order and visits every enrolled family in each round. The family receives `min(offer, limit - already received)`, with an encrypted zero when uncovered.
4. After closing, an agency gets one refund if enough covered families were paid in full and enough were reduced. Any held balance goes to the agreed treasury after the sweep delay. If a funding proof stays unavailable past the recovery deadline, anyone can cancel that round and return its deposit. See [settlement mechanics](ARCHITECTURE.md#contract-lifecycle).

| Screen | User and task |
| --- | --- |
| Registrar | Enrol wallets with encrypted inputs, review roster progress and lock |
| Agency | Authorise token funding, submit an offer, track round status and see its own settlement |
| Family | Authorise decryption and view its own receipts and cumulative total |
| Public | View programme, batch and settlement progress using public state |

## Refund status

When no refund is released, display this as a normal settlement status. Keep the cause private as specified in [PRIVACY](PRIVACY.md#refund-status).

> No refund released. Either everything was spent or the amount is held for privacy. The auditor can confirm.

## Demo scope

- Run two programmes on BSC testnet. The main programme goes from enrolment through settlement with 50 families and three fictional agencies. A four-family programme demonstrates a held refund reaching the treasury. Label the shortened sweep delay as demo timing and amounts as **1 test token = 1 UAH** in the app. See the [demo acceptance checks](PLAN.md#plan).
- Run the [WFP-calibrated simulation](DATA.md) off-chain to compare the consequences of three policies.
- Present AEGIS as ready for a regional pilot, with the [known limits](PRIVACY.md#known-limits) stated. Every family goes through every round, so work grows with families × agencies.
- Keep the first release to this scope. National-scale deployment, off-platform payment reconciliation and wallet recovery tooling are out of scope. Keep the four screens usable within the [quality bar](../AGENTS.md#quality-bar).

## Claims

**Main claim.** “Overlap is a proven, multi-million-dollar problem. Today's fix exposes families' records and can cut off people who are still owed money. AEGIS stops the overlap without doing either.”

**Simulation claim.** “In a simulation matched to WFP's published totals, AEGIS stopped the same overlap without showing any agency another's records.” State openly that the overlap size is set from WFP's own figure and that the shared-records policy is the model defined in [DATA](DATA.md#policies-and-measures).

**Rate claim.** “UAH 12,300 for three months is UNHCR's 2026 rate for one person in Ukraine.” Never suggest that UNHCR uses AEGIS or works with us. [Source](DATA.md)

**Size of the problem.** “WFP's report counted about $35 million of double payments prevented by WFP's own system in Ukraine in four months of 2022.” WFP's system prevented them, not AEGIS. [Source](DATA.md)

Use only the claims authorised here in public material. Use the live testnet run as proof of function and the simulation to illustrate impact. The brief and project memory docs take precedence where the reference PDF differs. Never claim real money saved, priority over other systems, adoption by WFP or UNHCR, or that Building Blocks cannot do top-ups. Use fictional agency names in fixtures, screens and public material.
