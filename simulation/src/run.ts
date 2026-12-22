import { writeFileSync } from 'node:fs';
import { compare, generate, limitPerPerson, organisations, scenarios, targets } from './calibration.ts';

const seed = 220226;
const results = {
  synthetic: true, seed, currency: 'UAH', limitPerPerson, organisations, targets,
  overlapSource: 'The overlap size is an input taken from WFP’s published total. Second offers are calibrated to it.',
  assumptions: 'Partial share is the assumed percentage of overlap families whose first payment was partial. First share is their assumed first payment as a percentage of the limit.',
  cases: scenarios.map(assumptions => {
    const data = generate(seed, assumptions);
    return { ...assumptions, partialCount: data.partialCount, policies: compare(data) };
  }),
};
writeFileSync(new URL('../results.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
const csv = ['synthetic,seed,assumed_partial_share_pct,assumed_first_share_pct,partial_families,policy,above_limit_uah,still_owed_uah,visible_earlier_records'];
const rows = [];
const summary = policy => `${policy.aboveLimit.toLocaleString('en-US')} / ${policy.stillOwed.toLocaleString('en-US')} / ${policy.visibleRecords}`;
for (const scenario of results.cases) {
  for (const p of scenario.policies) csv.push([true, seed, scenario.partialShare, scenario.firstShare,
    scenario.partialCount, p.policy, p.aboveLimit, p.stillOwed, p.visibleRecords].join(','));
  rows.push(`| ${scenario.partialShare}% | ${scenario.firstShare}% | ${scenario.policies.map(summary).join(' | ')} |`);
}
writeFileSync(new URL('../results.csv', import.meta.url), csv.join('\n') + '\n');
writeFileSync(new URL('../../docs/RESULTS.md', import.meta.url), `# Synthetic simulation results

The seeded 1:1,000 WFP Ukraine 2022 simulation uses 1,124 synthetic families and 18 fictional organisations, with UAH 10,514,613 planned and UAH 6,660 per person. The 79 overlapping families and UAH 1,228,912 in planned second payments are calibration inputs taken from WFP’s published totals. Actual above-limit spending in the model depends on the assumed first payments. [Source and method](DATA.md)

Each result shows **above-limit UAH / still owed UAH / earlier records visible to other agencies**. Still owed compares payments with eligible planned aid up to the cap. The shared-records model exposes the earlier payment to the second agency. AEGIS pays the remaining gap for eligible offers.

| Assumed partial share | Assumed first payment | No check | Shared records | AEGIS |
| ---: | ---: | ---: | ---: | ---: |
${rows.join('\n')}

Partial share is the proportion of the 79 overlap families whose first payment was below the limit. First payment is the share of the limit paid to those families. WFP did not publish either input. The generator uses seed ${seed}, sizes 1–5 (3–5 in the overlap cohort), integer UAH and a fixed planned budget for all scenarios. All scenarios and records are synthetic. [JSON](../simulation/results.json) · [CSV](../simulation/results.csv)
`);
