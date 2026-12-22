# Data

Use the WFP *Building Blocks Ukraine Unintended Assistance Overlap Prevention Report*, dated 31 August 2022. The local extract covers 1 May through 31 August 2022 and 18 organisations. It gives aggregate counts and amounts and lists household records, household sizes, per-organisation totals and the full/partial split as unpublished. [Local extract](../reference/data/wfp-ukraine-2022.json) · [WFP report](https://docs.wfp.org/api/documents/WFP-0000146541/download/)

| Report line | Households | UAH | USD |
| --- | ---: | ---: | ---: |
| Assistance uploaded | 1,124,073 | 10,514,612,640 | 337,434,795 |
| Assistance provided | 1,094,647 | 9,285,700,560 | 302,390,638 |
| Assistance prevented | 78,623 | 1,228,912,080 | 35,044,157 |

Use WFP's 2022 rate only in the 2022 simulation. It was UAH 2,220 per person per month for three months, or UAH 6,660 for the period. [Local extract](../reference/data/wfp-ukraine-2022.json)

Use UAH 12,300 per person for three months only in the live demo and its validation fixtures. UNHCR Ukraine introduced that rate in April 2026. The demo uses a prior receipt of UAH 10,800, the earlier rate, and shows a top-up of UAH 1,500. Keep the two rate sets separate. [UNHCR source PDF](https://data.unhcr.org/es/documents/download/123546) · [UNHCR Ukraine rate](https://help.unhcr.org/ukraine/unified-cash-transfer-uct/) · [UNICEF Q2 rate update](https://www.unicef.org/media/183551/file/Ukraine-Humanitarian-Situation-Report-No-61%2CJanuary-June-2026.pdf.pdf#page=8)

## Synthetic dataset

- Use a documented seed, stable ordering and fictional organisations. Each offer record has a household ID, organisation, category, currency, amount, start and end. Keep assumed household sizes in the synthetic roster so the same records can be evaluated against per-person limits.
- Calibrate at 1:1,000 to about 1,124 households, UAH 10,514,613 planned, 79 overlapping households and UAH 1,228,912 overlap. Use integer units, record any rounding, and report the targets alongside achieved totals. Define the calibration overlap as the above-limit money under the no-check policy. Its size is set from WFP's figure.
- Generate non-overlapping and overlapping offers in a stable order. Allocate the overlap budget across the overlapping households and keep the combined planned budget fixed. For full overlap, the prior offer fills the limit. For partial overlap, the later offer includes both a payable gap and excess. Use the same roster, records and ordering for all policies within a scenario.
- Show multiple scenarios from all-full to all-partial overlap, with intermediate shares. Publish the assumed share, household-size distribution, assumed caps, ordering and seed. Treat household counts and budgets as calibration constraints, with the full/partial mix and per-household records as assumptions. Label the dataset, outputs and demo views **synthetic**.

## Policies and measures

| Policy | Payment and visibility model |
| --- | --- |
| No check | Pay every eligible offer in full. Another agency sees zero payment records. |
| Shared records | Pay an eligible offer only if the family has received zero. Count prior payment records viewable by another agency through the modelled duplicate check. |
| AEGIS | Apply the shared-cap formula in [PRODUCT](PRODUCT.md#users-and-workflow). Another agency sees zero family payment records. |

Present all three measures together for each policy. Sum above-limit money per household. Sum eligible money withheld while still below the limit, measured per household as `max(0, min(limit, eligible offers) - actual paid)` where eligible offers means their total. Count distinct payment records visible to at least one other agency. Treat shared-record visibility as a simulation assumption. See [claim rules](PRODUCT.md#claims).

## Contract parity

Share deterministic fixtures between simulator and contract tests. Include the worked gap, uncovered families, per-person sizes and three agencies. Feed the same ordered offers and limits to both implementations, compare each payment and family total, and record the comparison before publishing results. Keep the live demo rate fixture separate from the WFP calibration and results.
