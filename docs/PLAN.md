# Plan

Complete milestones in order. Use the [quality bar](../AGENTS.md#quality-bar) as the release gate and record actual results in [PROGRESS](PROGRESS.md).

The five local implementation and readiness phases are tracked in [REPORT_1](REPORT_1.md). The local web app is implemented. A BSC deployment, a live web run and submission remain separate deliverables. The current [runbook](TESTNET_RUNBOOK.md) covers the local rehearsals and the authorised read-only network check.

| Milestone | Acceptance |
| --- | --- |
| (a) Run baseline tests | Copy the reference with the [baseline command](../AGENTS.md#commands), then install the locked dependencies and run the nine tests in that copy. Record Node/npm versions, actual output, pass count and HCU lines. Label the result local mock. |
| (b) Migrate to FHEVM Solidity 0.14+ | Follow [MIGRATION](MIGRATION.md). Build the working project outside `reference/` and preserve the baseline functional and denial checks, including the [verified funding proof](PRIVACY.md#public-decryption). |
| (c) Implement per-person limits and three agencies | Test encrypted household sizes, person-based offers and funding, the gap formula, all-or-zero funding, actual transfer accounting, three rounds and access denials. Re-measure HCU and set the keeper batch size. See [per-person design](ARCHITECTURE.md#per-person-change). |
| (d) BSC testnet with keeper, 50 families and three agencies | By **28 December 2026**, verify addresses and obtain transaction approval. Run enrolment, lock, funding confirmation, all keeper batches and settlement on chain 97. The main programme uses minimum group 5 and a seeded dataset where each agency covers about half the families. Use a very small second programme to show a held refund reaching the treasury after the [demo sweep delay](ARCHITECTURE.md#sweep-delay). Capture deployment and transaction IDs, matched authorised receipts and the public event trace. |
| (e) Simulate the three policies | Produce a reproducible synthetic comparison at the [calibration targets](DATA.md#synthetic-dataset). Show all three metrics across the assumed overlap-share range and pass contract parity. |
| (f) Web app | By **7 January 2027**, implement the four [specified screens](WEB_APP.md) on BSC testnet and verify each role's full path, session decryption, above-cap warning, demo labels and neutral refund status. |
| (g) Full trial run | Rehearse both live programmes through the web app and the simulation walkthrough. Capture proof for the supported claims and record any rough edges. Fix blockers before submission. |
| (h) README, video, X thread and submission | Verify the [submission package](#submission), review claims and submit on **14 January 2027**. |

## Later stages

Yash agreed this order on 23 December 2026. Technical work comes first, with plain screens and basic buttons only. The 50-family, three-agency programme and the first real cash collection are finished on BSC testnet.

1. **Private gifts.** Commit the checked code, then run six test gifts on testnet.
2. **Plain gift screens.** Show the public result, and let a donor check a receipt over Nym.
3. **Extra features.**
   - **Hidden list.** Several desks enrol families, and `Enrolment.sol` finds a person who is on two lists without telling anyone.
   - **Fair split.** Agencies that helped the same family pay equal parts of its cost. See `AegisFair.sol`.
   - **Donor report.** An agency can open what it spent and how many people it helped, with no family data.
   - **Private spending.** A family pays a shop an exact, hidden amount. First test whether its page can encrypt over Nym.
4. **200 people.** One large run with everything above, using a minimum group of 10. AI features follow only if there is time. No AI feature may receive decrypted family data or decide who gets paid.
5. **Full test.** Every screen with a real MetaMask, then the whole flow from the start.
6. **Polish.** Yash designs the final look himself. The technical rules for `/family` and `/gifts/check` stay as they are.
7. **Finish.** Hosting, README, video, X post and submission. Keep about a week for steps 6 and 7.

## Submission

The Zama track closes **15 January 2027 at 23:59 UTC**. Deliver the BSC testnet deployment, live web demo, public repo, documentation including README, three-minute video and X thread. Review against use case, confidentiality design, end-to-end function on BSC testnet, UX and mainnet readiness. The brief supplies no published weights.
