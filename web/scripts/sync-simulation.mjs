// Copies the simulation's lead case into the website. A hosted build without ../simulation uses the committed copy.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../../simulation/results.json', import.meta.url);
const target = new URL('../app/simulation.json', import.meta.url);
if (existsSync(source)) {
  const results = JSON.parse(readFileSync(source, 'utf8'));
  const lead = results.baseline.find(item => item.partialShare === 25 && item.firstShare === 50);
  if (!lead || lead.policies.length !== 3) throw new Error('The simulation results no longer hold the lead case');
  const text = JSON.stringify({ runs: results.sampleSize, households: results.targets.households, overlapHouseholds: results.targets.overlapHouseholds,
    partialShare: lead.partialShare, firstShare: lead.firstShare, policies: lead.policies }, null, 2) + '\n';
  if (!existsSync(target) || readFileSync(target, 'utf8') !== text) writeFileSync(target, text);
} else if (!existsSync(target)) throw new Error('Simulation numbers are missing');
