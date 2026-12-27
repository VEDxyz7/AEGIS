# Data

Use the WFP *Building Blocks Ukraine Unintended Assistance Overlap Prevention Report*, dated 31 August 2022. The local extract covers 1 May through 31 August 2022 and 18 organisations. It gives aggregate counts and amounts and lists household records, household sizes, per-organisation totals and the full/partial split as unpublished. [Local extract](../reference/data/wfp-ukraine-2022.json) · [WFP report](https://docs.wfp.org/api/documents/WFP-0000146541/download/)

| Report line | Households | UAH | USD |
| --- | ---: | ---: | ---: |
| Assistance uploaded | 1,124,073 | 10,514,612,640 | 337,434,795 |
| Assistance provided | 1,094,647 | 9,285,700,560 | 302,390,638 |
| Assistance prevented | 78,623 | 1,228,912,080 | 35,044,157 |

Use WFP's 2022 rate only in the 2022 simulation. It was UAH 2,220 per person per month for three months, or UAH 6,660 for the period. [Local extract](../reference/data/wfp-ukraine-2022.json)

Use UAH 12,300 per person for three months only in the live demo and its validation fixtures. UNHCR Ukraine introduced that rate in April 2026. The demo uses a prior receipt of UAH 10,800, the earlier rate, and shows a top-up of UAH 1,500. Keep the two rate sets separate. [UNHCR source PDF](https://data.unhcr.org/es/documents/download/123546) · [UNHCR Ukraine rate](https://help.unhcr.org/ukraine/unified-cash-transfer-uct/) · [UNICEF Q2 rate update](https://www.unicef.org/media/183551/file/Ukraine-Humanitarian-Situation-Report-No-61%2CJanuary-June-2026.pdf.pdf#page=8)

## Dollars on the home page

Only Home shows dollars, beside UAH, always with the word “about”. The rate is **44.95 UAH for one dollar**, the National Bank of Ukraine's official rate for 25 December 2026. The values are fixed text, and the site never loads a rate.

| UAH | At 44.95 | On Home |
| ---: | ---: | --- |
| 12,300 | 273.64 | about $273, so that the two parts below add up |
| 10,800 | 240.27 | about $240 |
| 1,500 | 33.37 | about $33 |

Do not convert the simulation, and do not show dollars on any other page. The $35 million on Home is WFP's own figure from the table above, USD 35,044,157.

## Synthetic dataset

- Use a documented seed, stable ordering and fictional organisations. Each offer record has a household ID, organisation, category, currency, amount, start and end. Keep assumed household sizes in the synthetic roster so the same records can be evaluated against per-person limits.
- The 1:1,000 calibration uses 1,124 households, UAH 10,514,613 planned, 79 households with a planned second payment and UAH 1,228,912 of second payments. The second-payment amount comes from WFP's published overlap total. Above-limit money is then measured separately for each policy and scenario.
- Baseline overlap households have sizes 1–6 and total 184 or 185 people, derived from WFP’s second-payment budget at the full standard rate. Use full-rate offers except for assumed partial first payments. Refit the sizes of the other households to the remaining budget at the full rate. The previous proportional-offer model is a labelled sensitivity case.
- Vary the partial share at 0%, 10%, 25% and 50% and the first-payment fraction at 25%, 50% and 75% of the cap. Both are assumptions. Partial membership is assigned before size is drawn. Report the median and 5th–95th percentile for each scenario across 256 seeds. [Synthetic results](RESULTS.md) documents the seed range and generated sizes.

## Policies and measures

| Policy | Payment and visibility model |
| --- | --- |
| No check | Pay every eligible offer in full. Another agency sees zero payment records. |
| Shared records | Pay an eligible offer only if the family has received zero. Count prior payment records viewable by another agency through the modelled duplicate check. |
| AEGIS | Apply the shared-cap formula in [PRODUCT](PRODUCT.md#users-and-workflow). Another agency sees zero family payment records. |

Present all three measures together for each policy. Sum above-limit money per household. Sum eligible money withheld while still below the limit, measured per household as `max(0, min(limit, eligible offers) - actual paid)` where eligible offers means their total. Count distinct payment records visible to at least one other agency. Treat shared-record visibility as a simulation assumption. See [claim rules](PRODUCT.md#claims).

## Contract parity

Share deterministic fixtures between simulator and contract tests. Include the worked gap, uncovered families, per-person sizes and three agencies. Feed the same ordered offers and limits to both implementations, compare each payment and family total, and record the comparison before publishing results. Keep the live demo rate fixture separate from the WFP calibration and results.
