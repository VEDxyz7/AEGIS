# Synthetic simulation results

## Assumptions

The baseline uses 1,124 synthetic households, 18 fictional organisations and the WFP 2022 rate of **UAH 6,660 per person** for all offers except assumed partial first offers. Overlap households number 79 and have sizes 1–6. Their combined size is 184 or 185 people (1,225,440 or 1,232,100 UAH of second offers), approximating the WFP ratio of 2.35 people per affected household at the full rate. For each seed, sizes start at one and remaining people are assigned by sampling available slots without replacement. Partial membership is independent of size. Other households also use sizes 1–6, fitted to the total planned aid budget at the full rate. Rounding to whole people keeps planned aid and second offers within 0.5% of both targets. WFP supplies the overlap scale and amount, with household sizes and the partial split assumed. [Source and method](DATA.md)

## Baseline results

The lead **25% partial / 50% first paid** scenario leaves a median **UAH 156,510** in eligible aid unpaid under shared records. A partial household has a second offer equal to its full cap, so the refused eligible amount is its cap times the unpaid fraction. The scenario medians near UAH 153,000 and UAH 465,000 vary slightly with rounding to 20 and 40 families and the fitted integer sizes. Results show the median [5th–95th percentile] over 256 seeds (220226–220481).

| Assumed partial share | Assumed first payment as % of cap | Partial families | No check above limit (UAH) | Shared records still owed (UAH) |
| ---: | ---: | ---: | ---: | ---: |
| 25% | 50% | 20 | 1,072,260 [1,052,280–1,092,240] | 156,510 [136,530–173,160] |
| 0% | 25% | 0 | 1,228,770 [1,225,440–1,232,100] | 0 |
| 0% | 50% | 0 | 1,228,770 [1,225,440–1,232,100] | 0 |
| 0% | 75% | 0 | 1,228,770 [1,225,440–1,232,100] | 0 |
| 10% | 25% | 8 | 1,137,195 [1,115,550–1,157,175] | 89,910 [74,925–114,885] |
| 10% | 50% | 8 | 1,168,830 [1,152,180–1,182,150] | 59,940 [49,950–76,590] |
| 10% | 75% | 8 | 1,198,800 [1,190,475–1,207,125] | 29,970 [24,975–38,295] |
| 25% | 25% | 20 | 995,670 [965,700–1,022,310] | 234,765 [204,795–259,740] |
| 25% | 75% | 20 | 1,150,515 [1,140,109–1,162,170] | 78,255 [68,265–86,580] |
| 50% | 25% | 40 | 759,240 [727,189–796,286] | 469,530 [434,565–499,500] |
| 50% | 50% | 40 | 915,750 [894,938–939,893] | 313,020 [289,710–333,000] |
| 50% | 75% | 40 | 1,072,260 [1,060,605–1,085,580] | 156,510 [144,855–166,500] |

“No check” exposes zero earlier records and overspends. “Shared records” has zero overspend and exposes 79 earlier records. AEGIS’s zero above-limit and zero unpaid eligible aid follow from its payment rule and are checked by contract tests. Its zero record exposure follows from the model’s sharing rule, with on-chain decryption denial also tested. These zeros are not empirical findings. [Contract parity](../contracts/test/SimulationParity.test.ts)

## Legacy sensitivity only

The previous model assigned overlap sizes 3–5, non-overlap sizes 1–5 and prorated offers (second offers were about 56% of cap in the original seed). This is a separate assumption. At seed 220226, the old 50% / 25% case refused UAH 616,352 of second offers that all fit in the gap.

| Assumed partial share | Assumed first payment as % of cap | Partial families | No check above limit (UAH) | Shared records still owed (UAH) |
| ---: | ---: | ---: | ---: | ---: |
| 25% | 50% | 20 | 962,512 [939,202–982,492] | 266,400 [246,420–289,710] |
| 0% | 25% | 0 | 1,228,912 | 0 |
| 0% | 50% | 0 | 1,228,912 | 0 |
| 0% | 75% | 0 | 1,228,912 | 0 |
| 10% | 25% | 8 | 1,104,853 [1,091,808–1,117,011] | 124,059 [111,901–137,104] |
| 10% | 50% | 8 | 1,122,352 [1,109,032–1,132,342] | 106,560 [96,570–119,880] |
| 10% | 75% | 8 | 1,175,632 [1,168,972–1,180,627] | 53,280 [48,285–59,940] |
| 25% | 25% | 20 | 918,801 [897,016–937,124] | 310,111 [291,788–331,897] |
| 25% | 75% | 20 | 1,095,712 [1,084,057–1,105,702] | 133,200 [123,210–144,855] |
| 50% | 25% | 40 | 609,642 [586,990–631,799] | 619,271 [597,113–641,923] |
| 50% | 50% | 40 | 696,112 [666,142–719,422] | 532,800 [509,490–562,770] |
| 50% | 75% | 40 | 962,512 [947,527–974,167] | 266,400 [254,745–281,385] |

[JSON](../simulation/results.json) · [CSV](../simulation/results.csv)
