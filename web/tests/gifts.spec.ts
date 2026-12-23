import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanCode, receiptWallet } from '../app/gifts/receipt';
import { rateText, taz } from '../app/gifts/round';
import { saveGiftRound } from '../scripts/sync-gifts.mjs';
import { ask, fixtures, slowly, watch } from './watch';

// Made up for local tests. See contracts/scripts/local-web-fixture.ts. The first one is the public example.
const EXAMPLE = 'K7QF-2M9D-XW4R-8TB1', SECOND = 'K7QF-2M9D-XW4R-8TB2', UNKNOWN = '0000-0000-0000-0000';
const YES = 'Families were paid at least the value of these gifts: Yes.';
const NOT_COUNTED = 'This gift has not been counted yet. Gifts are counted in groups, so try again later.';
const input = (page: Page) => page.getByLabel('Type your receipt code.', { exact: false });
const connected = (page: Page) => expect(page.getByText('Private connection on', { exact: false })).toBeVisible({ timeout: 60_000 });
async function enter(page: Page, code: string) {
  await input(page).fill(code);
  await page.getByRole('button', { name: 'Check my gift' }).click();
}
const counted = (page: Page, amount: string) => expect(page.getByText(`Your gift of ${amount} TAZ was counted.`)).toBeVisible({ timeout: 60_000 });

/** Everything this tab kept or shows, as one lower-case text. */
async function traces(page: Page) {
  const kept = await page.evaluate(async () => {
    const stores = await Promise.all((await indexedDB.databases()).map(({ name }) => new Promise<unknown>(resolve => {
      const open = indexedDB.open(name!);
      open.onerror = () => resolve(name);
      open.onsuccess = () => {
        const names = [...open.result.objectStoreNames], found: unknown[] = [name, names];
        if (!names.length) { open.result.close(); resolve(found); return; }
        const reading = open.result.transaction(names);
        for (const store of names) { const all = reading.objectStore(store).getAll(); all.onsuccess = () => found.push(all.result); }
        reading.oncomplete = () => { open.result.close(); resolve(found); };
      };
    })));
    const caches = await window.caches.keys();
    return JSON.stringify([location.href, document.cookie, { ...localStorage }, { ...sessionStorage }, history.state, stores, caches]);
  });
  const typed = await page.locator('input').evaluateAll(all => all.map(one => (one as HTMLInputElement).value));
  return [kept, await page.content(), await page.locator('body').innerText(), ...typed].join('\n').toLowerCase();
}
/** The ways a code, its key and its address could be written down. */
async function secretsOf(code: string) {
  const { address, privateKey } = await receiptWallet(code);
  return [code, code.replaceAll('-', ''), privateKey.slice(2), address.slice(2)].map(text => text.toLowerCase());
}

test('the website uses exactly the receipt code of the operator commands', async () => {
  expect(readFileSync('app/gifts/receipt.ts', 'utf8')).toBe(readFileSync('../contracts/scripts/receipt.ts', 'utf8'));
  for (const code of [EXAMPLE, 'k7qf 2m9d xw4r 8tb1', 'K7QF2M9DXW4R8TBI']) expect((await receiptWallet(code)).address).toBe('0x814249263C2C0463682fB436Ba1Ba29e2c2B0dB0');
  expect(() => cleanCode('K7QF-2M9D-XW4R-8TB')).toThrow();
  expect([taz(500_000n), taz(100_000_000n), taz(1n), taz(0n), rateText(1_000n)]).toEqual(['0.005 TAZ', '1 TAZ', '0.00000001 TAZ', '0 TAZ', '1 TAZ = 100,000 test tokens']);
});

test('only the public addresses of a gift round are copied, and an unfinished start copies nothing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aegis-gifts-')), target = join(dir, 'gifts.json');
  try {
    const record = { ...fixtures().gifts.finished, extra: 'private' };
    expect(saveGiftRound({ ...record, gifts: undefined }, target)).toBe(false);
    expect(existsSync(target)).toBe(false);
    expect(saveGiftRound(record, target)).toBe(true);
    const { chainId, programme, gifts, startBlock } = record;
    expect(JSON.parse(readFileSync(target, 'utf8'))).toEqual({ chainId, programme, gifts, startBlock });
    expect(() => saveGiftRound({ ...record, gifts: '0x1234' }, target)).toThrow(/not valid/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a build refuses an example receipt that is not a code, without printing it', async () => {
  const build = (code: string) => {
    const program = `const { registerHooks } = await import('node:module');
      registerHooks({ resolve: (name, context, next) => next(name === './gifts/receipt' ? './gifts/receipt.ts' : name, context) });
      (await import('./app/config.ts')).giftSettings();`;
    try { execFileSync(process.execPath, ['--input-type=module', '-e', program], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, NEXT_PUBLIC_CHAIN_ID: '97', NEXT_PUBLIC_EXAMPLE_RECEIPT: code } }); return 'built'; }
    catch (error) { return String((error as { stderr: string }).stderr); }
  };
  expect(build(EXAMPLE)).toBe('built');
  expect(build('')).toBe('built');
  const refused = build('K7QF-2M9D-WRONG');
  expect(refused).toContain('NEXT_PUBLIC_EXAMPLE_RECEIPT must be a receipt code');
  expect(refused).not.toContain('K7QF-2M9D-WRONG');
});

test('the public page shows a finished round, an unfinished round and no round', async ({ page }) => {
  await page.goto('/#activity');
  await page.getByRole('link', { name: 'See the private gifts' }).click();
  await expect(page).toHaveURL(/\/gifts$/);
  await expect(page.getByText('Donors give in Zcash, so nobody can see who gave. Each donor can check that their own gift was counted. Everyone can check that families were paid at least the full value of the gifts.')).toBeVisible();
  await expect(page.getByText('The agency is made up, the coins are test coins and the exchange rate is made up.', { exact: false })).toBeVisible();
  const row = (name: string) => page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) }).getByRole('cell');
  await expect(page.getByText(YES)).toBeVisible({ timeout: 30_000 });
  await expect(row('Gifts counted')).toHaveText('6');
  await expect(row('Counting')).toHaveText('Closed');
  await expect(row('Made-up exchange rate')).toHaveText('1 TAZ = 100,000 test tokens');
  await expect(row('Total of all gifts')).toHaveText('0.04845 TAZ');
  // Giving stays on Agent 2's local page, so no Zcash address may appear here.
  expect(await page.content()).not.toMatch(/utest1|uregtest1|ztestsapling|\btm[1-9A-HJ-NP-Za-km-z]{33}\b|zcash:/);
  await expect(page.getByRole('link', { name: 'Check my gift' })).toHaveAttribute('href', '/gifts/check');

  const open = readFileSync('public/test-events/gifts-open.json', 'utf8');
  await page.route('**/test-events/gifts.json', route => route.fulfill({ contentType: 'application/json', body: open }));
  await page.reload();
  await expect(page.getByText('Families were paid at least the value of these gifts: Not answered yet.')).toBeVisible({ timeout: 30_000 });
  await expect(row('Gifts counted')).toHaveText('3');
  await expect(row('Counting')).toHaveText('Still open');
  await expect(row('Made-up exchange rate')).toHaveText('Set when counting closes');
  await expect(row('Total of all gifts')).toHaveText('Not opened by the agency');

  for (const answer of [{ status: 404 }, { json: { ...JSON.parse(open), chainId: 97 } }]) {
    await page.route('**/test-events/gifts.json', route => route.fulfill(answer));
    await page.reload();
    await expect(page.getByText('No gift round is live yet.')).toBeVisible({ timeout: 30_000 });
  }
  await page.route('**/test-events/gifts.json', route => route.fulfill({ status: 500 }));
  await page.reload();
  await expect(page.getByText('The gift round could not be loaded.', { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('No gift round is live yet.')).toHaveCount(0);
});

test('the example receipt opens its gift over the private connection', async ({ page }) => {
  const { calls, direct, sent } = await watch(page);
  await page.goto('/gifts/check');
  await page.getByRole('button', { name: 'Try an example receipt' }).click();
  await counted(page, '0.005');
  await expect(page.getByText(YES)).toBeVisible();
  // The same code by hand, in small letters, with spaces and without dashes.
  for (const typed of ['k7qf 2m9d xw4r 8tb1', 'K7QF2M9DXW4R8TB1']) {
    await enter(page, typed);
    await expect(input(page)).toHaveValue('');
    await counted(page, '0.005');
  }
  await page.getByText('What this page contacted').click();
  await expect(page.locator('details')).toContainText(new URL(fixtures().rpc).host);
  expect(new Set(calls.map(({ host }) => host))).toEqual(new Set([new URL(fixtures().rpc).host]));
  expect(sent()).toEqual([]);
  expect(direct).toEqual([]);
});

test('a code that was never counted says so, and a wrong code sends nothing', async ({ page }) => {
  const { calls, direct } = await watch(page);
  await page.goto('/gifts/check');
  await connected(page);
  await expect.poll(() => calls.length).toBe(1);
  for (const wrong of ['K7QF-2M9D-XW4R-8TB', 'K7QF-2M9D-XW4R-8TBU', 'hello', '']) {
    await enter(page, wrong);
    await expect(page.getByText('That receipt code isn’t right. It has 16 letters and digits.')).toBeVisible();
    await expect(input(page)).toHaveValue('');
  }
  await page.waitForTimeout(1_000);
  // Only the greeting that every visit sends.
  expect(calls).toEqual([{ host: new URL(fixtures().rpc).host, method: 'eth_blockNumber' }]);
  await enter(page, UNKNOWN);
  await expect(page.getByText(NOT_COUNTED)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('was counted.')).toHaveCount(0);
  expect(direct).toEqual([]);
});

test('the code, its key and its address stay nowhere, and the page keeps nothing after the visitor leaves', async ({ page }) => {
  const secrets = await secretsOf(SECOND), logs: string[] = [], addresses: string[] = [];
  page.on('console', message => logs.push(message.text().toLowerCase()));
  page.on('pageerror', error => logs.push(String(error).toLowerCase()));
  page.on('request', request => addresses.push(`${request.url()} ${request.postData() ?? ''}`.toLowerCase()));
  const { direct } = await watch(page);
  const clean = async (when: string) => {
    const everything = [await traces(page), ...logs, ...addresses].join('\n');
    for (const secret of secrets) expect(everything.includes(secret), `a secret was found ${when}`).toBe(false);
  };
  await page.goto('/gifts/check');
  await connected(page);
  await input(page).fill(SECOND);
  // Typed but not sent: it may be in the input and nowhere in the page's HTML.
  expect((await page.content()).toLowerCase()).not.toContain(SECOND.toLowerCase());
  await page.getByRole('button', { name: 'Check my gift' }).click();
  await counted(page, '0.00623');
  await clean('after the result');

  await input(page).fill(SECOND);
  // This search does find a code that is there.
  expect(await traces(page)).toContain(secrets[0]);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await expect(page.getByText('0.00623', { exact: false })).toHaveCount(0);
  await clean('after leaving');
  expect(direct).toEqual([]);
});

test('an error clears the code, and the gift opens on the next try', async ({ page }) => {
  let refuse = true;
  const { direct } = await watch(page, ({ method }) => refuse && method === 'eth_call' ? { error: { code: -32000, message: 'no answer' } } : undefined);
  await page.goto('/gifts/check');
  await connected(page);
  await enter(page, SECOND);
  await expect(page.getByText('Your gift could not be opened. Type your code and try again.')).toBeVisible({ timeout: 60_000 });
  await expect(input(page)).toHaveValue('');
  const left = await traces(page);
  for (const secret of await secretsOf(SECOND)) expect(left.includes(secret)).toBe(false);
  refuse = false;
  await enter(page, SECOND);
  await counted(page, '0.00623');
  expect(direct).toEqual([]);
});

test('nothing leaves the gift check except through the tunnel', async ({ page }) => {
  let hold = () => {};
  const held = new Promise<boolean>(resolve => { hold = () => resolve(true); });
  const { rpc, direct } = await watch(page, undefined, () => held);
  await page.goto('/gifts/check');
  await expect(page.getByText('Connecting privately.', { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(await ask(page, rpc)).toBe('threw tunnel');
  hold();
  await connected(page);
  expect(await ask(page, rpc)).toBe('0x7a69');
  for (const other of ['https://example.com', 'http://sponsor.test']) expect(await ask(page, other)).toBe('threw blocked');
  const blocked = await page.evaluate(async target => {
    const found: string[] = [];
    document.addEventListener('securitypolicyviolation', event => found.push(event.effectiveDirective));
    const request = new XMLHttpRequest(); request.open('POST', target); request.send('{}');
    new Image().src = `${target}/pixel.png`;
    navigator.sendBeacon(target, '{}');
    await new Promise(resolve => setTimeout(resolve, 1_000));
    return found.sort();
  }, rpc);
  expect(blocked).toEqual(['connect-src', 'connect-src', 'img-src']);
  expect(direct.filter(url => !url.startsWith(rpc))).toEqual([]);
});

for (const fate of ['lost', 'silent'] as const) {
  test(`a ${fate} read of a gift is asked once more through the tunnel`, async ({ page }) => {
    let dropped = 0;
    const { tunnel, messages, direct } = await watch(page, ({ method }) => method === 'eth_call' && !dropped ? (dropped = messages.length, fate) : undefined);
    await page.goto('/gifts/check');
    await connected(page);
    await enter(page, EXAMPLE);
    await counted(page, '0.005');
    const first = JSON.stringify(messages[dropped - 1]);
    expect(messages.slice(dropped).some(message => JSON.stringify(message) === first)).toBe(true);
    expect(tunnel.attempts).toBe(1);
    expect(direct).toEqual([]);
  });
}

test('a gift check whose connection fails once gets one new route', async ({ page }) => {
  const { tunnel, direct } = await watch(page, undefined, attempt => attempt > 1 && slowly());
  await page.goto('/gifts/check');
  await expect(page.getByText('Trying another private route.', { exact: false })).toBeVisible({ timeout: 30_000 });
  await connected(page);
  expect(tunnel.attempts).toBe(2);
  await expect(page.getByText('so it needs your code again', { exact: false })).toBeVisible();
  await enter(page, EXAMPLE);
  await counted(page, '0.005');
  expect(await page.evaluate(() => JSON.stringify([location.href, history.state]))).not.toContain('aegisSecondTry');
  expect(direct).toEqual([]);
});

test('a gift check whose connection stops midway asks for the code again', async ({ page }) => {
  let cut = false;
  const watched = await watch(page, ({ method }) => {
    if (method !== 'eth_call' || cut) return undefined;
    cut = true; void watched.tunnel.socket!.close(); return {};
  }, attempt => attempt === 1 || slowly());
  await page.goto('/gifts/check');
  await connected(page);
  await enter(page, SECOND);
  await expect(page.getByText('Trying another private route.', { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(input(page)).toHaveValue('');
  await connected(page);
  const left = await traces(page);
  for (const secret of await secretsOf(SECOND)) expect(left.includes(secret)).toBe(false);
  await enter(page, SECOND);
  await counted(page, '0.00623');
  // A result stays on the screen when the connection ends later.
  await watched.tunnel.socket!.close();
  await expect(page.getByText('The private connection has ended.', { exact: false })).toBeVisible({ timeout: 30_000 });
  await counted(page, '0.00623');
  expect(watched.tunnel.attempts).toBe(2);
  expect(watched.direct).toEqual([]);
});

test('a gift check whose connection fails twice stops, and never goes around Nym', async ({ page }) => {
  const { calls, tunnel, direct, rpc } = await watch(page, undefined, attempt => attempt > 2);
  await page.goto('/gifts/check');
  await expect(page.getByText('The private connection failed.', { exact: false })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3_000);
  expect(tunnel.attempts).toBe(2);
  expect(calls).toEqual([]);
  expect(await ask(page, rpc)).toBe('threw tunnel');
  await expect(input(page)).toHaveCount(0);
  await expect(page.getByRole('button')).toHaveText(['Try again']);
  await page.getByRole('button', { name: 'Try again' }).click();
  await enter(page, EXAMPLE);
  await counted(page, '0.005');
  expect(tunnel.attempts).toBe(3);
  expect(direct).toEqual([]);
});

test('the gift check asks for no code when there is no round', async ({ page }) => {
  const { tunnel } = await watch(page);
  await page.route('**/test-events/gifts.json', route => route.fulfill({ status: 404 }));
  await page.goto('/gifts/check');
  await expect(page.getByText('No gift round is live yet.')).toBeVisible({ timeout: 30_000 });
  await expect(input(page)).toHaveCount(0);
  expect(tunnel.attempts).toBe(0);
});
