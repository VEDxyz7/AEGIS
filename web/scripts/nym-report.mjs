// Measures the family page in Chrome with real Nym. Read-only: it never sends a transaction and never prints an address.
//   node scripts/nym-report.mjs            Opens the demo family five times with Nym and five times without.
//   node scripts/nym-report.mjs --runs 10 --nym-only    Ten visits with Nym and none without.
//   node scripts/nym-report.mjs --probe    Needs no demo key. Connects and checks each service and the escape attempts.
// Build and start the site first: npm run build && npx next start
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const { values } = parseArgs({ options: { site: { type: 'string', default: 'http://localhost:3000' }, runs: { type: 'string', default: '5' }, probe: { type: 'boolean', default: false }, 'nym-only': { type: 'boolean', default: false } } });
const site = new URL(values.site).origin, runs = Number(values.runs);
const median = list => { const sorted = [...list].sort((a, b) => a - b), half = sorted.length / 2; return (sorted[Math.ceil(half) - 1] + sorted[Math.floor(half)]) / 2; };
const seconds = ms => (ms / 1000).toFixed(1);
/** Error text from the Nym library, without anything that could name a wallet, key, card, job, server address or amount. */
const clean = text => String(text).replace(/UAH [\d.,]+/g, '[amount]').replace(/0x[0-9a-f]+/gi, '[hex]').replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/gi, '[id]')
  .replace(/\d{1,3}(\.\d{1,3}){3}(:\d+)?/g, '[address]').replace(/\[?[0-9a-f]{0,4}(:[0-9a-f]{0,4}){3,}\]?/gi, '[address]').replace(/[0-9a-z]{16,}/gi, '[id]').slice(0, 240);
const browser = await chromium.launch({ channel: 'chrome' });

/** A fresh context, so nothing carries over from the previous run. Lists hosts that answered outside the tunnel. A blocked request gets no answer. */
async function visit(work) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const outside = new Set();
  context.on('response', response => { const url = new URL(response.url()); if (/^http/.test(url.protocol) && url.origin !== site) outside.add(url.host); });
  const told = [], began = performance.now();
  // The page tells this script about repeated reads, reloads and errors. Nobody else listens. See app/family/note.ts.
  await page.exposeFunction('aegisNote', ({ what, service, seconds: after, error }) => {
    told.push({ what, at: seconds(performance.now() - began), service, after: after?.toFixed(1), error: error && clean(error) });
  });
  await page.addInitScript(() => window.addEventListener('aegis-note', event => window.aegisNote(event.detail)));
  try { return await work(page, outside, told); }
  catch (error) { throw Object.assign(new Error(clean(error.message.split('\n')[0])), { told, step: error.step }); }
  finally { await context.close(); }
}
const until = async (page, text, timeout, problem = /./) => {
  const started = performance.now();
  const failed = page.locator('.error[role=alert]').filter({ hasText: problem });
  await page.getByText(text).or(failed).first().waitFor({ timeout });
  if (await failed.count()) throw new Error(await failed.first().innerText());
  return performance.now() - started;
};

/** `status` is what the visit needed: nothing, a repeated read, or a reload. A reload counts even if a read was repeated too. */
const needed = told => told.some(({ what }) => what === 'reload') ? 'after a reload' : told.some(({ what }) => what === 'repeat') ? 'after a repeated read' : 'first time';
async function demoRun() {
  return visit(async (page, outside, told) => {
    let step = 'connect';
    try {
      const started = performance.now();
      await page.goto(`${site}/family?demo`);
      // Two tries of up to 90 seconds each.
      const connect = await until(page, 'Private connection on', 200_000);
      step = 'open the record';
      await until(page, 'Money in your wallet', 420_000);
      const total = performance.now() - started, opened = needed(told);
      // Any other figure means the site was built with another family's key, such as the old demo key.
      if (await page.locator('.family-story .total dd').innerText() !== 'UAH 12,300') {
        console.log('STOP: the demo wallet does not show the expected amount. Check NEXT_PUBLIC_DEMO_FAMILY_KEY.');
        await browser.close(); process.exit(1);
      }
      step = 'dry run';
      let dry, dryError;
      const button = page.getByRole('button', { name: 'Get my cash' });
      try {
        if (await button.count() && await button.isEnabled()) {
          await button.click();
          await page.getByRole('button', { name: /^Yes, give it to/ }).click();
          dry = await until(page, 'This is a public demo family, so nothing was sent.', 200_000);
        }
      } catch (error) { dryError = clean(error.message.split('\n')[0]); }
      await page.getByText('What this page contacted').click();
      const contacted = Object.fromEntries(await page.locator('details tbody tr').evaluateAll(rows => rows.map(row => [...row.children].map(cell => cell.textContent))));
      return { opened, connect, open: total - connect, total, dry, dryError, contacted, outside: [...outside], told };
    } catch (error) { throw Object.assign(error, { step }); }
  });
}
async function normalRun() {
  return visit(async page => {
    await page.goto(`${site}/#family`);
    await page.getByRole('navigation').getByRole('button', { name: 'Family', exact: true }).click();
    await page.getByRole('button', { name: 'View as a demo family' }).click();
    const started = performance.now();
    await page.locator('.family-story').waitFor({ timeout: 180_000 });
    return performance.now() - started;
  });
}

/** Random bytes have the shape of a card, so the page connects and then waits for a PIN. No record is asked for. */
async function probe() {
  return visit(async (page, outside) => {
    await page.goto(`${site}/family#card=${randomBytes(76).toString('hex')}`);
    const connect = await until(page, 'Private connection on', 200_000, /connection failed/);
    const addressCleared = await page.evaluate(() => location.pathname === '/family' && !location.hash);
    if (!addressCleared) process.exitCode = 1;
    const result = await page.evaluate(async () => {
      const call = (method, params = []) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      const time = async (url, init) => {
        const started = performance.now();
        try { const reply = await fetch(url, init); await reply.text(); return `HTTP ${reply.status}, ${Math.round(performance.now() - started)} ms`; }
        catch (error) { return `threw: ${error.message ?? error}`; }
      };
      const services = {};
      for (const [name, url, init] of [
        ['BNB state', 'https://bsc-testnet.bnbchain.org', call('eth_blockNumber')],
        ['BNB history', 'https://bsc-prebsc-dataseed.bnbchain.org', call('eth_blockNumber')],
        ['Fee sponsor', 'https://bsc-megafuel-testnet.nodereal.io/', call('eth_chainId')],
        ['Zama', 'https://relayer.testnet.zama.org/v2/keyurl'],
        ['Host that is not allowed', 'https://example.com'],
      ]) services[name] = await time(url, init);
      const blocked = [];
      document.addEventListener('securitypolicyviolation', event => blocked.push(event.effectiveDirective));
      const target = 'https://example.com/';
      const request = new XMLHttpRequest(); request.open('GET', target); request.send();
      new Image().src = target; navigator.sendBeacon(target, 'x');
      await new Promise(resolve => setTimeout(resolve, 1_000));
      const stores = (await indexedDB.databases()).map(({ name }) => name);
      return { services, blocked: blocked.sort(), stores };
    });
    return { connect, addressCleared, ...result, outside: [...outside] };
  });
}

try {
  if (values.probe) {
    const visits = [];
    for (let i = 0; i < runs; i++) {
      const started = performance.now();
      try {
        const run = await probe();
        visits.push(run);
        console.log(JSON.stringify({ visit: i + 1, connectSeconds: seconds(run.connect), addressCleared: run.addressCleared, services: run.services, escapesBlocked: run.blocked, hostsOutsideTunnel: run.outside, browserStores: run.stores.length }));
      } catch (error) {
        console.log(`Visit ${i + 1}: FAILED after ${seconds(performance.now() - started)} s. ${error.message.split('\n')[0]}`);
        process.exitCode = 1;
      }
    }
    const names = visits.flatMap(run => run.stores.filter(name => /aegis-/.test(name)));
    console.log(`Connected: ${visits.length}/${runs}. Nym storage names seen: ${names.length}, different each visit: ${names.length > 1 && new Set(names).size === names.length ? 'yes' : 'not shown'}`);
  } else {
    const nym = [], normal = [];
    for (let i = 0; i < runs; i++) {
      const began = performance.now();
      try {
        const run = await demoRun();
        nym.push(run);
        console.log(`Nym visit ${i + 1}: opened ${run.opened}. ${JSON.stringify({ connect: seconds(run.connect), open: seconds(run.open), total: seconds(run.total), dry: run.dry && seconds(run.dry), dryError: run.dryError, contacted: run.contacted, outside: run.outside })}`);
        for (const line of run.told) console.log(`   ${JSON.stringify(line)}`);
        if (run.dryError) process.exitCode = 1;
      } catch (error) {
        console.log(`Nym visit ${i + 1}: NOT OPENED. Step: ${error.step}, after ${seconds(performance.now() - began)} s. ${error.message}`);
        for (const line of error.told ?? []) console.log(`   ${JSON.stringify(line)}`);
        process.exitCode = 1;
      }
      if (values['nym-only']) continue;
      try { normal.push(await normalRun()); console.log(`Normal visit ${i + 1}: ${seconds(normal.at(-1))}`); }
      catch (error) { console.log(`Normal visit ${i + 1}: FAILED ${error.message}`); process.exitCode = 1; }
    }
    console.log(`\nOpened: ${['first time', 'after a repeated read', 'after a reload'].map(kind => `${kind} ${nym.filter(run => run.opened === kind).length}`).join(', ')}, not at all ${runs - nym.length}.`);
    const dry = nym.map(run => run.dry).filter(Boolean);
    console.log(`\n| Step | Passed | Median seconds |\n| --- | ---: | ---: |`);
    if (nym.length) console.log(`| Connect to Nym | ${nym.length}/${runs} | ${seconds(median(nym.map(run => run.connect)))} |\n| Open the record through Nym | ${nym.length}/${runs} | ${seconds(median(nym.map(run => run.open)))} |`);
    if (dry.length) console.log(`| Finish the dry run through Nym | ${dry.length}/${nym.length} | ${seconds(median(dry))} |`);
    if (normal.length) console.log(`| Open the record, normal connection | ${normal.length}/${runs} | ${seconds(median(normal))} |`);
  }
} finally { await browser.close(); }
