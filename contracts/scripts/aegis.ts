import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { clearPending, findSaved, hasPending, publicRecord, savePending } from './deployment-record.ts';
import { exportEvents } from './export-events.ts';
import { GAS_LIMIT } from './keeper.ts';
import { LOCAL_CHAIN, checkNetwork, connect, localRpc } from './networks.ts';
import { preflight, printChecks } from './preflight.ts';
import { DENOMINATION, main, small, type Demo } from './programmes.ts';
import { deploy, enrol, fullProgramme, fund, keep, meter, prepare, settle, sweep } from './run-programme.ts';
import { OperatorError, allowWrites, getAegis, runtime } from './runtime.ts';
import { describe, write } from './transactions.ts';

function integer(value: string | undefined, fallback: number, min: number) {
  const n = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(n) || n < min) throw new OperatorError('Invalid integer argument');
  return n;
}

/** One size for every round, or one per round such as 6,1,1. */
function batches(value: string | undefined, demo: Demo) {
  if (value === undefined) return demo.batchSizes;
  const sizes = value.split(',').map(part => integer(part.trim() || undefined, 0, 1));
  if (sizes.length !== 1 && sizes.length !== demo.rates.length) throw new OperatorError('Give one batch size, or one per round such as 6,1,1');
  return sizes.length === 1 ? demo.rates.map(() => sizes[0]) : sizes;
}

async function cli() {
  const { positionals: [command], values } = parseArgs({ allowPositionals: true, options: {
    network: { type: 'string', default: 'local' }, programme: { type: 'string', default: 'main' },
    'confirm-testnet': { type: 'boolean', default: false }, address: { type: 'string' }, agency: { type: 'string' },
    'batch-size': { type: 'string' }, 'close-in': { type: 'string' }, 'sweep-delay': { type: 'string' },
    'cancel-delay': { type: 'string' },
    'batch-pause-ms': { type: 'string' },
    resume: { type: 'boolean', default: false }, record: { type: 'string' }, out: { type: 'string' },
  } });
  if (command === 'export-events') {
    if (!values.record) throw new OperatorError('Specify the deployment with --record');
    console.log(JSON.stringify(await exportEvents(values.record, values.out)));
    return;
  }
  if (command === 'check-network') {
    if (values.network === 'local' && process.argv.includes('--network')) {
      const provider = connect(localRpc(), LOCAL_CHAIN);
      try {
        const id = BigInt(await provider.send('eth_chainId', []));
        if (id !== 31337n) throw new OperatorError('Local RPC did not return chain 31337');
        console.log(JSON.stringify({ chainId: Number(id), mode: 'local cleartext host' }));
      } finally { provider.destroy(); }
    } else console.log(JSON.stringify(await checkNetwork(), null, 2));
    return;
  }
  if (!['deploy', 'enrol', 'prepare', 'fund', 'cancel', 'keeper', 'settle', 'sweep', 'full', 'preflight'].includes(command)) {
    throw new OperatorError('Commands: check-network, preflight, export-events, deploy, enrol, prepare, fund, cancel, keeper, settle, sweep, full');
  }
  const demo = values.programme === 'small' ? small : main;
  if (!['main', 'small'].includes(values.programme)) throw new OperatorError('Unknown demo programme');
  if (!['local', 'testnet'].includes(values.network!)) throw new OperatorError('Unknown network');
  if (values.resume && command !== 'full') throw new OperatorError('--resume works only with the full command');
  if (command === 'preflight') {
    if (!printChecks(await preflight(values.network!, demo))) throw new OperatorError('Preflight stopped. Fix the lines marked STOP, then run it again.');
    console.log('Preflight passed. Nothing was sent.');
    return;
  }
  const batchSizes = batches(values['batch-size'], demo);
  const path = values.record ?? `deployments/${values.network}-${demo.name}.json`;
  if (command === 'full' && !values.resume) {
    allowWrites(values.network!, values['confirm-testnet']!);
    if (existsSync(path)) throw new OperatorError('This programme already has a saved record. Continue it with --resume, or choose a new --record path.');
    if (hasPending(path)) throw new OperatorError('A deployment was already sent for this programme. Continue it with --resume.');
    if (!printChecks(await preflight(values.network!, demo))) throw new OperatorError('Preflight stopped. Fix the lines marked STOP. Nothing was sent.');
  }
  const onlyKeeper = ['keeper', 'sweep', 'settle', 'cancel'].includes(command);
  const ctx = await runtime(values.network, values['confirm-testnet'], demo, onlyKeeper ? 'keeper' : 'full');
  try {
    console.log(`Demo timing. ${DENOMINATION}.`);
    const options = { closeIn: integer(values['close-in'], demo === small ? 2700 : 7200, 300), sweepDelay: integer(values['sweep-delay'], 120, 0),
      cancelDelay: integer(values['cancel-delay'], 120, 1), batchSizes };
    const chainId = ctx.local ? 31337 : 97;
    const saved = values.resume ? await findSaved(path, chainId, demo.name, batchSizes[0], ctx.provider) : undefined;
    const journal = values.record || ['deploy', 'full'].includes(command) || existsSync(path)
      ? publicRecord(path, chainId, demo.name, batchSizes[0], saved?.address ?? values.address) : undefined;
    const onReceipt = (stage: string, receipt) => {
      journal?.(stage, receipt);
      if (stage === 'deploy') clearPending(path);
      console.log(`${stage} ${receipt.hash}`);
    };
    const gas = meter(onReceipt);
    const showAddress = address => { console.log('Programme address', address); };
    let amounts = gas.gasByStage;
    if (command === 'deploy') showAddress(await (await deploy(ctx, demo, options, gas.record, hash => savePending(path, hash))).getAddress());
    else if (command === 'full') amounts = (await fullProgramme(ctx, demo, { ...options, ...saved },
      { onDeployment: showAddress, onReceipt, onSent: hash => savePending(path, hash) })).gasByStage;
    else {
      if (!values.address) throw new OperatorError('Specify the deployed contract with --address');
      const aegis = await getAegis(values.address, ctx.keeper);
      const agency = integer(values.agency, 0, 0);
      if (agency >= demo.rates.length) throw new OperatorError('Agency index is outside the programme');
      switch (command) {
        case 'enrol': await enrol(ctx, aegis, demo, gas.record); break;
        case 'prepare': await prepare(ctx, aegis, agency, gas.record); break;
        case 'fund': await fund(ctx, aegis, demo, agency, gas.record); break;
        case 'cancel': await write({ role: 'KEEPER', stage: 'cancel', signer: ctx.keeper, record: gas.record,
          send: () => aegis.cancelUnconfirmed(agency, { gasLimit: GAS_LIMIT }), landed: async () => (await aegis.roundOf(agency)).status === 5n }); break;
        case 'keeper': await keep(aegis, values.agency === undefined ? undefined : agency, batchSizes, async receipt => {
          gas.record('process', receipt);
          await wait(integer(values['batch-pause-ms'], 0, 0));
        }); break;
        case 'settle': await settle(aegis, agency, gas.record); break;
        case 'sweep': await sweep(aegis, gas.record); break;
      }
    }
    console.log(JSON.stringify({ status: 'complete', gas: amounts }, (_, v) => typeof v === 'bigint' ? String(v) : v));
  } finally {
    await ctx.close?.();
    ctx.provider.destroy();
  }
}

// Zama's SDK keeps threads alive after encrypting, so end the process once the output is written.
cli().catch(error => {
  console.error(describe(error));
  process.exitCode = 1;
}).finally(() => process.stdout.write('', () => process.exit()));
