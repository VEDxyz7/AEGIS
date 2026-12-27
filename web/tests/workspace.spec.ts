import { expect, test, type Page } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { Contract, JsonRpcProvider } from 'ethers';

const fixtures = () => JSON.parse(readFileSync('.playwright-fixture.json', 'utf8'));
const shot = '../docs/screenshots';
const names = ['Amber Commons', 'Birch Relief', 'Cedar Table'];
const labels = { Home: 'One shared limit. No shared records.', Activity: 'Programme activity', Registrar: 'Enrol families', Agency: 'Fund a round', Family: 'Your support' };

async function bridge(page: Page) {
  const data = fixtures();
  const rpc = new JsonRpcProvider(data.rpc);
  const signers = await rpc.send('eth_accounts', []) as string[];
  const permits: { addresses: string[]; days: number }[] = [];
  await page.exposeFunction('devWalletRequest', async (method: string, params: unknown[]) => {
    if (method === 'eth_signTypedData_v4' && typeof params[1] === 'string') {
      const { primaryType, message } = JSON.parse(params[1]);
      if (primaryType === 'UserDecryptRequestVerification') {
        permits.push({ addresses: message.contractAddresses.map((address: string) => address.toLowerCase()),
          days: Number(message.durationDays) });
      }
    }
    return rpc.send(method, params);
  });
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, any>;
    let selected = '', chain = '0x7a69', rejection = false;
    const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    const emit = (name: string, value: unknown) => listeners.get(name)?.forEach(fn => fn(value));
    w.__selectWallet = (address: string) => { selected = address; emit('accountsChanged', selected ? [selected] : []); };
    w.__walletChain = (next: string) => { chain = next; emit('chainChanged', chain); };
    w.__rejectWalletRequest = () => { rejection = true; };
    w.ethereum = {
      request: async ({ method, params = [] }: { method: string; params?: unknown[] }) => {
        if (rejection && ['eth_requestAccounts', 'eth_signTypedData_v4', 'eth_sendTransaction'].includes(method)) {
          rejection = false; throw Object.assign(new Error('Request rejected'), { code: 4001 });
        }
        if (method === 'eth_accounts' || method === 'eth_requestAccounts') return selected ? [selected] : [];
        if (method === 'eth_chainId') return chain;
        return w.devWalletRequest(method, params);
      },
      on(name: string, fn: (...args: unknown[]) => void) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name)?.add(fn); },
      removeListener(name: string, fn: (...args: unknown[]) => void) { listeners.get(name)?.delete(fn); },
    };
  });
  const account = (i: number) => page.evaluate(address => (window as any).__selectWallet(address), signers[i] ?? '');
  return { data, rpc, signers, account, permits };
}

async function saveScreenshot(page: Page, label: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.screenshot({ path: `${shot}/${label}.png`, fullPage: label.startsWith('registrar-') });
}

/** During the story on Home the header is hidden. It appears when the keyboard focus reaches it, so the tab is focused first. */
async function select(page: Page, view: string) {
  const tab = page.getByRole('navigation').getByRole('button', { name: view, exact: true });
  await tab.focus();
  await tab.click();
}

test('real development-wallet workflow, denial and session cleanup', async ({ page }) => {
  const { data, rpc, signers, account, permits } = await bridge(page);
  const logs: string[] = [];
  page.on('console', msg => logs.push(msg.text()));
  try {
    await page.goto('/');
    await select(page, 'Registrar');
    await page.getByLabel('Programme', { exact: true }).selectOption('1');
    await page.evaluate(() => (window as any).__rejectWalletRequest());
    await page.getByRole('button', { name: 'Connect wallet' }).click();
    await expect(page.getByText('You declined the wallet request.', { exact: false })).toBeVisible();
    await account(1);
    await page.evaluate(() => (window as any).__walletChain('0x1'));
    await expect(page.getByText('Switch your wallet', { exact: false })).toBeVisible();
    await page.evaluate(() => (window as any).__walletChain('0x7a69'));
    await expect(page.getByRole('button', { name: 'Enrol wallet' })).toBeVisible();
    mkdirSync(shot, { recursive: true });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await saveScreenshot(page, `registrar-${width === 390 ? 'mobile' : 'desktop'}`);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    const households = [[2, true, true, false], [1, true, false, true], [4, false, true, false], [3, false, false, true]];
    for (const [i, [size, ...coverage]] of households.entries()) {
      await page.getByLabel('Family wallet').fill(signers[8 + i]);
      await page.getByLabel('Household size').fill(String(size));
      for (const [a, flag] of coverage.entries()) await page.getByRole('group', { name: names[a] }).getByRole('radio', { name: flag ? 'Yes' : 'No' }).check();
      // A double click must submit once.
      if (i === 0) await page.getByRole('button', { name: 'Enrol wallet' }).dblclick();
      else await page.getByRole('button', { name: 'Enrol wallet' }).click();
      await expect(page.getByText('Family enrolled.', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('aside .big')).toHaveText(String(i + 1));
      await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Lock roster' }).click();
    await page.getByRole('button', { name: 'Confirm lock' }).click();
    await expect(page.getByText('The roster is locked. No more wallets can be added.')).toBeVisible();

    const keeper = await rpc.getSigner(2);
    const aegis = new Contract(data.small, ['function process(uint256,uint32,uint256)', 'function closesAt() view returns(uint64)', 'function settle(uint256)',
      'function token() view returns(address)', 'function receivedOf(uint256) view returns(bytes32)'], keeper);
    for (const a of [0, 1, 2]) {
      await account(5 + a);
      await select(page, 'Agency');
      await expect(page.getByRole('heading', { level: 1, name: names[a] })).toBeVisible();
      if (a === 0) {
        await page.getByRole('button', { name: 'Reveal covered people' }).click();
        await expect(page.locator('aside .big')).toHaveText('3', { timeout: 30_000 });
      }
      await page.getByLabel('Offer per person (UAH)').fill(a === 0 ? '10800' : '12500');
      if (a > 0) {
        await expect(page.getByText('Your offer is above the programme limit.', { exact: false })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Submit encrypted offer' })).toBeDisabled();
        await page.getByLabel('Use the capped rate').check();
      }
      await page.getByRole('button', { name: 'Submit encrypted offer' }).click();
      await page.getByRole('button', { name: 'Confirm funding' }).click({ timeout: 30_000 });
      await expect(page.getByText('Funding confirmed.', { exact: true })).toBeVisible({ timeout: 30_000 });
      await (await aegis.process(a, 0, 4, { gasLimit: 16_777_216 })).wait();
    }
    await select(page, 'Family');
    await expect(page.getByText('This wallet is not enrolled in the selected programme.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'View my payments' })).toHaveCount(0);
    const acl = new Contract('0x50157cffd6bbfa2dece204a89ec419c23ef5755d',
      ['function persistAllowed(bytes32,address) view returns(bool)'], rpc);
    const total = await aegis.receivedOf(1);
    expect(await acl.persistAllowed(total, signers[7])).toBe(false);
    expect(await acl.persistAllowed(total, signers[9])).toBe(true);
    await account(9);
    await page.getByRole('button', { name: 'View my payments' }).click({ timeout: 30_000 });
    await expect(page.locator('.family-story')).toContainText('UAH 10,800', { timeout: 30_000 });
    await expect(page.locator('.family-story')).toContainText('UAH 1,500');
    await expect(page.locator('.family-story .total')).toContainText('UAH 12,300');
    const stored = await page.evaluate(() => ({ local: JSON.stringify(localStorage), session: JSON.stringify(sessionStorage), url: location.href }));
    for (const text of ['10,800', '1,500', '12,300', '10800000000', '1500000000', '12300000000']) {
      expect(JSON.stringify(stored)).not.toContain(text);
      expect(logs.join('\n')).not.toContain(text);
    }
    await account(5);
    await expect(page.locator('.family-story')).toHaveCount(0);
    await select(page, 'Agency');
    await rpc.send('evm_setNextBlockTimestamp', [Number(await aegis.closesAt())]);
    await rpc.send('evm_mine', []);
    await (await aegis.settle(0, { gasLimit: 16_777_216 })).wait();
    await page.getByRole('button', { name: 'Reveal my refund' }).click({ timeout: 30_000 });
    await expect(page.getByText('No refund released. Either everything was spent or the amount is held for privacy. The auditor can confirm.')).toBeVisible({ timeout: 30_000 });
    expect(permits).toEqual([
      { addresses: [data.small.toLowerCase()], days: 1 },
      { addresses: [data.small.toLowerCase(), (await aegis.token()).toLowerCase()], days: 1 },
      { addresses: [(await aegis.token()).toLowerCase()], days: 1 },
    ]);
    await page.reload();
    await expect(page.getByText('No refund released.', { exact: false })).toHaveCount(0);
    await expect(page.locator('.family-story')).toHaveCount(0);
  } finally { rpc.destroy(); }
});

test('public grid, keyboard visibility, contrast and role screenshots', async ({ page }) => {
  const { account, rpc } = await bridge(page);
  mkdirSync(shot, { recursive: true });
  try {
    await page.goto('/');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    const contrast = await page.locator('h1').evaluate(node => {
      const rgb = (v: string) => (v.match(/[0-9.]+/g) || []).slice(0, 3).map(Number);
      const l = (color: string) => rgb(color).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
        .reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
      return (l(getComputedStyle(document.documentElement).backgroundColor) + .05) / (l(getComputedStyle(node).color) + .05);
    });
    expect(contrast).toBeGreaterThan(4.5);
    for (const [width, suffix] of [[1440, 'desktop'], [390, 'mobile']] as const) {
      await page.setViewportSize({ width, height: suffix === 'mobile' ? 844 : 1000 });
      for (const [view, index] of [['Home', -1], ['Activity', -1], ['Agency', 5], ['Family', 8]] as const) {
        await account(index);
        await select(page, view);
        await expect(page.getByRole('heading', { level: 1, name: view === 'Agency' ? names[0] : labels[view] })).toBeVisible();
        if (view === 'Activity') {
          await expect(page.getByRole('button', { name: 'Connect wallet' })).toBeVisible();
          await expect(page.getByRole('table').getByRole('row')).toHaveCount(51);
          await expect(page.getByRole('img', { name: 'Processed' })).toHaveCount(150);
        }
        if (view === 'Family') await expect(page.getByRole('button', { name: 'View my payments' })).toBeVisible();
        const size = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
        expect(size[0]).toBeLessThanOrEqual(size[1]);
        await saveScreenshot(page, `${view === 'Activity' ? 'public' : view.toLowerCase()}-${suffix}`);
      }
    }
  } finally { rpc.destroy(); }
});

const shift = 400_000;
/** Pretends the chain has moved 400,000 blocks past the saved file, and counts every request. */
async function farAhead(page: Page, rpcUrl: string) {
  const counts: Record<string, number> = {};
  let largest = 0;
  await page.route(url => url.href.startsWith(rpcUrl), async route => {
    if (route.request().method() !== 'POST') return route.continue();
    const body = route.request().postDataJSON();
    counts[body.method] = (counts[body.method] ?? 0) + 1;
    if (body.method === 'eth_getLogs') {
      const { fromBlock, toBlock } = body.params[0];
      largest = Math.max(largest, Number(toBlock) - Number(fromBlock) + 1);
    }
    const response = await route.fetch();
    const answer = await response.json();
    if (body.method === 'eth_blockNumber') answer.result = `0x${(Number(answer.result) + shift).toString(16)}`;
    await route.fulfill({ response, json: answer });
  });
  return { counts, largest: () => largest };
}

test('a finished programme needs no log scan 400,000 blocks later, and an open one reads each block once', async ({ page }) => {
  const { data, rpc } = await bridge(page);
  try {
    const { counts, largest } = await farAhead(page, data.rpc);
    await page.goto('/#activity');
    await expect(page.getByRole('img', { name: 'Processed' })).toHaveCount(150);
    await expect(page.getByText('Leftover money moved to the relief treasury')).toBeVisible();
    await expect(page.locator('.summary')).toContainText('UTC');
    const first = { ...counts };
    await page.waitForTimeout(11_000);
    expect(counts.eth_getLogs ?? 0).toBe(0);
    expect(counts).toEqual(first);
    console.log(`Finished programme: ${Object.values(first).reduce((a, b) => a + b, 0)} requests in total, 0 for logs, 0 per refresh.`);

    for (const key of Object.keys(counts)) delete counts[key];
    await page.getByLabel('Programme', { exact: true }).selectOption('1');
    await expect.poll(() => counts.eth_getLogs ?? 0, { timeout: 30_000 }).toBeGreaterThanOrEqual(80);
    await expect(page.locator('.summary')).toContainText('UTC');
    const scan = counts.eth_getLogs;
    expect(scan).toBeLessThanOrEqual(82);
    expect(largest()).toBeLessThanOrEqual(5_000);
    await rpc.send('evm_mine', []);
    await expect.poll(() => counts.eth_getLogs, { timeout: 15_000 }).toBe(scan + 1);
    console.log(`Open programme: ${scan} log requests to catch up, then 1 per refresh.`);
  } finally { rpc.destroy(); }
});

test('saved activity appears before and without any network answer', async ({ page }) => {
  const { data, rpc } = await bridge(page);
  try {
    await page.route(url => url.href.startsWith(data.rpc), route => route.abort());
    await page.goto('/#activity');
    await expect(page.getByRole('img', { name: 'Processed' })).toHaveCount(150);
    await expect(page.getByText('You are seeing the last saved activity.', { exact: false })).toBeVisible();
  } finally { rpc.destroy(); }
});

test('home explains the problem with the simulation figures and works by keyboard', async ({ page }) => {
  const { rpc } = await bridge(page);
  try {
    const response = await page.goto('/');
    expect(response!.headers()['cross-origin-opener-policy']).toBe('same-origin');
    expect(response!.headers()['cross-origin-embedder-policy']).toBe('require-corp');
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
    await expect(page.getByText('Overlap is a proven, multi-million-dollar problem.', { exact: false })).toBeVisible();
    await expect(page.getByText('That is UAH 10,800 over the limit.', { exact: false })).toBeVisible();
    await expect(page.getByText('Pays exactly UAH 1,500.', { exact: false })).toBeVisible();
    const lead = JSON.parse(readFileSync('../simulation/results.json', 'utf8')).baseline
      .find((item: any) => item.partialShare === 25 && item.firstShare === 50);
    for (const policy of lead.policies) {
      await expect(page.getByRole('row', { name: policy.policy })).toContainText(
        `UAH ${policy.aboveLimit.median.toLocaleString('en-GB')}UAH ${policy.stillOwed.median.toLocaleString('en-GB')}${policy.visibleRecords.median}`);
    }
    for (const who of ['Family', 'Agency', 'Registrar', 'Auditor', 'Public']) await expect(page.getByRole('rowheader', { name: who, exact: true })).toBeVisible();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'See live activity' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Programme activity' })).toBeVisible();
    for (const view of ['Family', 'Agency', 'Registrar']) {
      await select(page, view);
      await expect(page.locator('.empty')).toBeVisible();
    }
  } finally { rpc.destroy(); }
});

test('a judge opens the demo family without a wallet and is refused another family', async ({ page }) => {
  const { data, rpc, signers } = await bridge(page);
  const sent: string[] = [];
  page.on('request', request => { if (request.url().startsWith(data.rpc)) sent.push(request.postData() ?? ''); });
  try {
    const before = await rpc.send('eth_getTransactionCount', [signers[50], 'pending']);
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'View as a demo family' })).toHaveAttribute('href', '/family?demo');
    await select(page, 'Family');
    await page.getByRole('button', { name: 'View as a demo family' }).click();
    await expect(page.getByText('Normal connection.', { exact: true })).toBeVisible();
    await expect(page.getByText('public test key for a synthetic family', { exact: false })).toBeVisible();
    const story = page.locator('.family-story');
    await expect(story).toBeVisible({ timeout: 60_000 });
    await expect(story.locator('dd')).toHaveText(['UAH 10,800', 'UAH 1,500', 'UAH 12,300', 'UAH 12,300']);
    await page.getByText('Private receipts').click();
    await expect(page.locator('details li')).toHaveCount(3);
    await page.getByRole('button', { name: 'Try to open another family’s payment' }).click();
    await expect(page.getByText('Refused. Only the family that received a payment can open it', { exact: false })).toBeVisible({ timeout: 60_000 });
    for (const [width, suffix] of [[1440, 'desktop'], [390, 'mobile']] as const) {
      await page.setViewportSize({ width, height: suffix === 'mobile' ? 844 : 1000 });
      const size = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      expect(size[0]).toBeLessThanOrEqual(size[1]);
      await saveScreenshot(page, `demo-family-${suffix}`);
    }
    expect(sent.join()).not.toMatch(/eth_send(Raw)?Transaction/);
    expect(await rpc.send('eth_getTransactionCount', [signers[50], 'pending'])).toBe(before);
    const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href]));
    expect(stored).not.toMatch(/10,?800|1,?500|12,?300/);
    await select(page, 'Activity');
    await expect(story).toHaveCount(0);
  } finally { rpc.destroy(); }
});

test('the demo family opens over the private connection, and its collection is a dry run', async ({ page }) => {
  const { data, rpc, signers } = await bridge(page);
  const direct: string[] = [], tunnelled: string[] = [];
  page.on('request', request => { if (request.url().startsWith(data.rpc)) direct.push(request.url()); });
  page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
    const { url, body } = JSON.parse(String(payload));
    if (url && body) for (const { method } of [JSON.parse(Buffer.from(body, 'base64').toString())].flat()) tunnelled.push(`${new URL(url).host} ${method}`);
  }));
  try {
    const before = await rpc.send('eth_getTransactionCount', [signers[50], 'pending']);
    await page.goto('/');
    direct.length = 0;
    await page.getByRole('link', { name: 'View as a demo family' }).click();
    await page.waitForURL('**/family?demo');
    direct.length = 0;
    await expect(page.locator('.family-story dd')).toHaveText(['UAH 12,300', 'UAH 10,800', 'UAH 1,500', 'UAH 0', 'UAH 12,300'], { timeout: 60_000 });
    await page.getByRole('button', { name: 'Get my cash' }).click();
    await page.getByRole('button', { name: 'Yes, give it to Corner Shop (demo)' }).click();
    await expect(page.getByText('This is a public demo family, so nothing was sent.')).toBeVisible({ timeout: 30_000 });
    expect(tunnelled.some(call => call.endsWith('eth_estimateGas'))).toBe(true);
    expect(tunnelled.join()).not.toMatch(/sponsor\.test|eth_send/);
    expect(direct).toEqual([]);
    expect(await rpc.send('eth_getTransactionCount', [signers[50], 'pending'])).toBe(before);
  } finally { rpc.destroy(); }
});

test('the demo key signs decryption permits only', async () => {
  const { ReadOnlyWallet } = await import('../app/chain');
  const wallet = new ReadOnlyWallet(`0x${'1'.repeat(64)}`);
  const refused = /only approves decryption requests/;
  await expect(wallet.sendTransaction()).rejects.toThrow(refused);
  await expect(wallet.signTransaction()).rejects.toThrow(refused);
  await expect(wallet.signMessage()).rejects.toThrow(refused);
  await expect(wallet.signTypedData({}, { Permit: [{ name: 'value', type: 'uint256' }] }, { value: 1 })).rejects.toThrow(refused);
  await expect(wallet.signTypedData({}, { UserDecryptRequestVerification: [{ name: 'value', type: 'uint256' }] }, { value: 1 })).resolves.toMatch(/^0x/);
});
