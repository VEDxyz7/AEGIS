# Data

Where every number comes from, and what may be said about it.

## The size of the problem

The World Food Programme's *Building Blocks Ukraine Unintended Assistance Overlap Prevention Report* of 31 August 2022 covers 1 May to 31 August 2022 and 18 organisations. It publishes totals only. It does not publish records of families, family sizes, totals of single organisations, or how many families had received only a part. [WFP report](https://docs.wfp.org/api/documents/WFP-0000146541/download/) · [Our extract](../simulation/data/wfp-ukraine-2022.json)

| Line in the report | Households | UAH | USD |
| --- | ---: | ---: | ---: |
| Assistance uploaded | 1,124,073 | 10,514,612,640 | 337,434,795 |
| Assistance provided | 1,094,647 | 9,285,700,560 | 302,390,638 |
| Assistance prevented | 78,623 | 1,228,912,080 | 35,044,157 |

**WFP's own system prevented this overlap, not AEGIS.** The figures show that overlap is real and measured. No agency uses, supports or tested AEGIS.

## Two rates, kept apart

| Rate | For one person | Used in |
| --- | --- | --- |
| WFP, 2022 | UAH 2,220 a month, UAH 6,660 for three months | The simulation only |
| UNHCR Ukraine, since April 2026 | UAH 12,300 for three months, before that UAH 10,800 | The live demo, its tests and the worked example |

Sources: [UNHCR document](https://data.unhcr.org/es/documents/download/123546) · [UNHCR Ukraine, rate](https://help.unhcr.org/ukraine/unified-cash-transfer-uct/) · [UNICEF, second quarter 2026](https://www.unicef.org/media/183551/file/Ukraine-Humanitarian-Situation-Report-No-61%2CJanuary-June-2026.pdf.pdf#page=8)

## Dollars on the home page

On the website only Home shows dollars, beside UAH, always with the word “about”. The rate is **44.95 UAH for one dollar**, the National Bank of Ukraine's official rate for 25 December 2026. The values are fixed text, and the site never loads a rate.

| UAH | At 44.95 | On Home |
| ---: | ---: | --- |
| 12,300 | 273.64 | about $273, so that the two parts below add up |
| 10,800 | 240.27 | about $240 |
| 1,500 | 33.37 | about $33 |

The simulation is never converted. The $35 million on Home is WFP's own figure from the table above, USD 35,044,157.

## The simulation, and what it proves

**In a simulation matched to WFP's published totals, AEGIS stopped the same overlap without showing any agency another's records.** Three things belong to this sentence. The size of the overlap is taken from WFP's own figure, so it is an input and not a finding. "Shared records" is our model of a check that refuses every second payment. It says nothing about what Building Blocks can do. And the zeros for AEGIS follow from its payment rule. The contract tests check that rule, and the simulation does not discover it. [Results](RESULTS.md)

## The made-up families

- Families, organisations and offers are generated from fixed seeds, so every run gives the same result.
- The 1:1,000 calibration uses 1,124 households, UAH 10,514,613 planned, 79 households with a planned second payment and UAH 1,228,912 of second payments. The second-payment amount comes from WFP's published overlap total. Above-limit money is then measured separately for each policy and scenario.
- Families with an overlap have 1 to 6 people, 184 or 185 together, which follows from WFP's amount at the full rate. All offers use the full rate, except the assumed partial first payments. An older model with smaller offers is kept as a comparison and labelled as such.
- How many families had received only a part, and how much, is not published. The simulation therefore tries 0%, 10%, 25% and 50% of families and 25%, 50% and 75% of the limit. Both are assumptions. Every case shows the median and the range from the 5th to the 95th percentile over 256 seeds.

## Policies and measures

| Policy | Payment and visibility model |
| --- | --- |
| No check | Pay every eligible offer in full. Another agency sees zero payment records. |
| Shared records | Pay an eligible offer only if the family has received zero. Count prior payment records viewable by another agency through the modelled duplicate check. |
| AEGIS | Apply the shared-cap formula in [ARCHITECTURE](ARCHITECTURE.md#one-programme-step-by-step). Another agency sees zero family payment records. |

Three numbers are measured for each policy: the money above the limit, the money that a family was still owed (`max(0, min(limit, eligible offers) - actual paid)`), and the payment records that another agency could see.

## Same rule in both places

A test feeds the same offers and limits to the simulation's rule and to the contract, and compares every payment and every family's total. [`SimulationParity.test.ts`](../contracts/test/SimulationParity.test.ts)
