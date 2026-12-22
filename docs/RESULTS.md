# Synthetic simulation results

The 1:1,000 WFP Ukraine 2022 model uses 1,124 synthetic families and 18 fictional organisations, with UAH 10,514,613 planned and a UAH 6,660 per-person limit. The 79 overlapping families and UAH 1,228,912 in planned second payments are calibration inputs from WFP. WFP did not publish partial shares, household sizes or household payments. [Source and method](DATA.md)

“No check” exposes no records but overspends. “Shared records” has zero overspend and exposes 79 earlier payment records in each case. AEGIS has zero above-limit aid and zero withheld eligible aid by construction, because it pays the smaller of the offer and the remaining gap. Contract tests check that payment rule against the simulator. Its zero visible records follow from the model’s no-sharing rule, with contract tests separately checking decryption denials. These zeros follow from the model and the tested rule. They are not empirical findings. [Contract parity](../contracts/test/SimulationParity.test.ts) · [Access tests](../contracts/test/PerPerson.test.ts)

## Original seed diagnostic

For each covered family that receives a partial first payment, shared records withholds `min(second offer, family limit − first payment)`. Seed 220226 has 327 people among the 79 overlapping families, with total limits of UAH 2,177,820. In the 50% / 25% case, 40 partial families account for 164 people and UAH 616,352 of second offers. The second offers are about 56.4% of each family’s limit, while the remaining room is 75%. All UAH 616,352 could therefore be paid within the limit. Applying 75% to the WFP second-offer total incorrectly treats it as the sum of family limits. The partial families account for 50.15% of people and second offers, slightly below their 50.63% share of families. Partial status is assigned by position before household sizes are drawn, so it does not select by size.

| Partial households assumed | First payment as % of cap | Partial families | Share of overlap people | Share of second offers (UAH) | Shared records still owed (UAH) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0% | 25% | 0 | 0/327 (0.00%) | 0 (0.00%) | 0 |
| 0% | 50% | 0 | 0/327 (0.00%) | 0 (0.00%) | 0 |
| 0% | 75% | 0 | 0/327 (0.00%) | 0 (0.00%) | 0 |
| 10% | 25% | 8 | 34/327 (10.40%) | 127,780 (10.40%) | 127,780 |
| 10% | 50% | 8 | 34/327 (10.40%) | 127,780 (10.40%) | 113,220 |
| 10% | 75% | 8 | 34/327 (10.40%) | 127,780 (10.40%) | 56,610 |
| 25% | 25% | 20 | 86/327 (26.30%) | 323,208 (26.30%) | 323,208 |
| 25% | 50% | 20 | 86/327 (26.30%) | 323,208 (26.30%) | 286,380 |
| 25% | 75% | 20 | 86/327 (26.30%) | 323,208 (26.30%) | 143,190 |
| 50% | 25% | 40 | 164/327 (50.15%) | 616,352 (50.15%) | 616,352 |
| 50% | 50% | 40 | 164/327 (50.15%) | 616,352 (50.15%) | 546,120 |
| 50% | 75% | 40 | 164/327 (50.15%) | 616,352 (50.15%) | 273,060 |

## Sensitivity across 256 seeds

Seeds 220226–220481 use the same 12 scenarios with independent size draws within each synthetic roster. Counts round to the nearest household. Each varying cell shows **median [5th–95th percentile]**, with linearly interpolated percentiles. “No check” has zero still owed and zero visible records. The fixed metrics above apply to every seed. These intervals describe variation under the stated assumptions.

| Partial households assumed | First payment as % of cap | Partial families | Share of overlap people | Share of second offers | No check above limit (UAH) | Shared records still owed (UAH) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0% | 25% | 0 | 0.00% | 0.00% | 1,228,912 | 0 |
| 0% | 50% | 0 | 0.00% | 0.00% | 1,228,912 | 0 |
| 0% | 75% | 0 | 0.00% | 0.00% | 1,228,912 | 0 |
| 10% | 25% | 8 | 10.09% [9.11%–11.16%] | 10.10% [9.11%–11.16%] | 1,104,853 [1,091,808–1,117,011] | 124,059 [111,901–137,104] |
| 10% | 50% | 8 | 10.09% [9.11%–11.16%] | 10.10% [9.11%–11.16%] | 1,122,352 [1,109,032–1,132,342] | 106,560 [96,570–119,880] |
| 10% | 75% | 8 | 10.09% [9.11%–11.16%] | 10.10% [9.11%–11.16%] | 1,175,632 [1,168,972–1,180,627] | 53,280 [48,285–59,940] |
| 25% | 25% | 20 | 25.23% [23.74%–27.01%] | 25.23% [23.74%–27.01%] | 918,801 [897,016–937,124] | 310,111 [291,788–331,897] |
| 25% | 50% | 20 | 25.23% [23.74%–27.01%] | 25.23% [23.74%–27.01%] | 962,512 [939,202–982,492] | 266,400 [246,420–289,710] |
| 25% | 75% | 20 | 25.23% [23.74%–27.01%] | 25.23% [23.74%–27.01%] | 1,095,712 [1,084,057–1,105,702] | 133,200 [123,210–144,855] |
| 50% | 25% | 40 | 50.39% [48.59%–52.23%] | 50.39% [48.59%–52.24%] | 609,642 [586,990–631,799] | 619,271 [597,113–641,923] |
| 50% | 50% | 40 | 50.39% [48.59%–52.23%] | 50.39% [48.59%–52.24%] | 696,112 [666,142–719,422] | 532,800 [509,490–562,770] |
| 50% | 75% | 40 | 50.39% [48.59%–52.23%] | 50.39% [48.59%–52.24%] | 962,512 [947,527–974,167] | 266,400 [254,745–281,385] |

[JSON](../simulation/results.json) · [CSV](../simulation/results.csv)
