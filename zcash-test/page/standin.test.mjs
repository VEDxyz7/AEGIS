import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(join(homedir(), 'aegis-zcash-test/page-tools/package.json'));
const { chromium } = require('@playwright/test');

async function withWallet(work) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      const events = new Map();
      const state = { calls: [], errors: {}, maximum: '0.03' };
      window.testWallet = state;
      window.walletEvent = (event) => events.get(event)?.();
      window.noirwallet = {
        isNoirWallet: true,
        version: 'stand-in',
        zcash: {
          on(event, handler) {
            events.set(event, handler);
          },
          removeListener(event) {
            events.delete(event);
          },
          async request({ method, params = [] }) {
            state.calls.push({ method, params: structuredClone(params) });
            const failure = state.errors[method];
            if (failure) throw Object.assign(new Error(failure.message), { code: failure.code });
            if (method === 'zcash_requestAccounts' || method === 'zcash_getAccounts') {
              const { agency } = await (await fetch('/config.json')).json();
              return { shielded: agency, transparent: '' };
            }
            if (method === 'zcash_getBalance') return { shielded: '0.03', transparent: '0', total: '0.03' };
            if (method === 'zcash_getMaxTransfer') return { maxAmount: state.maximum, fee: '0.00002' };
            if (method === 'zcash_sendTransaction') return '1'.repeat(64);
            throw Error('Unexpected stand-in request');
          },
        },
      };
    });
    await page.goto('http://localhost:4010');
    await work(page);
  } finally {
    await browser.close();
  }
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function connect(page) {
  await button(page, 'Connect').click();
  await page
    .getByText('Connected. Write down your receipt code and tick the box, then read balance.', { exact: true })
    .waitFor();
}
async function prepare(page) {
  await page.getByRole('checkbox').check();
  await button(page, 'Read balance').click();
  await page.waitForFunction(() => !document.getElementById('pay').disabled);
}
async function error(page, method, message, code = -32000) {
  await page.evaluate(({ method, message, code }) => (window.testWallet.errors[method] = { message, code }), {
    method,
    message,
    code,
  });
}

test('published adapter connects, reads, preflights the exact memo and sends once', async () =>
  withWallet(async (page) => {
    assert.equal(await button(page, 'Pay 0.005 TAZ').isDisabled(), true);
    await connect(page);
    assert.equal(await page.locator('#balance').innerText(), '');
    await prepare(page);
    const firstMemo = await page.locator('#prepared').innerText();
    await prepare(page);
    assert.equal(await page.locator('#prepared').innerText(), firstMemo);
    await button(page, 'Pay 0.005 TAZ').click();
    await page.getByText('Submitted. Do not send again.', { exact: false }).waitFor();
    const calls = await page.evaluate(() => window.testWallet.calls);
    const sends = calls.filter((c) => c.method === 'zcash_sendTransaction');
    assert.equal(sends.length, 1);
    const sent = sends[0].params[0];
    assert.equal(sent.amount, '0.005');
    assert.equal(sent.fundingSource, 'shielded');
    const checks = calls.filter((c) => c.method === 'zcash_getMaxTransfer');
    assert.equal(checks.length, 3);
    assert.equal(checks[0].params[0].memo, checks[1].params[0].memo);
    for (const call of checks.slice(1)) {
      assert.equal(call.params[0].memo, sent.memo);
      assert.equal(call.params[0].to, sent.to);
    }
    assert.equal(await button(page, 'Pay 0.005 TAZ').isDisabled(), true);
    assert.deepEqual(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length })), {
      local: 0,
      session: 0,
    });
  }));

test('connect and balance display original wallet error text independently', async () =>
  withWallet(async (page) => {
    await error(page, 'zcash_requestAccounts', 'Exact connect error');
    await button(page, 'Connect').click();
    await page.getByText('-32000 Exact connect error', { exact: true }).waitFor();
    await page.evaluate(() => delete window.testWallet.errors.zcash_requestAccounts);
    await connect(page);
    await error(page, 'zcash_getBalance', 'Exact grpc balance error');
    await page.getByRole('checkbox').check();
    await button(page, 'Read balance').click();
    await page.getByText('-32000 Exact grpc balance error', { exact: true }).waitFor();
    assert.equal(await button(page, 'Pay 0.005 TAZ').isDisabled(), true);
    assert.equal(
      await page.evaluate(() => window.testWallet.calls.filter((c) => c.method === 'zcash_sendTransaction').length),
      0
    );
  }));

test('failed or insufficient maximum keeps Pay disabled and sends nothing', async () =>
  withWallet(async (page) => {
    await connect(page);
    await error(page, 'zcash_getMaxTransfer', 'Exact anchor unavailable');
    await page.getByRole('checkbox').check();
    await button(page, 'Read balance').click();
    await page.getByText('-32000 Exact anchor unavailable', { exact: true }).waitFor();
    assert.equal(await button(page, 'Pay 0.005 TAZ').isDisabled(), true);
    await page.evaluate(() => {
      delete window.testWallet.errors.zcash_getMaxTransfer;
      window.testWallet.maximum = '0.004';
    });
    await button(page, 'Read balance').click();
    await page.getByText('Noir can send at most 0.004 TAZ right now.', { exact: true }).waitFor();
    assert.equal(await button(page, 'Pay 0.005 TAZ').isDisabled(), true);
    assert.equal(
      await page.evaluate(() => window.testWallet.calls.filter((c) => c.method === 'zcash_sendTransaction').length),
      0
    );
  }));

test('uncertain payment error stays locked through reconnect and balance reads', async () =>
  withWallet(async (page) => {
    await connect(page);
    await prepare(page);
    await error(page, 'zcash_sendTransaction', 'Exact response lost after broadcast');
    await button(page, 'Pay 0.005 TAZ').click();
    await page.getByText('-32000 Exact response lost after broadcast', { exact: true }).waitFor();
    assert.equal(await button(page, 'Pay 0.005 TAZ').isDisabled(), true);
    await connect(page);
    assert.equal(await button(page, 'Read balance').isDisabled(), true);
    assert.equal(await button(page, 'Pay 0.005 TAZ').isDisabled(), true);
    assert.equal(
      await page.evaluate(() => window.testWallet.calls.filter((c) => c.method === 'zcash_sendTransaction').length),
      1
    );
  }));

test('clear refusal permits a new attempt only after a fresh memo and maximum check', async () =>
  withWallet(async (page) => {
    await connect(page);
    await prepare(page);
    await error(page, 'zcash_sendTransaction', 'Exact refusal', 4001);
    await button(page, 'Pay 0.005 TAZ').click();
    await page.getByText('4001 Exact refusal', { exact: true }).waitFor();
    assert.equal(await button(page, 'Pay 0.005 TAZ').isDisabled(), true);
    const firstMemo = await page.evaluate(
      () => window.testWallet.calls.find((c) => c.method === 'zcash_sendTransaction').params[0].memo
    );
    await page.evaluate(() => delete window.testWallet.errors.zcash_sendTransaction);
    await prepare(page);
    await button(page, 'Pay 0.005 TAZ').click();
    await page.getByText('Submitted. Do not send again.', { exact: false }).waitFor();
    const sends = await page.evaluate(() =>
      window.testWallet.calls.filter((c) => c.method === 'zcash_sendTransaction')
    );
    assert.equal(sends.length, 2);
    assert.notEqual(sends[1].params[0].memo, firstMemo);
  }));

test('server refuses requests for the 127.0.0.1 host', async () => {
  const http = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    const req = http.get('http://localhost:4010', { headers: { Host: '127.0.0.1:4010' } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
  });
  assert.equal(status, 403);
});

test('browser receipt matches the fixed vector and the displayed random code, with acknowledgement required', async () =>
  withWallet(async (page) => {
    await connect(page);
    assert.equal(await button(page, 'Read balance').isDisabled(), true);
    const matches = await page.evaluate(async () => {
      const { receiptWallet } = await import('/app.js');
      const example = await receiptWallet('K7QF-2M9D-XW4R-8TB1');
      const displayed = await receiptWallet(document.getElementById('code').textContent);
      return (
        example.address === '0x814249263C2C0463682fB436Ba1Ba29e2c2B0dB0' &&
        displayed.address === document.getElementById('receipt-address').textContent
      );
    });
    assert.equal(matches, true);
    await prepare(page);
    const memo = await page.evaluate(
      () => window.testWallet.calls.filter((c) => c.method === 'zcash_getMaxTransfer').at(-1).params[0].memo
    );
    assert.equal(memo, 'AEGIS-GIFT-1 ' + (await page.locator('#receipt-address').innerText()));
    await page.getByRole('checkbox').uncheck();
    assert.equal(await button(page, 'Pay 0.005 TAZ').isDisabled(), true);
    assert.deepEqual(
      await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, url: location.href })),
      { local: 0, session: 0, url: 'http://localhost:4010/' }
    );
  }));
