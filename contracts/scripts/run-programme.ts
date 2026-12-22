import { setTimeout as wait } from 'node:timers/promises';
import { Contract, ZeroAddress } from 'ethers';
import { DEFAULT_BATCH, GAS_LIMIT, runKeeper } from './keeper.ts';
import { AGENCY_TEST_BALANCE, UNIT, type Demo } from './programmes.ts';
import { protocol } from './networks.ts';
import { OperatorError, artifact, getFactory } from './runtime.ts';
import { resumeProvisioning } from './provisioning.ts';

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

export async function deploy(ctx, demo: Demo, { closeIn, sweepDelay, cancelDelay = 120 }, record) {
  let asset: string = protocol.cUSDCMock;
  if (ctx.local) {
    const token = await (await getFactory('MockCUSD', ctx.deployer)).deploy(gas);
    record('localMockDeployment', await token.deploymentTransaction().wait());
    asset = await token.getAddress();
  }
  const now = Number(await latestTime(ctx));
  const agencies = await Promise.all(ctx.agencies.map(signer => signer.getAddress()));
  const aegis = await (await getFactory('Aegis', ctx.deployer)).deploy(asset,
    await ctx.registrar.getAddress(), ctx.auditorAddress, ctx.treasuryAddress,
    demo.limit, demo.minGroup, now + closeIn, agencies, sweepDelay, cancelDelay, gas);
  record('deploy', await aegis.deploymentTransaction().wait());
  return aegis.connect(ctx.keeper);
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
    const { encryptedValues: [size, ...coverage], inputProof } = await ctx.encrypt([
      { type: 'euint8', value: BigInt(demo.sizes[i]) },
      ...demo.coverage[i].map(value => ({ type: 'ebool', value })),
    ], at, registrar);
    record('enrol', await (await writer.enrol(ctx.familyAddresses[i], size, coverage, inputProof, gas)).wait());
  }
  if (!(await aegis.locked())) record('lock', await (await writer.lock(gas)).wait());
}

async function requireFundingTime(ctx, aegis) {
  const now = await latestTime(ctx);
  if (await aegis.closesAt() - now < 300n) {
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
    record('localMint', await (await mock.mint(address, amount, gas)).wait());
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
  await resumeProvisioning(`deployments/prepare-${programme}-${agency}.json`, 97n, signer, ctx.provider, steps, record);
}

export async function fund(ctx, aegis, demo: Demo, agency: number, record) {
  const signer = ctx.agencies[agency];
  const address = await signer.getAddress();
  const at = await aegis.getAddress();
  const asset = new Contract(await aegis.token(), ['function setOperator(address,uint48)', 'function isOperator(address,address) view returns (bool)'], signer);
  let info = await aegis.roundOf(agency);
  if (info.status === 0n) {
    await requireFundingTime(ctx, aegis);
    const until = await aegis.closesAt();
    if (!(await asset.isOperator(address, at))) record('setOperator', await (await asset.setOperator(at, until, gas)).wait());
    const { encryptedValues, inputProof } = await ctx.encrypt([{ type: 'euint64', value: demo.rates[agency] }], at, address);
    await requireFundingTime(ctx, aegis);
    record('fund', await (await aegis.connect(signer).fund(encryptedValues[0], inputProof, gas)).wait());
    info = await aegis.roundOf(agency);
  }
  if (info.status === 1n) {
    const { clearValue, proof } = await ctx.fundingProof(info.funded);
    record('confirmFunding', await (await aegis.confirmFunding(agency, clearValue, proof, gas)).wait());
    if (!clearValue) throw new OperatorError('Funding was rejected. Check the agency token balance and retry before closing.');
  }
}

export async function settle(aegis, agency: number, record) {
  const info = await aegis.roundOf(agency);
  if (info.status === 3n) record('settle', await (await aegis.settle(agency, gas)).wait());
  else if (![0n, 4n, 5n].includes(info.status)) throw new OperatorError('Processing is incomplete');
}

export async function sweep(aegis, record) {
  if (!(await aegis.swept())) record('sweep', await (await aegis.sweep(gas)).wait());
}

async function reach(ctx, time: bigint) {
  let now = await latestTime(ctx);
  if (ctx.local && now < time) {
    await ctx.provider.send('evm_setNextBlockTimestamp', [Number(time)]);
    await ctx.provider.send('evm_mine', []);
    return;
  }
  while (now < time) {
    await wait(3000);
    now = await latestTime(ctx);
  }
}

export async function fullProgramme(ctx, demo: Demo, options, hooks = {}) {
  const gasUsed = meter(hooks.onReceipt);
  const { record } = gasUsed;
  const aegis = await deploy(ctx, demo, options, record);
  await hooks.onDeployment?.(await aegis.getAddress());
  await enrol(ctx, aegis, demo, record);
  for (const agency of demo.rates.keys()) {
    await prepare(ctx, aegis, agency, record);
    await fund(ctx, aegis, demo, agency, record);
  }
  for (const agency of demo.rates.keys()) {
    await hooks.beforeKeeper?.(aegis, agency, record);
    await runKeeper(aegis, agency, options.batchSize ?? DEFAULT_BATCH, async receipt => record('process', receipt));
  }
  const closesAt = await aegis.closesAt();
  await reach(ctx, closesAt);
  for (const agency of demo.rates.keys()) await settle(aegis, agency, record);
  await reach(ctx, closesAt + await aegis.sweepDelay());
  await sweep(aegis, record);
  return { aegis, gasByStage: gasUsed.gasByStage };
}
