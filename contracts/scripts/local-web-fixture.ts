import { network } from 'hardhat';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deploy, fullProgramme, meter, prepare } from './run-programme.ts';
import { main, small } from './programmes.ts';
import { runtime } from './runtime.ts';
import { exportEvents } from './export-events.ts';
import { publicRecord } from './deployment-record.ts';

if (!process.env.AEGIS_WEB_FIXTURE_EXPORTS) throw Error('Set a local browser-fixture output directory');
const server = await network.createServer('hardhatMainnet', '127.0.0.1', 0);
const { port } = await server.listen();
const rpc = `http://127.0.0.1:${port}`;
process.env.AEGIS_LOCAL_RPC_URL = rpc;
const ctx = await runtime('local', false, main);
const dir = await mkdtemp(join(tmpdir(), 'aegis-web-fixture-'));
let stage = 'main rehearsal';
try {
  const options = { closeIn: 7200, sweepDelay: 120 };
  const mainRecord = join(dir, 'main.json');
  const saveMain = publicRecord(mainRecord, 31337, 'main', 6);
  let mainBlock = 0, smallBlock = 0;
  const finished = await fullProgramme(ctx, main, options, { onReceipt: (stage, receipt) => {
    if (stage === 'deploy') mainBlock = receipt.blockNumber;
    saveMain(stage, receipt);
  } });
  stage = 'small deployment';
  const smallRecord = join(dir, 'small.json');
  const saveSmall = publicRecord(smallRecord, 31337, 'small', 1);
  const recordSmall = meter((stage, receipt) => {
    if (stage === 'deploy') smallBlock = receipt.blockNumber;
    saveSmall(stage, receipt);
  }).record;
  const blank = await deploy(ctx, small, options, recordSmall);
  stage = 'agency provisioning';
  for (const agency of small.rates.keys()) await prepare(ctx, blank, agency, recordSmall);
  stage = 'read-only activity export';
  await exportEvents(mainRecord, join(process.env.AEGIS_WEB_FIXTURE_EXPORTS, 'main.json'));
  await exportEvents(smallRecord, join(process.env.AEGIS_WEB_FIXTURE_EXPORTS, 'small.json'));
  console.log(JSON.stringify({ rpc, main: await finished.aegis.getAddress(), small: await blank.getAddress(), mainBlock, smallBlock }));
} catch {
  await server.close();
  console.error(`Local browser programme setup failed during ${stage}.`);
  process.exitCode = 1;
} finally { await ctx.close(); ctx.provider.destroy(); await rm(dir, { recursive: true, force: true }); }
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void server.close(); });
