import { writeFileSync } from 'node:fs';
import { compare, generate, limitPerPerson, organisations, partialDiagnostics, scenarios, targets } from './calibration.ts';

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
const results = {
  synthetic: true, firstSeed: originalSeed, sampleSize, currency: 'UAH', limitPerPerson, organisations, targets,
  overlapSource: 'The overlap size is an input taken from WFP’s published total. Second offers are calibrated to it.',
  assumptions: 'Partial share is the assumed percentage of overlap families whose first payment was partial. First share is their assumed first payment as a percentage of the limit.',
  cases: scenarios.map(assumptions => {
    const sample = seeds.map(seed => {
      const data = generate(seed, assumptions);
      return { count: data.partialCount, diagnostic: partialDiagnostics(data), policies: compare(data) };
    });
    const first = sample[0];
    return { ...assumptions, partialCount: first.count, originalSeed: first.diagnostic,
      peopleShare: distribution(sample.map(v => v.diagnostic.peopleShare)),
      secondPaymentShare: distribution(sample.map(v => v.diagnostic.secondPaymentShare)),
      policies: first.policies.map(({ policy }, i) => ({ policy,
        aboveLimit: distribution(sample.map(v => v.policies[i].aboveLimit)),
        stillOwed: distribution(sample.map(v => v.policies[i].stillOwed)),
        visibleRecords: distribution(sample.map(v => v.policies[i].visibleRecords)),
      })) };
  }),
};
writeFileSync(new URL('../results.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
const fields = ['people_share', 'second_payment_share', 'above_limit_uah', 'still_owed_uah', 'visible_earlier_records'];
const csv = [['synthetic', 'first_seed', 'seed_count', 'assumed_partial_share_pct', 'assumed_first_share_pct', 'partial_families', 'policy',
  ...fields.flatMap(field => ['median', 'p05', 'p95'].map(stat => `${field}_${stat}`))].join(',')];
const diagnosticRows = [];
const sensitivityRows = [];
const integer = (n: number) => Math.round(n).toLocaleString('en-US');
const percent = (n: number) => `${(100 * n).toFixed(2)}%`;
const display = (d: ReturnType<typeof distribution>, format: (n: number) => string) => d.p05 === d.p95
  ? format(d.median) : `${format(d.median)} [${format(d.p05)}–${format(d.p95)}]`;
for (const scenario of results.cases) {
  for (const p of scenario.policies) csv.push([true, originalSeed, sampleSize, scenario.partialShare, scenario.firstShare,
    scenario.partialCount, p.policy, ...[scenario.peopleShare, scenario.secondPaymentShare, p.aboveLimit, p.stillOwed, p.visibleRecords]
      .flatMap(d => [d.median, d.p05, d.p95])].join(','));
  const { originalSeed: a, partialCount: n, peopleShare, secondPaymentShare, policies } = scenario;
  const label = `${scenario.partialShare}% | ${scenario.firstShare}%`;
  diagnosticRows.push(`| ${label} | ${n} | ${a.partialPeople}/${a.people} (${percent(a.peopleShare)}) | ${integer(a.partialSecondPayments)} (${percent(a.secondPaymentShare)}) | ${integer(a.owed)} |`);
  sensitivityRows.push(`| ${label} | ${n} | ${display(peopleShare, percent)} | ${display(secondPaymentShare, percent)} | ${display(policies[0].aboveLimit, integer)} | ${display(policies[1].stillOwed, integer)} |`);
}
writeFileSync(new URL('../results.csv', import.meta.url), csv.join('\n') + '\n');
const report = `# Synthetic simulation results

The 1:1,000 WFP Ukraine 2022 model uses 1,124 synthetic families and 18 fictional organisations, with UAH 10,514,613 planned and a UAH 6,660 per-person limit. The 79 overlapping families and UAH 1,228,912 in planned second payments are calibration inputs from WFP. WFP did not publish partial shares, household sizes or household payments. [Source and method](DATA.md)

“No check” exposes no records but overspends. “Shared records” has zero overspend and exposes 79 earlier payment records in each case. AEGIS has zero above-limit aid and zero withheld eligible aid by construction, because it pays the smaller of the offer and the remaining gap. Contract tests check that payment rule against the simulator. Its zero visible records follow from the model’s no-sharing rule, with contract tests separately checking decryption denials. These zeros follow from the model and the tested rule. They are not empirical findings. [Contract parity](../contracts/test/SimulationParity.test.ts) · [Access tests](../contracts/test/PerPerson.test.ts)

## Original seed diagnostic

For each covered family that receives a partial first payment, shared records withholds \`min(second offer, family limit − first payment)\`. Seed ${originalSeed} has 327 people among the 79 overlapping families, with total limits of UAH 2,177,820. In the 50% / 25% case, 40 partial families account for 164 people and UAH 616,352 of second offers. The second offers are about 56.4% of each family’s limit, while the remaining room is 75%. All UAH 616,352 could therefore be paid within the limit. Applying 75% to the WFP second-offer total incorrectly treats it as the sum of family limits. The partial families account for 50.15% of people and second offers, slightly below their 50.63% share of families. Partial status is assigned by position before household sizes are drawn, so it does not select by size.

| Partial households assumed | First payment as % of cap | Partial families | Share of overlap people | Share of second offers (UAH) | Shared records still owed (UAH) |
| ---: | ---: | ---: | ---: | ---: | ---: |
${diagnosticRows.join('\n')}

## Sensitivity across 256 seeds

Seeds ${seeds[0]}–${seeds.at(-1)} use the same 12 scenarios with independent size draws within each synthetic roster. Counts round to the nearest household. Each varying cell shows **median [5th–95th percentile]**, with linearly interpolated percentiles. “No check” has zero still owed and zero visible records. The fixed metrics above apply to every seed. These intervals describe variation under the stated assumptions.

| Partial households assumed | First payment as % of cap | Partial families | Share of overlap people | Share of second offers | No check above limit (UAH) | Shared records still owed (UAH) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${sensitivityRows.join('\n')}

[JSON](../simulation/results.json) · [CSV](../simulation/results.csv)
`;
writeFileSync(new URL('../../docs/RESULTS.md', import.meta.url), report);
console.log(report);
