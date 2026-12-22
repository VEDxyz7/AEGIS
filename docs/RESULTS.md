# Synthetic simulation results

The seeded 1:1,000 WFP Ukraine 2022 simulation uses 1,124 synthetic families and 18 fictional organisations, with UAH 10,514,613 planned and UAH 6,660 per person. The 79 overlapping families and UAH 1,228,912 in planned second payments are calibration inputs taken from WFP’s published totals. Actual above-limit spending in the model depends on the assumed first payments. [Source and method](DATA.md)

Each result shows **above-limit UAH / still owed UAH / earlier records visible to other agencies**. Still owed compares payments with eligible planned aid up to the cap. The shared-records model exposes the earlier payment to the second agency. AEGIS pays the remaining gap for eligible offers.

| Assumed partial share | Assumed first payment | No check | Shared records | AEGIS |
| ---: | ---: | ---: | ---: | ---: |
| 0% | 25% | 1,228,912 / 0 / 0 | 0 / 0 / 79 | 0 / 0 / 0 |
| 0% | 50% | 1,228,912 / 0 / 0 | 0 / 0 / 79 | 0 / 0 / 0 |
| 0% | 75% | 1,228,912 / 0 / 0 | 0 / 0 / 79 | 0 / 0 / 0 |
| 10% | 25% | 1,101,132 / 0 / 0 | 0 / 127,780 / 79 | 0 / 0 / 0 |
| 10% | 50% | 1,115,692 / 0 / 0 | 0 / 113,220 / 79 | 0 / 0 / 0 |
| 10% | 75% | 1,172,302 / 0 / 0 | 0 / 56,610 / 79 | 0 / 0 / 0 |
| 25% | 25% | 905,704 / 0 / 0 | 0 / 323,208 / 79 | 0 / 0 / 0 |
| 25% | 50% | 942,532 / 0 / 0 | 0 / 286,380 / 79 | 0 / 0 / 0 |
| 25% | 75% | 1,085,722 / 0 / 0 | 0 / 143,190 / 79 | 0 / 0 / 0 |
| 50% | 25% | 612,560 / 0 / 0 | 0 / 616,352 / 79 | 0 / 0 / 0 |
| 50% | 50% | 682,792 / 0 / 0 | 0 / 546,120 / 79 | 0 / 0 / 0 |
| 50% | 75% | 955,852 / 0 / 0 | 0 / 273,060 / 79 | 0 / 0 / 0 |

Partial share is the proportion of the 79 overlap families whose first payment was below the limit. First payment is the share of the limit paid to those families. WFP did not publish either input. The generator uses seed 220226, sizes 1–5 (3–5 in the overlap cohort), integer UAH and a fixed planned budget for all scenarios. All scenarios and records are synthetic. [JSON](../simulation/results.json) · [CSV](../simulation/results.csv)
