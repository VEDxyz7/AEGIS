import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { JsonRpcProvider } from 'ethers';
import { existsSync } from 'node:fs';
import { publicRecord } from './deployment-record.ts';
import { exportEvents } from './export-events.ts';
import { DEFAULT_BATCH, GAS_LIMIT, runKeeper } from './keeper.ts';
import { checkNetwork, localRpc } from './networks.ts';
import { DENOMINATION, main, small } from './programmes.ts';
import { deploy, enrol, fullProgramme, fund, meter, prepare, settle, sweep } from './run-programme.ts';
import { OperatorError, getAegis, runtime } from './runtime.ts';

function integer(value: string | undefined, fallback: number, min: number) {
  const n = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(n) || n < min) throw new OperatorError('Invalid integer argument');
  return n;
}

async function cli() {
  const { positionals: [command], values } = parseArgs({ allowPositionals: true, options: {
    network: { type: 'string', default: 'local' }, programme: { type: 'string', default: 'main' },
    'confirm-testnet': { type: 'boolean', default: false }, address: { type: 'string' }, agency: { type: 'string' },
    'batch-size': { type: 'string' }, 'close-in': { type: 'string' }, 'sweep-delay': { type: 'string' },
    'cancel-delay': { type: 'string' },
    'batch-pause-ms': { type: 'string' },
    record: { type: 'string' }, out: { type: 'string' },
  } });
  if (command === 'export-events') {
    if (!values.record) throw new OperatorError('Specify the deployment with --record');
    console.log(JSON.stringify(await exportEvents(values.record, values.out)));
    return;
  }
  if (command === 'check-network') {
    if (values.network === 'local' && process.argv.includes('--network')) {
      const provider = new JsonRpcProvider(localRpc());
      try {
        const id = BigInt(await provider.send('eth_chainId', []));
        if (id !== 31337n) throw new OperatorError('Local RPC did not return chain 31337');
        console.log(JSON.stringify({ chainId: Number(id), mode: 'local cleartext host' }));
      } finally { provider.destroy(); }
    } else console.log(JSON.stringify(await checkNetwork(), null, 2));
    return;
  }
  if (!['deploy', 'enrol', 'prepare', 'fund', 'cancel', 'keeper', 'settle', 'sweep', 'full'].includes(command)) {
    throw new OperatorError('Commands: check-network, export-events, deploy, enrol, prepare, fund, cancel, keeper, settle, sweep, full');
  }
  const demo = values.programme === 'small' ? small : main;
  if (!['main', 'small'].includes(values.programme)) throw new OperatorError('Unknown demo programme');
  const onlyKeeper = ['keeper', 'sweep', 'settle', 'cancel'].includes(command);
  const ctx = await runtime(values.network, values['confirm-testnet'], demo, onlyKeeper ? 'keeper' : 'full');
  try {
    console.log(`Demo timing. ${DENOMINATION}.`);
    const options = { closeIn: integer(values['close-in'], demo === small ? 2700 : 7200, 300), sweepDelay: integer(values['sweep-delay'], 120, 0),
      cancelDelay: integer(values['cancel-delay'], 120, 1), batchSize: integer(values['batch-size'], DEFAULT_BATCH, 1) };
    const path = values.record ?? `deployments/${values.network}-${demo.name}.json`;
    const journal = values.record || ['deploy', 'full'].includes(command) || existsSync(path)
      ? publicRecord(path, ctx.local ? 31337 : 97, demo.name, options.batchSize, values.address) : undefined;
    const gas = meter(journal);
    const showAddress = address => { console.log('Programme address', address); };
    let amounts = gas.gasByStage;
    if (command === 'deploy') showAddress(await (await deploy(ctx, demo, options, gas.record)).getAddress());
    else if (command === 'full') amounts = (await fullProgramme(ctx, demo, options, { onDeployment: showAddress, onReceipt: journal })).gasByStage;
    else {
      if (!values.address) throw new OperatorError('Specify the deployed contract with --address');
      const aegis = await getAegis(values.address, ctx.keeper);
      const agency = integer(values.agency, 0, 0);
      if (agency >= demo.rates.length) throw new OperatorError('Agency index is outside the programme');
      switch (command) {
        case 'enrol': await enrol(ctx, aegis, demo, gas.record); break;
        case 'prepare': await prepare(ctx, aegis, agency, gas.record); break;
        case 'fund': await fund(ctx, aegis, demo, agency, gas.record); break;
        case 'cancel': gas.record('cancel', await (await aegis.cancelUnconfirmed(agency, { gasLimit: GAS_LIMIT })).wait()); break;
        case 'keeper': await runKeeper(aegis, values.agency === undefined ? undefined : agency, options.batchSize, async receipt => {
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

cli().catch(error => {
  console.error(error instanceof OperatorError ? error.message : 'Command failed. Inspect the public chain state before retrying.');
  process.exitCode = 1;
});
