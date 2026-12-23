// Measures the family page in Chrome with real Nym. Read-only: it never sends a transaction and never prints an address.
//   node scripts/nym-report.mjs            Opens the demo family five times with Nym and five times without.
//   node scripts/nym-report.mjs --probe    Needs no demo key. Connects and checks each service and the escape attempts.
// Build and start the site first: npm run build && npx next start
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const { values } = parseArgs({ options: { site: { type: 'string', default: 'http://localhost:3000' }, runs: { type: 'string', default: '5' }, probe: { type: 'boolean', default: false } } });
const site = new URL(values.site).origin, runs = Number(values.runs);
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const seconds = ms => (ms / 1000).toFixed(1);
const browser = await chromium.launch({ channel: 'chrome' });

/** A fresh context, so nothing carries over from the previous run. Lists hosts that answered outside the tunnel. A blocked request gets no answer. */
async function visit(work) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const outside = new Set();
  context.on('response', response => { const url = new URL(response.url()); if (/^http/.test(url.protocol) && url.origin !== site) outside.add(url.host); });
  try { return await work(page, outside); } finally { await context.close(); }
}
const until = async (page, text, timeout, problem = /./) => {
  const started = performance.now();
  const failed = page.locator('.error[role=alert]').filter({ hasText: problem });
  await page.getByText(text).or(failed).first().waitFor({ timeout });
  if (await failed.count()) throw new Error(await failed.first().innerText());
  return performance.now() - started;
};

async function demoRun() {
  return visit(async (page, outside) => {
    await page.goto(`${site}/family?demo`);
    const connect = await until(page, 'Private connection on', 100_000);
    const opened = performance.now();
    await until(page, 'Money in your wallet', 300_000);
    const open = performance.now() - opened;
    let dry;
    const button = page.getByRole('button', { name: 'Get my cash' });
    if (await button.count() && await button.isEnabled()) {
      await button.click();
      await page.getByRole('button', { name: /^Yes, give it to/ }).click();
      dry = await until(page, 'This is a public demo family, so nothing was sent.', 180_000);
    }
    await page.getByText('What this page contacted').click();
    const contacted = Object.fromEntries(await page.locator('details tbody tr').evaluateAll(rows => rows.map(row => [...row.children].map(cell => cell.textContent))));
    return { connect, open, dry, contacted, outside: [...outside] };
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

/** A random key belongs to no family, so the page connects and then stops without asking for a record. */
async function probe() {
  return visit(async (page, outside) => {
    await page.goto(`${site}/family#card=${randomBytes(32).toString('hex')}`);
    // "Not enrolled" is the expected answer for a random key, so only a failed connection counts as a problem.
    const connect = await until(page, 'Private connection on', 100_000, /connection failed/);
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
    return { connect, ...result, outside: [...outside] };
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
        console.log(JSON.stringify({ visit: i + 1, connectSeconds: seconds(run.connect), services: run.services, escapesBlocked: run.blocked, hostsOutsideTunnel: run.outside, browserStores: run.stores.length }));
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
      try { nym.push(await demoRun()); console.log(`Nym run ${i + 1}: ${JSON.stringify({ ...nym.at(-1), connect: seconds(nym.at(-1).connect), open: seconds(nym.at(-1).open), dry: nym.at(-1).dry && seconds(nym.at(-1).dry) })}`); }
      catch (error) { console.log(`Nym run ${i + 1}: FAILED ${error.message.split('\n')[0]}`); process.exitCode = 1; }
      try { normal.push(await normalRun()); console.log(`Normal run ${i + 1}: ${seconds(normal.at(-1))}`); }
      catch (error) { console.log(`Normal run ${i + 1}: FAILED ${error.message.split('\n')[0]}`); process.exitCode = 1; }
    }
    const dry = nym.map(run => run.dry).filter(Boolean);
    console.log(`\n| Step | Passed | Median seconds |\n| --- | ---: | ---: |`);
    if (nym.length) console.log(`| Connect to Nym | ${nym.length}/${runs} | ${seconds(median(nym.map(run => run.connect)))} |\n| Open the record through Nym | ${nym.length}/${runs} | ${seconds(median(nym.map(run => run.open)))} |`);
    if (dry.length) console.log(`| Finish the dry run through Nym | ${dry.length}/${runs} | ${seconds(median(dry))} |`);
    if (normal.length) console.log(`| Open the record, normal connection | ${normal.length}/${runs} | ${seconds(median(normal))} |`);
  }
} finally { await browser.close(); }
