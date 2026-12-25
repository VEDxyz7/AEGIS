import { setTimeout as wait } from 'node:timers/promises';
import { Contract, ZeroAddress } from 'ethers';
import { GAS_LIMIT, runKeeper } from './keeper.ts';
import { AGENCY_TEST_BALANCE, UNIT, type Demo } from './programmes.ts';
import { protocol } from './networks.ts';
import { OperatorError, artifact, getAegis, getFactory } from './runtime.ts';
import { resumeProvisioning } from './provisioning.ts';
import { describeWrite, errorKind, quiet, reflected, relayer, write } from './transactions.ts';

const gas = { gasLimit: GAS_LIMIT };
const wrapperAbi = ['function wrap(address to, uint256 amount) returns (bytes32)'];
const underlyingAbi = ['function mint(address to, uint256 amount)', 'function approve(address spender, uint256 amount) returns (bool)'];
const latestTime = async ctx => BigInt((await ctx.provider.send('eth_getBlockByNumber', ['latest', false])).timestamp);

export function meter(onReceipt = (_stage, _receipt) => {}) {
  const gasByStage: Record<string, bigint> = {};
  return {
    gasByStage,
    record(stage, receipt) {
      gasByStage[stage] = (gasByStage[stage] ?? 0n) + receipt.gasUsed;
      onReceipt(stage, receipt);
    },
  };
}

export async function deploy(ctx, demo: Demo, { closeIn, sweepDelay, cancelDelay = 120 }, record, onSent = (_hash: string) => {}) {
  let asset: string = protocol.cUSDCMock;
  if (ctx.local) {
    const factory = await getFactory('MockCUSD', ctx.deployer);
    asset = (await write({ role: 'DEPLOYER', stage: 'localMockDeployment', signer: ctx.deployer, record,
      send: () => factory.deploy(gas) })).contractAddress;
  }
  const now = Number(await latestTime(ctx));
  const agencies = await Promise.all(ctx.agencies.map(signer => signer.getAddress()));
  const factory = await getFactory('Aegis', ctx.deployer);
  const registrar = await ctx.registrar.getAddress();
  const { contractAddress } = await write({ role: 'DEPLOYER', stage: 'deploy', signer: ctx.deployer, record, onSent,
    send: () => factory.deploy(asset, registrar, ctx.auditorAddress, ctx.treasuryAddress,
      demo.limit, demo.minGroup, now + closeIn, agencies, sweepDelay, cancelDelay, gas) });
  return getAegis(contractAddress, ctx.keeper);
}

export async function enrol(ctx, aegis, demo: Demo, record) {
  const existing = Number(await aegis.householdCount());
  if (existing > demo.sizes.length) throw new OperatorError('Existing roster is longer than the demo');
  for (let i = 0; i < existing; i++) {
    if ((await aegis.households(i)).toLowerCase() !== ctx.familyAddresses[i].toLowerCase()) {
      throw new OperatorError('On-chain roster does not match this programme');
    }
  }
  const at = await aegis.getAddress();
  const registrar = await ctx.registrar.getAddress();
  const writer = aegis.connect(ctx.registrar);
  for (let i = existing; i < demo.sizes.length; i++) {
    const { encryptedValues: [size, ...coverage], inputProof } = await relayer(() => ctx.encrypt([
      { type: 'euint8', value: BigInt(demo.sizes[i]) },
      ...demo.coverage[i].map(value => ({ type: 'ebool', value })),
    ], at, registrar));
    await write({ role: 'REGISTRAR', stage: 'enrol', signer: ctx.registrar, record,
      send: () => writer.enrol(ctx.familyAddresses[i], size, coverage, inputProof, gas),
      landed: async () => await aegis.householdCount() > BigInt(i) });
  }
  if (!(await aegis.locked())) {
    await write({ role: 'REGISTRAR', stage: 'lock', signer: ctx.registrar, record, send: () => writer.lock(gas), landed: () => aegis.locked() });
  }
}

async function requireFundingTime(ctx, aegis) {
  const left = await aegis.closesAt() - await latestTime(ctx);
  if (left <= 0n) {
    throw new OperatorError('Programme closed: its funding deadline has passed. Start a new programme with a new --record path. ' +
      'Rounds already funded can still finish with the keeper, settle and sweep commands.');
  }
  if (left < 300n) {
    throw new OperatorError('Funding stopped: less than five minutes remain before closing. Start a new programme with enough time.');
  }
}

export async function prepare(ctx, aegis, agency: number, record) {
  const signer = ctx.agencies[agency];
  const address = await signer.getAddress();
  // Wrapping is public. Provision the same amount independently of each actual deposit.
  const amount = AGENCY_TEST_BALANCE;
  const asset = await aegis.token();
  if (ctx.local) {
    const mock = new Contract(asset, (await artifact('MockCUSD')).abi, ctx.deployer);
    const previous = await mock.queryFilter(mock.filters.ConfidentialTransfer(ZeroAddress, address));
    if (previous.length) {
      record('localMint', await ctx.provider.getTransactionReceipt(previous[0].transactionHash));
      return;
    }
    await requireFundingTime(ctx, aegis);
    await write({ role: 'DEPLOYER', stage: 'localMint', signer: ctx.deployer, record, send: () => mock.mint(address, amount, gas) });
    return;
  }
  if (asset.toLowerCase() !== protocol.cUSDCMock) throw new OperatorError('Unexpected confidential token');
  const underlying = new Contract(protocol.USDCMock, underlyingAbi, signer);
  const token = new Contract(asset, wrapperAbi, signer);
  const mintLimit = 1_000_000n * UNIT;
  const steps = [];
  for (let left = amount; left > 0n; left -= mintLimit) {
    steps.push({ stage: 'mint', transaction: await underlying.mint.populateTransaction(address, left < mintLimit ? left : mintLimit) });
  }
  steps.push({ stage: 'approve', transaction: await underlying.approve.populateTransaction(asset, amount) },
    { stage: 'wrap', transaction: await token.wrap.populateTransaction(address, amount) });
  const programme = (await aegis.getAddress()).toLowerCase();
  await requireFundingTime(ctx, aegis);
  await resumeProvisioning(`deployments/prepare-${programme}-${agency}.json`, 97n, signer, ctx.provider, steps, record, `AGENCY_${agency + 1}`);
}

/** Pays in, then submits Zama's answer. With `confirm` false it stops after paying in, because only that has a deadline. */
export async function fund(ctx, aegis, demo: Demo, agency: number, record, confirm = true) {
  const signer = ctx.agencies[agency];
  const address = await signer.getAddress();
  const at = await aegis.getAddress();
  const asset = new Contract(await aegis.token(), ['function setOperator(address,uint48)', 'function isOperator(address,address) view returns (bool)'], signer);
  const role = `AGENCY_${agency + 1}`;
  let info = await aegis.roundOf(agency);
  // Keeps what it read, because the next answer can come from a server that lags behind.
  const statusIs = (...statuses: bigint[]) => async () => statuses.includes((info = await aegis.roundOf(agency)).status);
  if (info.status === 0n) {
    await requireFundingTime(ctx, aegis);
    const until = await aegis.closesAt();
    if (!(await asset.isOperator(address, at))) {
      await write({ role, stage: 'setOperator', signer, record, send: () => asset.setOperator(at, until, gas), landed: () => asset.isOperator(address, at) });
    }
    const { encryptedValues, inputProof } = await relayer(() => ctx.encrypt([{ type: 'euint64', value: demo.rates[agency] }], at, address));
    await requireFundingTime(ctx, aegis);
    await write({ role, stage: 'fund', signer, record, closesAt: until,
      send: () => aegis.connect(signer).fund(encryptedValues[0], inputProof, gas), landed: statusIs(1n, 2n) });
  }
  if (confirm && info.status === 1n) {
    const { clearValue, proof } = await relayer(() => ctx.fundingProof(info.funded));
    await write({ role: 'KEEPER', stage: 'confirmFunding', signer: ctx.keeper, record,
      send: () => aegis.confirmFunding(agency, clearValue, proof, gas), landed: statusIs(clearValue ? 2n : 0n) });
    if (!clearValue) throw new OperatorError('Funding was rejected. Check the agency token balance and retry before closing.');
  }
}

export async function settle(aegis, agency: number, record) {
  const info = await aegis.roundOf(agency);
  if (info.status === 3n) {
    await write({ role: 'KEEPER', stage: 'settle', signer: aegis.runner, record, send: () => aegis.settle(agency, gas),
      landed: async () => (await aegis.roundOf(agency)).status === 4n });
  } else if (![0n, 4n, 5n].includes(info.status)) throw new OperatorError('Processing is incomplete');
}

export async function sweep(aegis, record) {
  if (await aegis.swept()) return;
  await write({ role: 'KEEPER', stage: 'sweep', signer: aegis.runner, record, send: () => aegis.sweep(gas), landed: () => aegis.swept() });
}

export async function keep(aegis, agency: number | undefined, batches: number | number[], onBatch) {
  try { await runKeeper(aegis, agency, batches, onBatch); }
  catch (error) { throw await describeWrite(error, 'KEEPER', aegis.runner); }
}

/** Reattach to a saved programme once the node shows every recorded block and no wallet has a transaction in flight. */
async function reattach(ctx, demo: Demo, address: string, sinceBlock = 0) {
  await reflected(ctx.provider, sinceBlock);
  const writers = [ctx.deployer, ctx.registrar, ctx.keeper, ...ctx.agencies];
  await quiet(ctx.provider, await Promise.all(writers.map(signer => signer.getAddress())));
  const aegis = await getAegis(address, ctx.keeper);
  const [cap, minGroup, registrar, ...agencies] = await Promise.all([aegis.cap(), aegis.minGroup(), aegis.registrar(),
    ...demo.rates.map((_, i) => aegis.agencies(i))]);
  const wallets = await Promise.all([ctx.registrar, ...ctx.agencies].map(signer => signer.getAddress()));
  if (cap !== demo.limit || minGroup !== BigInt(demo.minGroup) || [registrar, ...agencies].some((who, i) => who !== wallets[i])) {
    throw new OperatorError('The saved contract does not match this programme or these wallets');
  }
  return aegis;
}

async function reach(ctx, time: bigint) {
  let now = await latestTime(ctx);
  if (ctx.local && now < time) {
    await ctx.provider.send('evm_setNextBlockTimestamp', [Number(time)]);
    await ctx.provider.send('evm_mine', []);
    return;
  }
  if (now < time) console.log(`Waiting about ${Math.ceil(Number(time - now) / 60)} minutes for the next public deadline.`);
  while (now < time) {
    await wait(5000);
    now = await latestTime(ctx).catch(error => { if (errorKind(error) === 'network') return now; throw error; });
  }
}

export async function fullProgramme(ctx, demo: Demo, options, hooks = {}) {
  const gasUsed = meter(hooks.onReceipt);
  const { record } = gasUsed;
  const aegis = options.address ? await reattach(ctx, demo, options.address, options.sinceBlock)
    : await deploy(ctx, demo, options, record, hooks.onSent);
  await hooks.onDeployment?.(await aegis.getAddress());
  await enrol(ctx, aegis, demo, record);
  for (const agency of demo.rates.keys()) {
    // A submitted round already spent its test balance once, so never provision it again.
    if ((await aegis.roundOf(agency)).status === 0n) await prepare(ctx, aegis, agency, record);
    await fund(ctx, aegis, demo, agency, record);
  }
  for (const position of demo.rates.keys()) {
    const agency = Number(await aegis.confirmedRounds(position));
    await hooks.beforeKeeper?.(aegis, agency, record);
    await keep(aegis, agency, options.batchSizes ?? demo.batchSizes, async receipt => record('process', receipt));
  }
  const closesAt = await aegis.closesAt();
  await reach(ctx, closesAt);
  for (const agency of demo.rates.keys()) await settle(aegis, agency, record);
  await reach(ctx, closesAt + await aegis.sweepDelay());
  await sweep(aegis, record);
  return { aegis, gasByStage: gasUsed.gasByStage };
}
