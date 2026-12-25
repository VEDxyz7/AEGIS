// Measures the private pages in Chrome with real Nym. Read-only: it never sends a transaction and never prints an address.
//   node scripts/nym-report.mjs            Opens the demo family five times with Nym and five times without.
//   node scripts/nym-report.mjs --runs 10 --nym-only    Ten visits with Nym and none without.
//   node scripts/nym-report.mjs --gift --runs 3    Opens the public example receipt on /gifts/check, and once more from Node without Nym each time.
//   node scripts/nym-report.mjs --pay --runs 3     The demo family prepares a payment to a shop and stops before sending. Needs public/events/shops.json.
//   node scripts/nym-report.mjs --encrypt --runs 3 Encrypts one number on /encrypt-test. Needs a build made with NEXT_PUBLIC_ENCRYPT_TEST=1.
//   node scripts/nym-report.mjs --probe    Needs no demo key. Connects and checks each service and the escape attempts.
// Build and start the site first: npm run build && npx next start
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const { values } = parseArgs({ options: { site: { type: 'string', default: 'http://localhost:3000' }, runs: { type: 'string', default: '5' }, probe: { type: 'boolean', default: false }, gift: { type: 'boolean', default: false }, encrypt: { type: 'boolean', default: false }, pay: { type: 'boolean', default: false }, 'nym-only': { type: 'boolean', default: false } } });
const site = new URL(values.site).origin, runs = Number(values.runs);
const median = list => { const sorted = [...list].sort((a, b) => a - b), half = sorted.length / 2; return (sorted[Math.ceil(half) - 1] + sorted[Math.floor(half)]) / 2; };
const seconds = ms => (ms / 1000).toFixed(1);
/** Error text from the Nym library, without anything that could name a wallet, key, card, receipt, job, server address or amount. */
const clean = text => String(text).replace(/UAH [\d.,]+|[\d.,]+ TAZ/g, '[amount]').replace(/\b[0-9A-Z]{4}(-[0-9A-Z]{4}){3}\b/gi, '[code]').replace(/0x[0-9a-f]+/gi, '[hex]').replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/gi, '[id]')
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
const contactedBy = async page => Object.fromEntries(await page.locator('details tbody tr').evaluateAll(rows => rows.map(row => [...row.children].map(cell => cell.textContent))));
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
      if (await page.getByText('Not ready yet', { exact: true }).count()) throw new Error('Zama has not finished the newest amounts. Try again in a few minutes.');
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
      return { opened, connect, open: total - connect, total, dry, dryError, contacted: await contactedBy(page), outside: [...outside], told };
    } catch (error) { throw Object.assign(error, { step }); }
  });
}
/** Opens the example receipt that the site itself offers. Its code is public. */
async function giftRun() {
  return visit(async (page, outside, told) => {
    let step = 'connect';
    try {
      const started = performance.now();
      await page.goto(`${site}/gifts/check`);
      const connect = await until(page, 'Private connection on', 200_000, /connection failed|could not be loaded/);
      const example = page.getByRole('button', { name: 'Try an example receipt' });
      if (!await example.count()) throw new Error('This build has no example receipt. Set NEXT_PUBLIC_EXAMPLE_RECEIPT and build again.');
      step = 'open the gift';
      let opened;
      // After a reload the page has forgotten the request, so ask again, as a donor would.
      for (let load = 0; !opened; load++) {
        await example.click();
        const reloaded = page.waitForEvent('domcontentloaded', { timeout: 420_000 }).then(() => 'reloaded', () => 'closed');
        const text = until(page, /was counted\.|has not been counted yet/, 420_000).then(() => 'text');
        text.catch(() => {});
        if (await Promise.race([text, reloaded]) === 'text') opened = await page.locator('.statement').innerText();
        else if (load) throw new Error('The page loaded itself again twice');
        else await until(page, 'Private connection on', 200_000);
      }
      const total = performance.now() - started;
      if (!/was counted/.test(opened)) throw new Error('The example gift has not been counted yet.');
      await page.getByText('What this page contacted').click();
      return { opened: needed(told), connect, open: total - connect, total, contacted: await contactedBy(page), outside: [...outside], told, amount: opened };
    } catch (error) { throw Object.assign(error, { step }); }
  });
}
/** The same two reads and one decryption from Node, over a normal connection. The page itself has no way around Nym. */
async function giftDirect() {
  const [{ JsonRpcProvider }, { ZamaSDK }, { createConfig }, { node }, { bscTestnet }, { receiptWallet }, { giftsContract, taz }] = await Promise.all([import('ethers'),
    import('@zama-fhe/sdk'), import('@zama-fhe/sdk/ethers'), import('@zama-fhe/sdk/node'), import('@zama-fhe/sdk/chains'), import('../app/gifts/receipt.ts'), import('../app/gifts/round.ts')]);
  const code = /\\?"example\\?":\\?"([^"\\]+)/.exec(await (await fetch(`${site}/gifts/check`)).text())?.[1];
  if (!code) throw new Error('This build has no example receipt.');
  const { gifts } = await (await fetch(`${site}/events/gifts.json`)).json();
  const started = performance.now();
  const network = 'https://bsc-testnet.bnbchain.org', provider = new JsonRpcProvider(network, 97, { staticNetwork: true });
  const signer = (await receiptWallet(code)).connect(provider), contract = giftsContract(gifts, provider);
  const [handle] = await Promise.all([contract.giftOf(signer.address), contract.answer()]);
  if (/^0x0*$/.test(handle)) throw new Error('The example gift has not been counted yet.');
  const sdk = new ZamaSDK(createConfig({ chains: [{ ...bscTestnet, network }], relayers: { 97: node() }, signer, permitTTL: 1, telemetry: 'off' }));
  try {
    await sdk.permits.grantPermit([gifts]);
    const values = await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: gifts }]);
    return { time: performance.now() - started, amount: `Your gift of ${taz(BigInt(values[handle]))} was counted.` };
  } finally { sdk.terminate(); provider.destroy(); }
}
/** The demo family's payment, up to the point where a real family would sign. The amount and the shop are made up and never printed. */
async function payRun() {
  return visit(async (page, outside, told) => {
    let step = 'connect';
    try {
      await page.addInitScript(() => {
        const seen = window.aegisSeen = { freeze: 0, blocked: [], files: 0 };
        document.addEventListener('securitypolicyviolation', event => seen.blocked.push(event.effectiveDirective));
        let last = performance.now();
        setInterval(() => { const now = performance.now(); seen.freeze = Math.max(seen.freeze, now - last); last = now; }, 20);
      });
      const files = [];
      page.on('response', response => { if (new URL(response.url()).pathname.startsWith('/encryption/')) files.push(response.status()); });
      const started = performance.now();
      await page.goto(`${site}/family?demo`);
      const connect = await until(page, 'Private connection on', 200_000);
      step = 'open the record';
      await until(page, 'Money in your wallet', 420_000);
      if (await page.getByText('Not ready yet', { exact: true }).count()) throw new Error('Zama has not finished the newest amounts. Try again in a few minutes.');
      const open = performance.now() - started - connect;
      const section = page.locator('section', { has: page.getByRole('heading', { name: 'Pay a shop' }) });
      if (await section.getByText('not set up yet').count()) throw new Error('The shops are not set up yet.');
      step = 'prepare the payment';
      await section.getByRole('combobox').selectOption({ index: 3 });
      await section.getByLabel('Amount in UAH').fill('250');
      await section.getByRole('button', { name: 'Pay', exact: true }).click();
      await page.evaluate(() => { window.aegisSeen.freeze = 0; });
      const pressed = performance.now();
      await section.getByRole('button', { name: 'Yes, pay' }).click();
      await until(page, 'This is a public demo family, so nothing was paid.', 480_000);
      const now = performance.now();
      const { freeze, blocked } = await page.evaluate(() => window.aegisSeen);
      await page.getByText('What this page contacted').click();
      return { opened: needed(told), connect, open, pay: now - pressed, total: now - started, freeze, blocked, files, contacted: await contactedBy(page), outside: [...outside], told };
    } catch (error) { throw Object.assign(error, { step }); }
  });
}
/** Encrypts one number on the test page, and records every worker and every address the browser blocked. */
async function encryptRun() {
  return visit(async (page, outside, told) => {
    let step = 'connect';
    try {
      await page.addInitScript(() => {
        const seen = window.aegisSeen = { workers: [], blocked: [] };
        document.addEventListener('securitypolicyviolation', event => seen.blocked.push(event.effectiveDirective));
        const sources = new Map(), create = URL.createObjectURL;
        URL.createObjectURL = blob => { const url = create.call(URL, blob); if (blob instanceof Blob) sources.set(url, blob); return url; };
        const Real = window.Worker;
        window.Worker = class extends Real {
          constructor(url, options) {
            super(url, options);
            const row = { afterSeconds: performance.now() / 1000, from: String(url).startsWith('blob:') ? 'blob' : new URL(url, location.href).pathname, name: options?.name };
            seen.workers.push(row);
            void sources.get(String(url))?.text().then(text => { row.size = text.length; row.code = text.replace(/\s+/g, ' ').slice(0, 400); });
          }
        };
      });
      const started = performance.now();
      const reply = await page.goto(`${site}/encrypt-test`);
      if (reply.status() !== 200) throw new Error('This build has no encryption test page.');
      const connect = await until(page, 'Private connection on', 200_000, /connection failed/);
      step = 'encrypt';
      await page.locator('#aegis-encrypt-test').or(page.getByText('The private connection failed.')).first().waitFor({ timeout: 480_000 });
      if (!await page.locator('#aegis-encrypt-test').count()) throw new Error('The private connection failed.');
      const total = performance.now() - started;
      const result = JSON.parse(await page.locator('#aegis-encrypt-test').innerText());
      if (result.error) result.error = clean(result.error);
      await page.getByText('What this page contacted').click();
      const { workers, blocked } = await page.evaluate(() => window.aegisSeen);
      return { opened: result.ok ? needed(told) : 'failed', connect, total, result, contacted: await contactedBy(page), workers, blocked, outside: [...outside], told };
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
  } else if (values.pay) {
    const done = [];
    for (let i = 0; i < runs; i++) {
      const began = performance.now();
      try {
        const run = await payRun();
        done.push(run);
        console.log(`Visit ${i + 1}: prepared ${run.opened}. ${JSON.stringify({ connect: seconds(run.connect), openRecord: seconds(run.open), preparePayment: seconds(run.pay), total: seconds(run.total),
          longestFreeze: seconds(run.freeze), encryptionFiles: run.files, contacted: run.contacted, outsideNym: run.outside, blockedByBrowser: run.blocked })}`);
        for (const line of run.told) console.log(`   ${JSON.stringify(line)}`);
      } catch (error) {
        console.log(`Visit ${i + 1}: NOT PREPARED. Step: ${error.step}, after ${seconds(performance.now() - began)} s. ${error.message}`);
        for (const line of error.told ?? []) console.log(`   ${JSON.stringify(line)}`);
        process.exitCode = 1;
      }
    }
    console.log(`\nPrepared: ${done.length}/${runs}.${done.length ? ` Median from "Yes, pay": ${seconds(median(done.map(run => run.pay)))} s. Median in total: ${seconds(median(done.map(run => run.total)))} s.` : ''}`);
  } else if (values.encrypt) {
    for (let i = 0; i < runs; i++) {
      const began = performance.now();
      try {
        const run = await encryptRun();
        const { ok, seconds: encrypt, freeze, error } = run.result;
        // Counted from the first connection, so a lost route and its reload are part of the wait.
        const waited = (run.total - run.connect) / 1000, inTime = ok && waited <= 120;
        console.log(`Visit ${i + 1}: ${ok ? `encrypted ${run.opened}` : 'NOT ENCRYPTED'}. ${JSON.stringify({ connect: seconds(run.connect), encryptAfterLastConnection: encrypt.toFixed(1), encryptAfterFirstConnection: waited.toFixed(1), total: seconds(run.total), longestFreeze: freeze.toFixed(2),
          withinTwoMinutes: inTime, contacted: run.contacted, outsideNym: run.outside, blockedByBrowser: run.blocked, error })}`);
        for (const { afterSeconds, ...worker } of run.workers) console.log(`   worker at ${afterSeconds.toFixed(1)} s ${JSON.stringify(worker)}`);
        for (const line of run.told) console.log(`   ${JSON.stringify(line)}`);
        if (!inTime || run.blocked.length) process.exitCode = 1;
      } catch (error) {
        console.log(`Visit ${i + 1}: NOT ENCRYPTED. Step: ${error.step}, after ${seconds(performance.now() - began)} s. ${error.message}`);
        for (const line of error.told ?? []) console.log(`   ${JSON.stringify(line)}`);
        process.exitCode = 1;
      }
    }
  } else {
    const nym = [], normal = [], thing = values.gift ? 'gift' : 'record';
    for (let i = 0; i < runs; i++) {
      const began = performance.now();
      try {
        const run = await (values.gift ? giftRun : demoRun)();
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
      try { if (values.gift) { const { time, amount } = await giftDirect(); normal.push(time); if (nym.length && nym.at(-1).amount !== amount) throw new Error('The two ways showed different amounts'); } else normal.push(await normalRun()); console.log(`Normal visit ${i + 1}: ${seconds(normal.at(-1))}`); }
      catch (error) { console.log(`Normal visit ${i + 1}: FAILED ${error.message}`); process.exitCode = 1; }
    }
    console.log(`\nOpened: ${['first time', 'after a repeated read', 'after a reload'].map(kind => `${kind} ${nym.filter(run => run.opened === kind).length}`).join(', ')}, not at all ${runs - nym.length}.`);
    const dry = nym.map(run => run.dry).filter(Boolean);
    console.log(`\n| Step | Passed | Median seconds |\n| --- | ---: | ---: |`);
    if (nym.length) console.log(`| Connect to Nym | ${nym.length}/${runs} | ${seconds(median(nym.map(run => run.connect)))} |\n| Open the ${thing} through Nym | ${nym.length}/${runs} | ${seconds(median(nym.map(run => run.open)))} |`);
    if (dry.length) console.log(`| Finish the dry run through Nym | ${dry.length}/${nym.length} | ${seconds(median(dry))} |`);
    if (normal.length) console.log(`| Open the ${thing}, normal connection${values.gift ? ', from Node' : ''} | ${normal.length}/${runs} | ${seconds(median(normal))} |`);
  }
} finally { await browser.close(); }
