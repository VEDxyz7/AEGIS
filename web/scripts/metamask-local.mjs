// Starts a local site and a local chain for the test in docs/METAMASK_TEST.md. Nothing here reaches a public network.
//   node scripts/metamask-local.mjs
//   node scripts/metamask-local.mjs --registrar 0x… --agency 0x… --family 0x… --shop 0x…
// It asks only for public addresses. Your wallet extension keeps every key, and this script never needs one.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect as dial } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Contract, getAddress, isAddress } from 'ethers';
import { hiddenPayment } from '../app/shopcode.ts';
import { saveShops } from './sync-shops.mjs';

const CHAIN_PORT = 8545, SITE_PORT = 3000;
const rpc = `http://127.0.0.1:${CHAIN_PORT}`, site = `http://127.0.0.1:${SITE_PORT}`;
const roles = { registrar: 'Registrar', agency: 'Agency', family: 'Family', shop: 'Shop' };
const web = fileURLToPath(new URL('..', import.meta.url)), contracts = resolve(web, '../contracts');
const testExports = resolve(web, 'public/test-events'), testRun = resolve(web, '.playwright-fixture.json');
/** Families that are registered before the test starts, all made up. A refund needs five that both agencies help and five that only Birch Relief helps. */
const BOTH = [2, 3, 1, 4, 2, 2], ONLY_BIRCH = [3, 2, 5, 1, 4];
const UNIT = 1_000_000n;

class Stop extends Error {}
const busy = port => new Promise(done => { const socket = dial(port, '127.0.0.1'); socket.once('connect', () => { socket.destroy(); done(true); }).once('error', () => done(false)); });
const running = [], dir = mkdtempSync(join(tmpdir(), 'aegis-metamask-'));
let proxy, ownsExports = false, stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of running) child.kill();
  proxy?.close();
  if (ownsExports) rmSync(testExports, { recursive: true, force: true });
  // After a failure the site's messages stay, so they can be read.
  if (!code || !running.length) rmSync(dir, { recursive: true, force: true });
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => stop());

const lines = createInterface({ input: process.stdin });
const typed = lines[Symbol.asyncIterator]();
async function ask(question) { process.stdout.write(question); const { value, done } = await typed.next(); if (done) throw new Stop('No answer.'); return value.trim(); }

async function askAddresses(values) {
  const chosen = {};
  for (const [role, label] of Object.entries(roles)) {
    for (let given = values[role]; ; given = undefined) {
      const text = given ?? await ask(`Address of your ${label} account: `);
      if (!isAddress(text)) console.log('That is not an address. An address starts with 0x and has 42 characters. Never paste a key or a recovery phrase here.');
      else if (Object.values(chosen).includes(getAddress(text))) console.log('You already used this address. Each role needs its own account.');
      else { chosen[role] = getAddress(text); break; }
      if (given) throw new Stop(`Give another address for --${role}.`);
    }
  }
  return chosen;
}

/** The project's own commands choose role wallets by their place in the node's account list. This puts your accounts in those places. */
async function startProxy(places) {
  proxy = createServer(async (request, response) => {
    let text = '';
    for await (const part of request) text += part;
    const calls = JSON.parse(text), answers = JSON.parse(await (await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: text })).text());
    for (const call of [calls].flat()) if (call.method === 'eth_accounts') {
      const answer = [answers].flat().find(({ id }) => id === call.id);
      for (const [index, address] of Object.entries(places)) answer.result[index] = address.toLowerCase();
    }
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(answers));
  });
  await new Promise(done => proxy.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${proxy.address().port}`;
}

try {
  const { values } = parseArgs({ options: Object.fromEntries(Object.keys(roles).map(role => [role, { type: 'string' }])) });
  if (existsSync(testRun)) throw new Stop('The browser tests are running. Wait until they end. If none are running, delete web/.playwright-fixture.json.');
  for (const [port, what] of [[CHAIN_PORT, 'local chain'], [SITE_PORT, 'local site']]) if (await busy(port)) throw new Stop(`Another program already uses port ${port}, which the ${what} needs. Close it and try again.`);
  const who = await askAddresses(values);
  console.log('\nPreparing the local chain and the site. This takes up to a minute.');
  if (!existsSync(resolve(contracts, 'artifacts/contracts/Shops.sol/Shops.json'))
    && spawnSync('npm', ['run', 'build'], { cwd: contracts, stdio: 'ignore' }).status !== 0) throw new Stop('The contracts could not be built. Run "npm ci" in contracts/, then try again.');

  const logFile = join(dir, 'site.log'), log = openSync(logFile, 'a');
  const start = (args, cwd, env = {}) => {
    const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', log, log] });
    child.once('exit', () => { if (!stopping) { console.error(`\nA part of the test site stopped. Its messages are in ${logFile}`); stop(1); } });
    running.push(child);
  };
  start(['scripts/local-node.ts'], contracts, { AEGIS_LOCAL_PORT: String(CHAIN_PORT) });
  for (let i = 0; !await busy(CHAIN_PORT); i++) { if (i > 120) throw new Stop('The local chain did not start.'); await wait(250); }

  // Places in the node's account list: 1 is the registrar and 6 is the second agency, Birch Relief.
  process.env.AEGIS_LOCAL_RPC_URL = await startProxy({ 1: who.registrar, 6: who.agency });
  process.chdir(contracts);
  const load = name => import(new URL(`../../contracts/scripts/${name}.ts`, import.meta.url).href);
  const [{ runtime, getFactory, getAegis }, { deploy, prepare, fund, keep, settle, sweep }, { small }, { jointCommand }, { exportEvents }, { demoShops }, { shopStart, walletAt }] =
    await Promise.all(['runtime', 'run-programme', 'programmes', 'joint', 'export-events', 'shopcode', 'wallets'].map(load));
  const send = (method, ...params) => ctx.provider.send(method, params);
  const demo = { ...small, sizes: [...BOTH, ...ONLY_BIRCH], coverage: [...BOTH.map(() => [true, true, false]), ...ONLY_BIRCH.map(() => [false, true, false])] };
  const ctx = await runtime('local', false, demo), accounts = Object.values(who), record = () => {}, gas = { gasLimit: 16_777_216 };
  const known = JSON.parse(await (await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_accounts","params":[]}' })).text()).result;
  if (accounts.some(address => known.includes(address.toLowerCase()))) throw new Stop('One of these addresses is a public development wallet, which this test already uses. Make a new account and use that.');
  for (const address of accounts) await send('hardhat_setBalance', address, '0x8ac7230489e80000'); // 10 units of made-up fee money
  for (const address of [who.registrar, who.agency]) await send('hardhat_impersonateAccount', address);

  // The joint programme first, because closing it moves the local clock.
  ownsExports = true;
  rmSync(testExports, { recursive: true, force: true });
  const jointRecord = join(dir, 'joint-small.json');
  await jointCommand(['full', '--record', jointRecord], { log() {} });
  await jointCommand(['report', '--record', jointRecord, '--agency', '1'], { log() {} });
  await exportEvents(jointRecord, join(testExports, 'joint-small.json'));

  let block = 0;
  // A permission to decrypt lasts one day from the computer's own time. The local clock must stay less than a day ahead, also after the joint programme's two hours.
  const aegis = await deploy(ctx, demo, { closeIn: 12 * 3600, sweepDelay: 120 }, (stage, receipt) => { if (stage === 'deploy') block = receipt.blockNumber; });
  const address = await aegis.getAddress(), token = await aegis.token(), registrar = aegis.connect(ctx.registrar);
  for (const [i, size] of demo.sizes.entries()) {
    const { encryptedValues: [hidden, ...flags], inputProof } = await ctx.encrypt([{ type: 'euint8', value: BigInt(size) }, ...demo.coverage[i].map(value => ({ type: 'ebool', value }))], address, who.registrar);
    await (await registrar.enrol(ctx.familyAddresses[i], hidden, flags, inputProof, gas)).wait();
  }
  for (const agency of [0, 1]) await prepare(ctx, aegis, agency, record);

  // Shop 1 is yours. A made-up family has paid it once, and another shop once.
  const others = demoShops.slice(1).map((_, i) => walletAt('test '.repeat(11) + 'junk', shopStart + 1 + i).address);
  const list = [who.shop, ...others], deployed = await (await getFactory('Shops', ctx.deployer)).deploy(token, list), shopBlock = (await deployed.deploymentTransaction().wait()).blockNumber;
  const payer = ctx.families[0], money = new Contract(token, ['function mint(address,uint64)', 'function confidentialTransferAndCall(address,bytes32,bytes,bytes)'], payer), shops = await deployed.getAddress();
  await (await money.mint(payer.address, 1_000n * UNIT, gas)).wait();
  for (const [amount, shop] of [[250n, 1], [40n, 2]]) {
    const { encryptedValues, inputProof } = await ctx.encrypt([{ type: 'euint64', value: hiddenPayment(amount * UNIT, shop) }], token, payer.address);
    await (await money.confidentialTransferAndCall(shops, encryptedValues[0], inputProof, '0x', gas)).wait();
  }
  saveShops({ chainId: 31337, contract: shops, token, startBlock: shopBlock, shops: list.map((at, i) => ({ name: demoShops[i], address: at })) }, join(testExports, 'shops.json'));
  // From here only your wallet extension can act as your accounts.
  for (const own of [who.registrar, who.agency]) await send('hardhat_stopImpersonatingAccount', own);

  // Settings in web/.env.local belong to the public test network, so empty values replace them here.
  const unset = Object.fromEntries([...readFileSync(resolve(web, '.env.example'), 'utf8').matchAll(/^(NEXT_PUBLIC_\w+)=/gm)].map(([, name]) => [name, '']));
  start(['node_modules/next/dist/bin/next', 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', String(SITE_PORT)], web, { ...unset, NEXT_TELEMETRY_DISABLED: '1',
    NEXT_PUBLIC_CHAIN_ID: '31337', NEXT_PUBLIC_RPC_URL: rpc, NEXT_PUBLIC_EVENTS_BASE: '/test-events', NEXT_PUBLIC_MAIN_ADDRESS: address, NEXT_PUBLIC_MAIN_BLOCK: String(block) });
  for (const path of ['/', '/shop']) for (let i = 0; !await fetch(site + path).then(reply => reply.ok, () => false); i++) { if (i > 240) throw new Stop(`The site did not start. Its messages are in ${logFile}`); await wait(500); }

  const status = async agency => Number((await aegis.roundOf(agency)).status);
  /** The other agency pays its deposit as soon as you lock the list, so your agency is the second one. */
  const otherAgency = (async () => {
    while (!await aegis.locked()) await wait(1_000);
    await fund(ctx, aegis, demo, 0, record);
    console.log('\nYou locked the list. The other agency, Amber Commons, has now paid its deposit.');
  })();
  otherAgency.catch(() => { console.error('\nThe other agency could not pay its deposit. Stop with Ctrl+C and start again.'); });

  async function pay() {
    if (!await aegis.locked()) return 'Nothing to pay yet. First register your family and lock the list.';
    await otherAgency;
    if (await status(1) < 2) return 'Your agency has not confirmed its funding yet. Finish that on the Agency page first.';
    if (await status(1) > 2) return 'This is already done.';
    await keep(aegis, undefined, 6, record);
    return 'Done. Both agencies’ payments went to every family on the list.';
  }
  async function close() {
    if (await status(1) < 3) return 'Type pay first. Closing now would end the test without any payment.';
    if (await aegis.swept()) return 'This is already done.';
    const reach = async time => { if (BigInt((await send('eth_getBlockByNumber', 'latest', false)).timestamp) < time) { await send('evm_setNextBlockTimestamp', Number(time)); await send('evm_mine'); } };
    const end = await aegis.closesAt();
    await reach(end);
    for (const agency of [0, 1]) await settle(aegis, agency, record);
    await reach(end + await aegis.sweepDelay());
    await sweep(aegis, record);
    return 'Done. The programme is closed, and refunds are ready to open.';
  }

  console.log(`\nReady. Open ${site}
Local chain for MetaMask: ${rpc}, chain ID 31337

Type a command here when the guide says so, then press Enter:
  pay     pays every family on the list
  close   moves the local clock to the closing time and settles
Stop everything with Ctrl+C.`);
  const commands = { pay, close };
  for await (const line of { [Symbol.asyncIterator]: () => typed }) {
    const word = line.trim().toLowerCase();
    if (!word) continue;
    if (!Object.hasOwn(commands, word)) { console.log('Type pay or close, or stop with Ctrl+C.'); continue; }
    console.log('Working.');
    console.log(await commands[word]().catch(() => 'That did not work. Try again. If it keeps failing, stop with Ctrl+C and start again.'));
  }
} catch (error) {
  console.error(error instanceof Stop ? error.message : `The local test site could not start: ${error.message}`);
  stop(1);
}
