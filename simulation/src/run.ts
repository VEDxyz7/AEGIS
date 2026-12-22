import { writeFileSync } from 'node:fs';
import { compare, generate, limitPerPerson, organisations, partialDiagnostics, scenarios, targets, type Model } from './calibration.ts';

const originalSeed = 220226;
const sampleSize = 256;
const seeds = Array.from({ length: sampleSize }, (_, i) => originalSeed + i);
function distribution(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const quantile = (p: number) => {
    const index = (sorted.length - 1) * p;
    const lower = Math.floor(index);
    return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
  };
  return { median: quantile(.5), p05: quantile(.05), p95: quantile(.95) };
}
const lead = scenarios.find(s => s.partialShare === 25 && s.firstShare === 50)!;
const ordered = [lead, ...scenarios.filter(s => s !== lead)];
function cases(model: Model) {
  return ordered.map(assumptions => {
    const sample = seeds.map(seed => {
      const data = generate(seed, assumptions, model);
      return { count: data.partialCount, diagnostic: partialDiagnostics(data), policies: compare(data),
        planned: [...data.first, ...data.second].reduce((sum, offer) => sum + offer.amount, 0) };
    });
    const first = sample[0];
    return { ...assumptions, partialCount: first.count, firstSeedDiagnostic: first.diagnostic,
      planned: distribution(sample.map(x => x.planned)),
      peopleShare: distribution(sample.map(v => v.diagnostic.peopleShare)),
      secondPaymentShare: distribution(sample.map(v => v.diagnostic.secondPaymentShare)),
      policies: first.policies.map(({ policy }, i) => ({ policy,
        aboveLimit: distribution(sample.map(v => v.policies[i].aboveLimit)),
        stillOwed: distribution(sample.map(v => v.policies[i].stillOwed)),
        visibleRecords: distribution(sample.map(v => v.policies[i].visibleRecords)),
      })) };
  });
}
const results = {
  synthetic: true, firstSeed: originalSeed, sampleSize, currency: 'UAH', limitPerPerson, organisations, targets,
  baseline: cases('full-rate'), legacySensitivity: cases('legacy'),
};
writeFileSync(new URL('../results.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
const csv = ['synthetic,model,seed_count,assumed_partial_share_pct,assumed_first_share_pct,partial_families,policy,above_median_uah,above_p05_uah,above_p95_uah,owed_median_uah,owed_p05_uah,owed_p95_uah,visible_records'];
const integer = (n: number) => Math.round(n).toLocaleString('en-US');
const display = (d: ReturnType<typeof distribution>) => d.p05 === d.p95 ? integer(d.median)
  : `${integer(d.median)} [${integer(d.p05)}–${integer(d.p95)}]`;
const rows = (mode: string, caseset: typeof results.baseline) => caseset.map(c => {
  for (const p of c.policies) csv.push([true, mode, sampleSize, c.partialShare, c.firstShare, c.partialCount, p.policy,
    p.aboveLimit.median, p.aboveLimit.p05, p.aboveLimit.p95, p.stillOwed.median, p.stillOwed.p05, p.stillOwed.p95,
    p.visibleRecords.median].join(','));
  return `| ${c.partialShare}% | ${c.firstShare}% | ${c.partialCount} | ${display(c.policies[0].aboveLimit)} | ${display(c.policies[1].stillOwed)} |`;
}).join('\n');
const header = `| Assumed partial share | Assumed first payment as % of cap | Partial families | No check above limit (UAH) | Shared records still owed (UAH) |
| ---: | ---: | ---: | ---: | ---: |`;
const report = `# Synthetic simulation results

## Assumptions

The baseline uses 1,124 synthetic households, 18 fictional organisations and the WFP 2022 rate of **UAH 6,660 per person** for all offers except assumed partial first offers. Overlap households number 79 and have sizes 1–6. Their combined size is 184 or 185 people (1,225,440 or 1,232,100 UAH of second offers), approximating the WFP ratio of 2.35 people per affected household at the full rate. For each seed, sizes start at one and remaining people are assigned by sampling available slots without replacement. Partial membership is independent of size. Other households also use sizes 1–6, fitted to the total planned aid budget at the full rate. Rounding to whole people keeps planned aid and second offers within 0.5% of both targets. WFP supplies the overlap scale and amount, with household sizes and the partial split assumed. [Source and method](DATA.md)

## Baseline results

The lead **25% partial / 50% first paid** scenario leaves a median **UAH ${integer(results.baseline[0].policies[1].stillOwed.median)}** in eligible aid unpaid under shared records. A partial household has a second offer equal to its full cap, so the refused eligible amount is its cap times the unpaid fraction. The scenario medians near UAH 153,000 and UAH 465,000 vary slightly with rounding to 20 and 40 families and the fitted integer sizes. Results show the median [5th–95th percentile] over ${sampleSize} seeds (${seeds[0]}–${seeds.at(-1)}).

${header}
${rows('full-rate', results.baseline)}

“No check” exposes zero earlier records and overspends. “Shared records” has zero overspend and exposes 79 earlier records. AEGIS’s zero above-limit and zero unpaid eligible aid follow from its payment rule and are checked by contract tests. Its zero record exposure follows from the model’s sharing rule, with on-chain decryption denial also tested. These zeros are not empirical findings. [Contract parity](../contracts/test/SimulationParity.test.ts)

## Legacy sensitivity only

The previous model assigned overlap sizes 3–5, non-overlap sizes 1–5 and prorated offers (second offers were about 56% of cap in the original seed). This is a separate assumption. At seed 220226, the old 50% / 25% case refused UAH 616,352 of second offers that all fit in the gap.

${header}
${rows('legacy', results.legacySensitivity)}

[JSON](../simulation/results.json) · [CSV](../simulation/results.csv)
`;
writeFileSync(new URL('../results.csv', import.meta.url), csv.join('\n') + '\n');
writeFileSync(new URL('../../docs/RESULTS.md', import.meta.url), report);
console.log(report);
