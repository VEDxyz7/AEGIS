import { Contract, ZeroAddress, getAddress, id } from 'ethers';
import { protocol } from './networks.ts';

export function gasComparison(covered: bigint[], uncovered: bigint[]) {
  if (!covered.length || !uncovered.length) return { status: 'insufficient' };
  const range = (items: bigint[]) => [items.reduce((a, b) => a < b ? a : b), items.reduce((a, b) => a > b ? a : b)];
  const c = range(covered), u = range(uncovered);
  const gap = c[0] > u[1] ? c[0] - u[1] : u[0] > c[1] ? u[0] - c[1] : 0n;
  const average = (items: bigint[]) => Number(items.reduce((a, b) => a + b, 0n)) / items.length;
  const sharedGas = uncovered.some(value => covered.includes(value));
  return { status: gap > 0n || !sharedGas ? 'separates' : 'overlaps', coveredRange: c.map(Number), uncoveredRange: u.map(Number),
    separationGas: Number(gap), meanDifferenceGas: average(covered) - average(uncovered) };
}

/** Small programmes compare one family with one family, so only a large gap counts. Later main rounds compare 48. */
export function gasVerdict(programme: string, covered: bigint[], uncovered: bigint[]) {
  const comparison = gasComparison(covered, uncovered);
  if (comparison.status === 'insufficient') return { ok: false, comparison };
  const difference = Math.abs(comparison.meanDifferenceGas!);
  const ok = programme === 'small' ? difference <= 1000 : difference <= 200 && comparison.separationGas === 0;
  return { ok, comparison };
}

/** A refusal must come from the access rules. An outage or an unknown error proves nothing. */
export async function attemptForbidden(open: () => Promise<unknown>): Promise<'refused' | 'opened' | 'unverified'> {
  try { await open(); return 'opened'; }
  catch (error) {
    for (let e = error, depth = 0; e && depth < 5; e = e.cause, depth++) {
      if (e.code === 'NOT_ENTITLED' || /not (?:authorized|allowed|entitled)/i.test(String(e.message))) return 'refused';
    }
    return 'unverified';
  }
}

export async function checkTransferControls(provider) {
  const implementationSlot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
  const address = protocol.cUSDCMock;
  const slot = await provider.getStorage(address, implementationSlot);
  const implementation = getAddress(`0x${slot.slice(-40)}`);
  const bytecode = await provider.getCode(implementation === ZeroAddress ? address : implementation);
  if (bytecode === '0x') throw new Error('Missing wrapper or implementation code');
  const walletViews = ['isFrozen(address)', 'isBlacklisted(address)', 'blacklisted(address)', 'isRestricted(address)'];
  const methods = ['paused()', 'pause()', 'unpause()', ...walletViews,
    'freeze(address)', 'setFrozen(address,bool)', 'blacklist(address)', 'setBlacklist(address,bool)', 'checkTransferRestricted(address,address)'];
  const selectors = methods.filter(signature => bytecode.includes(`63${id(signature).slice(2, 10).toLowerCase()}`));
  const status = new Contract(address, ['function paused() view returns (bool)', ...walletViews.map(x => `function ${x} view returns (bool)`)], provider);
  const paused = await status.paused().catch(() => null);
  return { implementation, selectors, paused, scope: 'Known selectors only. Custom controls, external dependencies and future upgrades remain possible.' };
}
