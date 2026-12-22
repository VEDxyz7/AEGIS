# Privacy

[AGENTS.md](../AGENTS.md#privacy-rules) defines the privacy rules for all components. Ciphertext handles are public. Zama access control governs who can decrypt them. Keep plaintext and user decryption signatures within the authorised session. Public UI, telemetry, logs and persistent storage must remain free of decrypted values.

## Access

| Role | Permitted information and actions |
| --- | --- |
| Registrar | Knows the identity, household size and coverage from off-chain enrolment. Enrols and locks. Receives no protocol access to payment plaintext. |
| Agency | Knows its own offer, funding and refund. May decrypt its own total covered people to plan its deposit. Covered family counts and individual sizes, payments, totals and coverage remain confidential. |
| Family | Decrypts its own household size to verify its programme limit, and its own token receipts and cumulative AEGIS total to check payments. |
| Auditor | Decrypts aggregate unspent balance and counts paid in full or reduced for each completed round. Has no family plaintext or privileged authority over transfers. |
| Keeper and public | See wallets, round ordering, cursors, timing, ciphertext handles and the approved funding yes/no. The keeper can use the same public progress functions as any caller. |
| Treasury | Receives and can decrypt its pooled confidential transfer. |

Agencies, the auditor and the public cannot decrypt any household size. The authorised family sees only its own.

## Public decryption

The funding yes/no is the sole approved public decryption. Only after `FHE.checkSignatures` verifies the result for the current funding handle may the clear result drive the round state or its funding event. It activates fully funded rounds and allows an underfunded agency to retry. Deposit amounts, offers, other values used to compute the result and family records retain their access restrictions. Document the purpose and intended audience for each new grant and test denials, including denial of the underlying values when publishing a result.

## Refund status

The first agency to pay normally has zero reduced families and zero unused funding, so no refund is released. A positive unused balance can also be held for privacy. Use the same neutral [agency message](PRODUCT.md#refund-status) for both outcomes. The agency and public views must avoid distinguishing the cause through text, error state or status. The auditor can confirm the aggregate outcome privately.

## Threats and checks

Treat agencies, other families and chain observers as potential snoops. Expect invalid and repeated calls from any public caller. Trust the independent registrar for identity checks and coverage assignment, and the configured token and Zama for transfer and proof behaviour. The [reference tests](../reference/test/Aegis.test.js) exercise the cases below in the local mock only.

| Threat | Reference check and follow-through |
| --- | --- |
| Agency or other wallet opens a family's receipt, balance, total or coverage | The access test exercises denial for several roles and confirms a family can open its own receipt and total. Test own-size access, deny other families, agencies, the auditor and the public, and test agency access to its covered people and denial for covered family counts and other agencies' totals. |
| Observer infers coverage from calls, wallet lists or event shape | The observer test compares event shape within a batch, allowing batch setup logs. Check covered, uncovered and reduced cases across batches and all rounds, then compare testnet traces through the official token. |
| Forged funding proof, short funding or replay | The mock rejects a forged result, tests a one-unit shortfall with no debit and a successful retry, and rejects repeated processing and a second funded round. Check proof replay against current round handles and official-token all-or-zero behaviour on testnet. |
| Agency picks targets or pads coverage to isolate someone | The mock rejects unauthorised or late enrolment. Check duplicate wallet rejection and attempts to enrol or change selection through agency flows. Funding uses one offer for the round. |
| Competing rounds exceed a family limit | The reference interleaves two rounds against a plain model. Use [shared fixtures](DATA.md#contract-parity) with three agencies, household sizes and actual token transfer amounts. |
| Small or lopsided refund leaks a payment, or settlement repeats | The mock checks both refund outcomes, rejects repeated settlement and sweep, and checks the pooled treasury receipt. Verify three-agency thresholds and document inference risk in the demo. |
| Browser shares decrypted data across sessions | Check wrong-account decryption and account switch, disconnect and reload. Inspect storage and telemetry for plaintext. |

## Known limits

- Only payments made through AEGIS count.
- Two wallets for one family get two limits. The registrar must catch duplicate identities off-chain. The contract checks wallets.
- The registrar knows who covers whom and must be independent. Someone with outside knowledge of a family and the agency criteria can still infer coverage.
- An aggregate refund can reveal one payment to an agency that already knows all the others. Thresholds reduce this risk. Small programmes will often have refunds held.
- Converting to public tokens reveals the amount.
