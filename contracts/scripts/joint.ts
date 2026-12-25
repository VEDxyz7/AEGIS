import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { Contract, VoidSigner, ZeroAddress, ZeroHash, formatEther, formatUnits, getCreateAddress } from 'ethers';
import { privateKeyToAccount } from 'viem/accounts';
import { BSC_CHAIN, LOCAL_CHAIN, bscRpc, connect, localRpc, protocol } from './networks.ts';
import { GAS_LIMIT } from './keeper.ts';
import { DECIMALS, demoId, joint, jointSmall, small, type JointDemo } from './programmes.ts';
import { tagFor } from './idtag.ts';
import { cardStart, deskStart, fundingFor, listKey, walletAt } from './wallets.ts';
import { OperatorError, allowWrites, artifact, getAegis, getFactory, runtime } from './runtime.ts';
import { fund, keep, prepare, settle, sweep } from './run-programme.ts';
import { describe, quiet, reflected, relayer, write } from './transactions.ts';

export const DEVELOPMENT_PHRASE = 'test test test test test test test test test test test junk';
export const LOCAL_ACL = '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D';
const gas = { gasLimit: GAS_LIMIT };
export const loadJoint = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
export function saveJoint(file: string, value) {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  renameSync(temporary, file);
}
function exclusive(file: string) {
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0) throw new OperatorError('Unrecognised joint lock owner');
    try {
      process.kill(pid, 0);
      throw new OperatorError('Another joint command is running');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
      unlinkSync(file);
    }
  }
  writeFileSync(file, String(process.pid), { flag: 'wx', mode: 0o600 });
  return () => unlinkSync(file);
}
/** One lost answer from Zama must not stop a long run. Asking again sends no transaction. */
const patient =
  <A extends any[], R>(ask: (...args: A) => Promise<R>, pause: number) =>
  async (...args: A): Promise<R> => {
    for (let tries = 1; ; tries++) {
      try {
        return await ask(...args);
      } catch (error) {
        if (tries === 3) throw error;
        await wait(pause * tries);
      }
    }
  };
export async function jointRuntime(target: string, approved: boolean) {
  const ctx = await runtime(target, approved, small);
  const pause = ctx.local ? 300 : 5000;
  try {
    const phrase = ctx.local ? DEVELOPMENT_PHRASE : process.env.AEGIS_TEST_MNEMONIC;
    if (!phrase) throw new OperatorError('Load the existing test-wallet environment');
    const derived = (index) => walletAt(phrase, index).connect(ctx.provider);
    const desks = Array.from({ length: 3 }, (_, i) => derived(deskStart + i));
    const auditor = derived(3),
      treasury = derived(4);
    if (
      auditor.address !== ctx.auditorAddress ||
      treasury.address !== ctx.treasuryAddress ||
      derived(0).address !== (await ctx.deployer.getAddress())
    )
      throw new OperatorError('Derived roles differ from the configured test wallets');
    return {
      ...ctx,
      encrypt: patient(ctx.encrypt, pause),
      fundingProof: patient(ctx.fundingProof, pause),
      desks,
      auditor,
      treasury,
      card: (i: number) => derived(cardStart + i),
      listSecret: () => listKey(phrase),
      derived,
    };
  } catch (error) {
    await ctx.close?.();
    ctx.provider.destroy();
    throw error;
  }
}

/** All private reads are contract-scoped and expire after one day, the pinned SDK's minimum. */
export async function jointRead(ctx, signer, items: { handle: string; contract: string }[]): Promise<bigint[]> {
  if (!items.length) return [];
  if (!ctx.local) return (await import('./reader.ts')).reader(bscRpc())(signer, items);
  const transportKeyPair = await ctx.client.generateTransportKeyPair();
  const block = await ctx.provider.getBlock('latest');
  const key = signer.privateKey
    ? signer
    : ctx.derived(Number((await ctx.provider.listAccounts()).findIndex((s) => s.address === signer.address)));
  const result: bigint[] = [];
  for (const contractAddress of [...new Set(items.map((item) => item.contract))]) {
    const contractItems = items.filter((item) => item.contract === contractAddress);
    const signedPermit = await ctx.client.signLegacyDecryptionPermit({
      contractAddresses: [contractAddress],
      startTimestamp: Math.min(block.timestamp, Math.floor(Date.now() / 1000)) - 3,
      durationSeconds: 86_400,
      signerAddress: signer.address,
      signer: privateKeyToAccount(key.privateKey),
      transportKeyPair,
    });
    const opened = await ctx.client.decryptValues({
      encryptedValues: contractItems.map((item) => item.handle),
      contractAddress,
      signedPermit,
      transportKeyPair,
    });
    contractItems.forEach((item, i) => {
      result[items.indexOf(item)] = BigInt(opened[i].value);
    });
  }
  return result;
}
export async function publicJoint(ctx, handles: string[], types: string[]) {
  if (ctx.local) {
    return Promise.all(
      handles.map(async (h, i) =>
        BigInt(
          await (types[i] === 'uint32'
            ? ctx.helpers.decryptPublicUint32({ euint32: h })
            : ctx.helpers.decryptPublicUint64({ euint64: h }))
        )
      )
    );
  }
  const { liveSdk } = await import('./sdk.ts'),
    { AbiCoder } = await import('ethers');
  // The pinned ethers adapter needs a signer-shaped chain reader; this one cannot sign or send.
  const sdk = liveSdk(bscRpc(), new VoidSigner(ZeroAddress, ctx.provider));
  try {
    const r = await sdk.decryption.decryptPublicValues(handles);
    return Array.from(AbiCoder.defaultAbiCoder().decode(types, r.abiEncodedClearValues), BigInt);
  } finally {
    sdk.terminate();
  }
}
export const getEnrolment = async (address: string, signer) =>
  new Contract(address, (await artifact('Enrolment')).abi, signer);
export const jointDemo = (name: string) =>
  name === 'joint'
    ? joint
    : name === 'joint-small'
    ? jointSmall
    : (() => {
        throw new OperatorError('Choose joint-small or joint');
      })();
const now = async (ctx) => BigInt((await ctx.provider.send('eth_getBlockByNumber', ['latest', false])).timestamp);
/** A "no" can come from a server that lags behind, so look again before stopping a run. */
const surely = async (check: () => Promise<boolean>) => {
  for (let tries = 0; tries < 3; tries++) {
    if (await check()) return true;
    await wait(1500);
  }
  return false;
};
const roundWords = ['not funded', 'waiting for Zama', 'paying', 'paid out', 'settled', 'cancelled'];
const reportText = (agency: number, spent: bigint, people: bigint) =>
  `Agency ${agency + 1} report: spent UAH ${Number(formatUnits(spent, DECIMALS)).toLocaleString(
    'en-US'
  )} and helped ${people} people. ` +
  'Zero can also mean that the report is held back for privacy. 1 test token = 1 UAH.';
/** What a contract said in this receipt. A public server can still show the old state just after a transaction. */
const said = (contract, receipt, name: string) =>
  receipt.logs
    .filter((log) => log.address === contract.target)
    .map((log) => contract.interface.parseLog(log))
    .findLast((event) => event?.name === name)!
    .args.toObject();

/** Local mock costs differ from live execution. Public testnet costs come from the small live run. */
const costs = (local: boolean) => ({
  register: local ? 1_000_000n : 650_000n,
  comparison: local ? 300_000n : 125_000n,
  send: local ? 4_000_000n : 1_600_000n,
  pay: local ? 4_000_000n : 1_900_000n, // all three rounds, per card
  confirmation: 500_000n,
  settlement: local ? 7_500_000n : 2_000_000n,
  sweep: local ? 1_000_000n : 500_000n,
});
function comparisonsLeft(demo: JointDemo, comparing = 0, against = 0) {
  return demo.rows.reduce(
    (n, row, i) =>
      i < comparing
        ? n
        : n + demo.rows.slice(i === comparing ? against : 0, i).filter((earlier) => earlier.desk !== row.desk).length,
    0
  );
}
/** Adds 30% and a spare transaction limit later, through fundingFor(). */
export function jointGasBudget(demo: JointDemo, local = true) {
  const rate = costs(local),
    comparisons = comparisonsLeft(demo);
  const gasByRole: Record<string, bigint> = {
    DEPLOYER: 18_000_000n + 3n * 700_000n,
    KEEPER:
      BigInt(comparisons) * rate.comparison +
      BigInt(demo.rows.length) * (rate.send + rate.pay) +
      3n * (rate.confirmation + rate.settlement) +
      rate.sweep,
    // The small testnet run took each agency 1.6 million gas. The local mock costs more.
    AGENCY_1: local ? 12_000_000n : 3_000_000n,
    AGENCY_2: local ? 12_000_000n : 3_000_000n,
    AGENCY_3: local ? 12_000_000n : 3_000_000n,
    DESK_1: 0n,
    DESK_2: 0n,
    DESK_3: 0n,
  };
  for (let d = 0; d < 3; d++)
    gasByRole[`DESK_${d + 1}`] = BigInt(demo.rows.filter((row) => row.desk === d).length) * rate.register + 100_000n;
  return { comparisons, gasByRole };
}
/** What a role must hold before a fresh run. An agency's spare transaction limit is only held and never spent, so it gets no extra 30%. */
export const holdingFor = (role: string, needed: bigint, price: bigint) => role.startsWith('AGENCY')
  ? (needed * 130n / 100n + BigInt(GAS_LIMIT)) * price : fundingFor(needed, price);
function jointDeployerPool(plan, balances, price: bigint) {
  let deficits = 0n, transfers = 0n;
  for (const role of ['KEEPER', 'DESK_1', 'DESK_2', 'DESK_3']) {
    const needed = fundingFor(plan[role], price), balance = balances[role];
    if (balance < needed) { deficits += needed - balance; transfers++; }
  }
  return fundingFor(plan.DEPLOYER, price) + deficits + transfers * 21_000n * price;
}
/** Fresh-run check happens before saving a deadline or sending the first deployment. It transfers nothing. */
async function requireWholeJointFunding(ctx, demo: JointDemo) {
  const plan = jointGasBudget(demo, ctx.local).gasByRole, price = BigInt(await ctx.provider.send('eth_gasPrice', []));
  const roles = publicAddresses(ctx);
  const balances = Object.fromEntries(await Promise.all(Object.entries(roles).map(async ([role, address]) =>
    [role, await ctx.provider.getBalance(address)])));
  const required = jointDeployerPool(plan, balances, price);
  if (balances.DEPLOYER < required) throw new OperatorError(`Deployer is short by ${formatEther(required - balances.DEPLOYER)} test BNB for the whole run (deployments, desks and keeper). No deployment or top-up sent; closing time has not started.`);
  for (const role of ['AGENCY_1', 'AGENCY_2', 'AGENCY_3']) {
    const required = holdingFor(role, plan[role], price);
    if (balances[role] < required) throw new OperatorError(`${role} is short by ${formatEther(required - balances[role])} test BNB for the whole run. Fund that role before starting. No deployment or top-up sent; closing time has not started.`);
  }
}
/** Plan all role transfers before sending any. Progress reduces the target, so an interrupted run never buys the same gas twice. */
async function topUpJointFees(ctx, demo: JointDemo, en, aegis, existing: number, includeKeeper: boolean, send) {
  const rate = costs(ctx.local),
    price = BigInt(await ctx.provider.send('eth_gasPrice', []));
  const planned: { stage: string; to: string; balance: bigint; value: bigint }[] = [];
  const add = async (stage, to, needed: bigint) => {
    if (needed === 0n) return;
    const balance = await ctx.provider.getBalance(to),
      target = fundingFor(needed, price);
    if (balance < target) planned.push({ stage, to, balance, value: target - balance });
  };
  for (const [d, desk] of ctx.desks.entries())
    if (!(await en.finished(desk.address)))
      await add(
        'deskFees',
        desk.address,
        BigInt(demo.rows.slice(existing).filter((row) => row.desk === d).length) * rate.register + 100_000n
      );
  const rounds = await Promise.all([0, 1, 2].map((a) => aegis.roundOf(a)));
  if (includeKeeper) {
    const [comparing, against, sent, swept] = await Promise.all([
      en.comparing(),
      en.against(),
      en.sent(),
      aegis.swept(),
    ]);
    const paymentsLeft = rounds.reduce((n, r) => n + BigInt(demo.rows.length) - r.next, 0n);
    const fixed = rounds.reduce(
      (n, r) =>
        n +
        ([0n, 1n].includes(r.status) ? rate.confirmation : 0n) +
        (![4n, 5n].includes(r.status) ? rate.settlement : 0n),
      swept ? 0n : rate.sweep
    );
    const remaining =
      BigInt(comparisonsLeft(demo, Number(comparing), Number(against))) * rate.comparison +
      (BigInt(demo.rows.length) - sent) * rate.send +
      (paymentsLeft * rate.pay + 2n) / 3n +
      fixed;
    await add('keeperFees', ctx.keeper.address, remaining);
  }
  if (!planned.length) return;
  const localMints = ctx.local ? BigInt(rounds.filter((r) => r.status === 0n).length) * 700_000n : 0n;
  const reserve = fundingFor(localMints, price);
  const required = planned.reduce((n, p) => n + p.value + 21_000n * price, reserve),
    available = await ctx.provider.getBalance(ctx.deployer.address);
  if (available < required)
    throw new OperatorError(
      `Deployer is short by ${formatEther(
        required - available
      )} test BNB for role fees and gas reserve (needs ${formatEther(
        required
      )}). No top-up or enrolment transaction sent.`
    );
  for (const p of planned)
    await send(
      p.stage,
      ctx.deployer,
      () => ctx.deployer.sendTransaction({ to: p.to, value: p.value, gasLimit: 21000, gasPrice: price }),
      async () => (await ctx.provider.getBalance(p.to)) >= p.balance + p.value
    );
}
export async function jointBudget(
  provider,
  demo: JointDemo,
  addresses: Record<string, string>,
  log = console.log,
  local = true
) {
  const price = BigInt(await provider.send('eth_gasPrice', []));
  const plan = jointGasBudget(demo, local).gasByRole, balances = {};
  let total = 0n;
  for (const [role, amount] of Object.entries(plan)) {
    const balance = await provider.getBalance(addresses[role]),
      required = holdingFor(role, amount, price);
    const short = required > balance ? required - balance : 0n;
    total += required;
    balances[role] = balance;
    log(
      `${role} ${addresses[role]}: balance ${formatEther(balance)}, budget ${formatEther(
        required
      )}, short ${formatEther(short)} test BNB`
    );
  }
  const pool = jointDeployerPool(plan, balances, price);
  log(`Before a fresh start, the deployer needs ${formatEther(pool)} test BNB including role top-ups; short ${formatEther(pool > balances.DEPLOYER ? pool - balances.DEPLOYER : 0n)} test BNB. Agencies must separately cover their budgets above.`);
  log(`Conservative total budget: ${formatEther(total)} test BNB at ${price} wei/gas. Read-only.`);
}
function publicAddresses(ctx) {
  return {
    DEPLOYER: ctx.deployer.address,
    KEEPER: ctx.keeper.address,
    ...Object.fromEntries(ctx.agencies.map((s, i) => [`AGENCY_${i + 1}`, s.address])),
    ...Object.fromEntries(ctx.desks.map((s, i) => [`DESK_${i + 1}`, s.address])),
  };
}
async function reach(ctx, time: bigint, log) {
  if (ctx.local && (await now(ctx)) < time) {
    await ctx.provider.send('evm_setNextBlockTimestamp', [Number(time)]);
    await ctx.provider.send('evm_mine', []);
    return;
  }
  if ((await now(ctx)) < time) log('Waiting for the public closing deadline.');
  while ((await now(ctx)) < time) await wait(5000);
}
function validateRecord(state, demo, chain) {
  if (state.chainId !== chain || state.programmeName !== demo.name || state.cards !== demo.rows.length)
    throw new OperatorError('Saved record belongs to another programme or chain');
}

export async function jointCommand(args = process.argv.slice(2), hooks: any = {}) {
  const {
    positionals: [command],
    values,
  } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      programme: { type: 'string', default: 'joint-small' },
      network: { type: 'string', default: 'local' },
      record: { type: 'string' },
      'confirm-testnet': { type: 'boolean', default: false },
      'close-in': { type: 'string' },
      agency: { type: 'string' },
      compare: { type: 'string', default: '50' },
      send: { type: 'string', default: '4' },
      batch: { type: 'string', default: '9' },
    },
  });
  if (!['start', 'enrol', 'pay', 'close', 'report', 'full', 'check', 'budget', 'verify', 'repeats'].includes(command))
    throw new OperatorError('Use joint start, enrol, pay, close, report, full, check or budget or repeats');
  const target = values.network!,
    demo = jointDemo(values.programme!),
    chain = target === 'local' ? 31337 : 97;
  if (!['local', 'testnet'].includes(target)) throw new OperatorError('Only local and testnet are supported');
  const batch = (name, maximum) => {
    const n = Number(values[name]);
    if (!Number.isSafeInteger(n) || n < 1 || n > maximum) throw new OperatorError(`Invalid ${name} batch`);
    return n;
  };
  for (const [name, maximum] of [
    ['compare', 50],
    ['send', 4],
    ['batch', 9],
  ] as const)
    batch(name, maximum);
  const file = values.record ?? `deployments/${target}-${demo.name}.json`;
  const log = hooks.log ?? console.log;
  const readonly = ['check', 'budget', 'verify'].includes(command);
  // Check/public budget may run without loading any private wallet material.
  if (target === 'testnet' && ['check', 'budget'].includes(command)) {
    const provider = connect(bscRpc(), BSC_CHAIN);
    try {
      if (BigInt(await provider.send('eth_chainId', [])) !== BSC_CHAIN) throw new OperatorError('Unexpected chain');
      if (command === 'budget' && !existsSync(file)) {
        const phrase = process.env.AEGIS_TEST_MNEMONIC;
        if (!phrase) throw new OperatorError('Load the existing test-wallet environment for a budget before start');
        const indices = {
          DEPLOYER: 0,
          KEEPER: 2,
          AGENCY_1: 5,
          AGENCY_2: 6,
          AGENCY_3: 7,
          DESK_1: deskStart,
          DESK_2: deskStart + 1,
          DESK_3: deskStart + 2,
        };
        const addresses = Object.fromEntries(
          Object.entries(indices).map(([role, i]) => [role, walletAt(phrase, i).address])
        );
        await jointBudget(provider, demo, addresses, log, false);
        return;
      }
      if (!existsSync(file)) throw new OperatorError('Start this programme before reading its public record');
      const state = loadJoint(file);
      validateRecord(state, demo, chain);
      if (command === 'budget') {
        await jointBudget(provider, demo, state.roles, log, false);
        return;
      }
      return await check({ local: false, provider, keeper: provider }, state, log);
    } finally {
      provider.destroy();
    }
  }
  if (!readonly) allowWrites(target, values['confirm-testnet']);
  const ctx = await jointRuntime(target, readonly || values['confirm-testnet']);
  let unlock;
  try {
    unlock = readonly ? () => {} : exclusive(`${file}.lock`);
  } catch (error) {
    await ctx.close?.();
    ctx.provider.destroy();
    throw error;
  }
  try {
    let state = existsSync(file) ? loadJoint(file) : undefined;
    if (state) validateRecord(state, demo, chain);
    if (command === 'budget') {
      await jointBudget(ctx.provider, demo, publicAddresses(ctx), log);
      return;
    }
    if (command === 'verify') {
      if (!state?.address) throw new OperatorError('Start this programme first');
      const { verifyJoint } = await import('./verify-joint.ts');
      const result = await verifyJoint(ctx, state, demo, { log });
      if (!result.ok) throw new OperatorError('Joint verification failed');
      return result;
    }
    if (command === 'check') {
      if (!state?.address) throw new OperatorError('Start this programme first');
      return await check(ctx, state, log);
    }
    if (!state) {
      if (!['start', 'full'].includes(command)) throw new OperatorError('Run joint start first');
      const closeIn =
        values['close-in'] === undefined ? (demo.name === 'joint' ? 18000 : 7200) : Number(values['close-in']);
      if (!Number.isSafeInteger(closeIn) || closeIn < 2100)
        throw new OperatorError('Closing time must allow at least 35 minutes');
      await requireWholeJointFunding(ctx, demo);
      const startTime = Number(await now(ctx));
      state = {
        chainId: chain,
        programmeName: demo.name,
        cards: demo.rows.length,
        startBlock: await ctx.provider.getBlockNumber(),
        closesAt: startTime + closeIn,
        enrolBy: startTime + closeIn - 1800,
        sweepDelay: 120,
        cancelDelay: 120,
        roles: publicAddresses(ctx),
        transactions: [],
        intents: {},
      };
      saveJoint(file, state);
    }
    const record = (stage, receipt) => {
      hooks.beforeRecord?.(stage, receipt);
      if (!state.transactions.some((tx) => tx.hash === receipt.hash))
        state.transactions.push({
          stage,
          hash: receipt.hash,
          block: receipt.blockNumber,
          gas: String(receipt.gasUsed),
          contractAddress: receipt.contractAddress ?? undefined,
        });
      saveJoint(file, state);
      hooks.afterWrite?.(stage, receipt);
    };
    const send = async (stage, signer, work, landed?) =>
      write({ role: stage, stage, signer, send: work, record, landed });
    await reflected(ctx.provider, Math.max(0, ...state.transactions.map((tx) => tx.block)));
    await quiet(
      ctx.provider,
      [ctx.deployer, ctx.keeper, ctx.auditor, ...ctx.desks, ...ctx.agencies].map((s) => s.address)
    );
    const deployOne = async (name, stage, args) => {
      const count = () => ctx.provider.getTransactionCount(ctx.deployer.address, 'pending');
      let intent = state.intents[stage];
      if (!intent) {
        // A server that lags behind would name a nonce that an earlier deployment used, and so that contract's address.
        const used = Math.max(-1, ...Object.values<any>(state.intents).map((earlier) => earlier.nonce));
        let nonce = 0;
        await reflected(ctx.provider, 0, async () => (nonce = await count()) > used);
        intent = state.intents[stage] = { nonce, address: getCreateAddress({ from: ctx.deployer.address, nonce }) };
        saveJoint(file, state);
      }
      let there = false;
      const deployed = async () => (there = (await ctx.provider.getCode(intent.address)) !== '0x');
      const started = Date.now();
      while (!(await deployed()) && (await count()) !== intent.nonce) {
        if (Date.now() - started > 30_000)
          throw new OperatorError('Deployment nonce differs. Inspect the reserved public address before retrying');
        await wait(1000);
      }
      if (!there) {
        const factory = await getFactory(name, ctx.deployer);
        // With this nonce the contract can only land at the reserved address, and never twice.
        await send(stage, ctx.deployer, () => factory.deploy(...args, { ...gas, nonce: intent.nonce }), deployed);
      }
      return intent.address;
    };
    if (['start', 'full'].includes(command)) {
      state.asset = ctx.local ? await deployOne('MockCUSD', 'localMockDeployment', []) : protocol.cUSDCMock;
      saveJoint(file, state);
      state.enrolment = await deployOne('Enrolment', 'enrolmentDeploy', [
        ctx.desks.map((s) => s.address),
        3,
        Math.max(...[0, 1, 2].map((d) => demo.rows.filter((r) => r.desk === d).length)),
        state.enrolBy,
      ]);
      saveJoint(file, state);
      state.address = await deployOne('AegisFair', 'deploy', [
        state.asset,
        state.enrolment,
        ctx.auditorAddress,
        ctx.treasuryAddress,
        demo.limit,
        demo.minGroup,
        state.closesAt,
        ctx.agencies.map((s) => s.address),
        state.sweepDelay,
        state.cancelDelay,
      ]);
      saveJoint(file, state);
      const en = await getEnrolment(state.enrolment, ctx.deployer);
      if ((await en.programme()) === ZeroAddress)
        await send(
          'setProgramme',
          ctx.deployer,
          () => en.setProgramme(state.address, gas),
          async () => (await en.programme()) === state.address
        );
      else if ((await en.programme()) !== state.address)
        throw new OperatorError('Enrolment names a different programme');
      await topUpJointFees(
        ctx,
        demo,
        en,
        await getAegis(state.address, ctx.keeper, 'AegisFair'),
        Number(await en.entryCount()),
        false,
        send
      );
      log(`Programme ${state.address}; enrolment ${state.enrolment}. Test tokens only.`);
      if (command === 'start') return state;
    }
    if (!state?.address || !state.enrolment) throw new OperatorError('Start this programme first');
    const en = await getEnrolment(state.enrolment, ctx.keeper),
      aegis = await getAegis(state.address, ctx.keeper, 'AegisFair');
    if (
      (await aegis.registrar()) !== state.enrolment ||
      (await aegis.cap()) !== demo.limit ||
      (await aegis.minGroup()) !== BigInt(demo.minGroup) ||
      (await aegis.closesAt()) !== BigInt(state.closesAt)
    )
      throw new OperatorError('Saved programme configuration differs');
    if (
      (await aegis.token()).toLowerCase() !== state.asset.toLowerCase() ||
      (await en.enrolBy()) !== BigInt(state.enrolBy)
    )
      throw new OperatorError('Saved token or enrolment configuration differs');
    for (let i = 0; i < 3; i++)
      if ((await aegis.agencies(i)) !== ctx.agencies[i].address || (await en.desks(i)) !== ctx.desks[i].address)
        throw new OperatorError('Saved programme roles differ');
    if (['enrol', 'full'].includes(command)) {
      const existing = Number(await en.entryCount());
      if (existing > demo.rows.length) throw new OperatorError('Unexpected card count');
      for (let i = 0; i < existing; i++) {
        const e = await en.entryOf(i);
        if (e.wallet !== ctx.card(i).address || e.desk !== BigInt(demo.rows[i].desk + 1))
          throw new OperatorError('Existing card order differs');
      }
      await topUpJointFees(ctx, demo, en, aegis, existing, true, send);
      // Fill ten-card batches per desk, but register in the original public row order.
      // Ciphertexts and reusable proofs remain in memory and are regenerated on resume.
      const encrypted = new Map<number, any>();
      for (let i = existing; i < demo.rows.length; i++) {
        if ((await now(ctx)) >= BigInt(state.enrolBy))
          throw new OperatorError('Enrolment deadline passed. Start a new programme with more time');
        const d = demo.rows[i].desk;
        if (!encrypted.has(i)) {
          const indexes = Array.from({ length: demo.rows.length - i }, (_, j) => i + j)
            .filter((j) => demo.rows[j].desk === d)
            .slice(0, 10);
          const secret = ctx.listSecret();
          const input = await relayer(() =>
            ctx.encrypt(
              indexes.flatMap((j) => {
                const row = demo.rows[j];
                return [
                  { type: 'euint64', value: tagFor(secret, demoId(row.person)) },
                  { type: 'euint8', value: BigInt(row.size) },
                  { type: 'euint8', value: BigInt(row.cover.reduce((bits, yes, a) => bits + (yes ? 1 << a : 0), 0)) },
                ];
              }),
              state.enrolment,
              ctx.desks[d].address
            )
          );
          indexes.forEach((j, k) =>
            encrypted.set(j, { handles: input.encryptedValues.slice(k * 3, k * 3 + 3), proof: input.inputProof })
          );
        }
        const e = encrypted.get(i);
        await send(
          'register',
          ctx.desks[d],
          () => en.connect(ctx.desks[d]).register(ctx.card(i).address, ...e.handles, e.proof, gas),
          async () => (await en.entryCount()) > BigInt(i)
        );
        encrypted.delete(i);
        log(`Cards left: ${demo.rows.length - i - 1}`);
      }
      for (const desk of ctx.desks)
        if (!(await en.finished(desk.address)))
          await send(
            'finishDesk',
            desk,
            () => en.connect(desk).finish(gas),
            () => en.finished(desk.address)
          );
      const enoughTime = async () => {
        if (!(await aegis.locked()) && (await now(ctx)) >= BigInt(state.enrolBy))
          throw new OperatorError(
            'Enrolment must finish at least 30 minutes before closing. This run missed its enrolment deadline'
          );
      };
      // Every card is registered here. Each next step comes from the last receipt, never from a second look at the chain.
      const total = BigInt(demo.rows.length),
        compareBatch = batch('compare', 50),
        sendBatch = batch('send', 4);
      let [comparing, against] = await Promise.all([en.comparing(), en.against()]);
      while (comparing < total) {
        await enoughTime();
        const receipt = await send('compare', ctx.keeper, () => en.compare(comparing, against, compareBatch, gas));
        ({ comparing, against } = said(en, receipt, 'Compared'));
        const remaining = demo.rows.reduce(
          (n, row, h) =>
            h < Number(comparing)
              ? n
              : n +
                demo.rows
                  .slice(h === Number(comparing) ? Number(against) : 0, h)
                  .filter((other) => other.desk !== row.desk).length,
          0
        );
        log(`Comparisons left: ${remaining}`);
      }
      let sent = await en.sent();
      while (sent < total) {
        await enoughTime();
        const receipt = await send('send', ctx.keeper, () => en.send(sendBatch, gas));
        sent = said(en, receipt, 'Sent').entries;
        log(`Cards left to send to the programme: ${total - sent}`);
      }
      await reflected(ctx.provider, 0, () => aegis.locked());
      if (command === 'enrol') return state;
    }
    if (['pay', 'full'].includes(command)) {
      if (!(await surely(() => aegis.locked()))) throw new OperatorError('Finish joint enrol first');
      // Agencies must pay in before the programme closes. Zama's answers and the payments may come later, so nobody waits for an answer first.
      for (let a = 0; a < 3; a++) {
        if ((await aegis.roundOf(a)).status === 0n) await prepare(ctx, aegis, a, record);
        await fund(ctx, aegis, small, a, record, false);
      }
      log('All three agencies have paid in. Next: Zama answers for each one. These answers may also come after closing.');
      for (let a = 0; a < 3; a++) {
        await surely(async () => (await aegis.roundOf(a)).status !== 0n);
        await fund(ctx, aegis, small, a, record);
      }
      await keep(aegis, undefined, batch('batch', 9), async (receipt) => {
        record('process', receipt);
        const states = await Promise.all([0, 1, 2].map((a) => aegis.roundOf(a)));
        log(`Payments left: ${states.reduce((n, r) => n + demo.rows.length - Number(r.next), 0)}`);
      });
      if (command === 'pay') return state;
    }
    if (['close', 'full'].includes(command)) {
      for (let a = 0; a < 3; a++)
        if (!(await surely(async () => [3n, 4n].includes((await aegis.roundOf(a)).status))))
          throw new OperatorError('Finish joint pay before closing');
      await reach(ctx, await aegis.closesAt(), log);
      for (let a = 0; a < 3; a++) await settle(aegis, a, record);
      await reach(ctx, (await aegis.closesAt()) + (await aegis.sweepDelay()), log);
      await sweep(aegis, record);
      log('Programme complete. 1 test token = 1 UAH.');
      return state;
    }
    if (command === 'repeats') {
      let shown = ZeroHash;
      const opened = await surely(async () => {
        shown = await en.shownHandle();
        return shown !== ZeroHash;
      });
      if (!opened)
        await send(
          'openRepeats',
          ctx.auditor,
          () => en.connect(ctx.auditor).openRepeats(gas),
          async () => {
            shown = await en.shownHandle();
            return shown !== ZeroHash;
          }
        );
      const [count] = await relayer(() => publicJoint(ctx, [shown], ['uint32']));
      log(`Public repeated-card count: ${count}. Counts below five are shown as zero.`);
      return state;
    }
    if (command === 'report') {
      const a = Number(values.agency ?? '1') - 1;
      if (!Number.isInteger(a) || a < 0 || a > 2) throw new OperatorError('Agency must be 1, 2 or 3');
      if (!(await surely(async () => (await aegis.roundOf(a)).status === 4n)))
        throw new OperatorError('Settle the agency before opening its report');
      const report = await aegis.reportOf(a),
        acl = new Contract(
          ctx.local ? LOCAL_ACL : protocol.acl,
          ['function isAllowedForDecryption(bytes32) view returns(bool)'],
          ctx.provider
        );
      if (!(await acl.isAllowedForDecryption(report.spent)))
        await send(
          'openReport',
          ctx.agencies[a],
          () => aegis.connect(ctx.agencies[a]).openReport(gas),
          () => acl.isAllowedForDecryption(report.spent)
        );
      const [spent, people] = await relayer(() =>
        publicJoint(ctx, [report.spent, report.people], ['uint64', 'uint64'])
      );
      log(reportText(a, spent, people));
      return state;
    }
  } finally {
    unlock();
    await ctx.close?.();
    ctx.provider.destroy();
  }
}
async function check(ctx, state, log) {
  const aegis = await getAegis(state.address, ctx.provider, 'AegisFair'),
    en = await getEnrolment(state.enrolment, ctx.provider);
  log(
    `Cards: ${await en.entryCount()}/${
      state.cards
    }; compared through ${await en.comparing()}; sent ${await en.sent()}; locked ${await aegis.locked()}; swept ${await aegis.swept()}`
  );
  const acl = new Contract(
    ctx.local ? LOCAL_ACL : protocol.acl,
    ['function isAllowedForDecryption(bytes32) view returns(bool)'],
    ctx.provider
  );
  for (let a = 0; a < 3; a++) {
    const r = await aegis.roundOf(a);
    log(`Agency ${a + 1}: ${roundWords[Number(r.status)]}; payments ${r.next}/${state.cards}`);
    const report = await aegis.reportOf(a);
    if (!/^0x0{64}$/.test(report.spent) && (await acl.isAllowedForDecryption(report.spent))) {
      const [spent, people] = await relayer(() =>
        publicJoint(ctx, [report.spent, report.people], ['uint64', 'uint64'])
      );
      log(reportText(a, spent, people));
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  jointCommand()
    .catch((error) => {
      console.error(describe(error));
      process.exitCode = 1;
    })
    .finally(() => process.stdout.write('', () => process.exit()));
