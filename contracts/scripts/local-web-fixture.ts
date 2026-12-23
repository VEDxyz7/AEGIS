import { network } from 'hardhat';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deploy, fullProgramme, meter, prepare } from './run-programme.ts';
import { main, small } from './programmes.ts';
import { runtime } from './runtime.ts';
import { exportEvents } from './export-events.ts';
import { publicRecord } from './deployment-record.ts';
import { giftsCommand } from './gifts.ts';
import { memoFor, receiptWallet } from './receipt.ts';

/** Six made-up gifts. The first code is the public example: 0.005 TAZ. */
const giftCodes = ['K7QF-2M9D-XW4R-8TB1', 'K7QF-2M9D-XW4R-8TB2', 'K7QF-2M9D-XW4R-8TB3', 'K7QF-2M9D-XW4R-8TB4', 'K7QF-2M9D-XW4R-8TB5', 'K7QF-2M9D-XW4R-8TB6'];
/** Runs one gift round through the operator's own commands. An unfinished round has three gifts and is still counting. */
async function giftRound(dir: string, name: string, finished: boolean) {
  const record = join(dir, `${name}.json`), from = join(dir, `${name}.jsonl`);
  const rows = await Promise.all(giftCodes.slice(0, finished ? 6 : 3).map(async (code, i) => {
    const txid = (i + 1).toString(16).padStart(64, '0');
    return JSON.stringify({ txid, outputId: `${txid}:4:0`, height: 101 + i, confirmations: 20, amountZatoshis: String(500_000 + i * 123_000), memo: memoFor((await receiptWallet(code)).address) });
  }));
  await writeFile(from, rows.join('\n') + '\n');
  const run = (command: string, ...extra: string[]) => giftsCommand([command, '--network', 'local', '--record', record, ...extra]);
  await run('start', '--zcash-height', '100');
  await run('count', '--from', from);
  if (finished) await run('finish', '--open-total');
  return JSON.parse(await readFile(record, 'utf8'));
}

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
  stage = 'gift rounds';
  const gifts = { finished: await giftRound(dir, 'gifts', true), open: await giftRound(dir, 'gifts-open', false) };
  console.log(JSON.stringify({ rpc, gifts, main: await finished.aegis.getAddress(), small: await blank.getAddress(), mainBlock, smallBlock }));
} catch (error) {
  await server.close();
  console.error(`Local browser programme setup failed during ${stage}.`, error);
  process.exitCode = 1;
} finally { await ctx.close(); ctx.provider.destroy(); await rm(dir, { recursive: true, force: true }); }
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void server.close(); });
