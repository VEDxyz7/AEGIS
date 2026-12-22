# Plan

Complete milestones in order. Use the [quality bar](../AGENTS.md#quality-bar) as the release gate and record actual results in [PROGRESS](PROGRESS.md).

The five local implementation and readiness phases are tracked in [REPORT_1](REPORT_1.md). The BSC deployment, live web app and submission remain separate deliverables. The current [runbook](TESTNET_RUNBOOK.md) covers the local rehearsals and the authorised read-only network check.

| Milestone | Acceptance |
| --- | --- |
| (a) Run baseline tests | Copy the reference with the [baseline command](../AGENTS.md#commands), then install the locked dependencies and run the nine tests in that copy. Record Node/npm versions, actual output, pass count and HCU lines. Label the result local mock. |
| (b) Migrate to FHEVM Solidity 0.14+ | Follow [MIGRATION](MIGRATION.md). Build the working project outside `reference/` and preserve the baseline functional and denial checks, including the [verified funding proof](PRIVACY.md#public-decryption). |
| (c) Implement per-person limits and three agencies | Test encrypted household sizes, person-based offers and funding, the gap formula, all-or-zero funding, actual transfer accounting, three rounds and access denials. Re-measure HCU and set the keeper batch size. See [per-person design](ARCHITECTURE.md#per-person-change). |
| (d) BSC testnet with keeper, 50 families and three agencies | By **28 December 2026**, verify addresses and obtain transaction approval. Run enrolment, lock, funding confirmation, all keeper batches and settlement on chain 97. The main programme uses minimum group 5 and a seeded dataset where each agency covers about half the families. Use a very small second programme to show a held refund reaching the treasury after the [demo sweep delay](ARCHITECTURE.md#sweep-delay). Capture deployment and transaction IDs, matched authorised receipts and the public event trace. |
| (e) Simulate the three policies | Produce a reproducible synthetic comparison at the [calibration targets](DATA.md#synthetic-dataset). Show all three metrics across the assumed overlap-share range and pass contract parity. |
| (f) Web app | By **7 January 2027**, connect the four [screens](PRODUCT.md#users-and-workflow) to BSC testnet and verify each role's full path, session decryption, above-cap offer warning, demo timing label and neutral [refund status](PRODUCT.md#refund-status). |
| (g) Full trial run | Rehearse both live programmes through the web app and the simulation walkthrough. Capture proof for the supported claims and record any rough edges. Fix blockers before submission. |
| (h) README, video, X thread and submission | Verify the [submission package](#submission), review claims and submit on **14 January 2027**. |

## Later stages

**Stage 2.** Grow to about 200 families only after the 50-family, three-agency programme passes end to end on BSC testnet through the web app. Use minimum group 10. Refunds are rarely released for small groups.

**Stage 3.** Start only after Stage 2 and complete these features in order.

1. **Donor report.** Produce a one-page summary of what an agency spent, with no family data.
2. **Encrypted duplicate-ID check.** Prevent a family from enrolling twice and receiving two limits.
3. **Private spending.** Let families pay shops directly in confidential tokens, keeping amounts private by avoiding conversion to public tokens.

**Stage 4.** Consider AI features only if time remains after Stage 3. Features are to be decided. No AI feature may receive decrypted family data or decide who gets paid.

**Feature freeze.** 10 January 2027.

## Submission

The Zama track closes **15 January 2027 at 23:59 UTC**. Deliver the BSC testnet deployment, live web demo, public repo, documentation including README, three-minute video and X thread. Review against use case, confidentiality design, end-to-end function on BSC testnet, UX and mainnet readiness. The brief supplies no published weights.
