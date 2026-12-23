import { chromium, expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createCipheriv, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Contract, HDNodeWallet, Interface, JsonRpcProvider, getBytes, scrypt, toUtf8Bytes } from 'ethers';
import { combine } from '../app/family/combine';
import { repeatReads } from '../app/family/repeat';

const fixtures = () => JSON.parse(readFileSync('.playwright-fixture.json', 'utf8'));
// The public development phrase every local Hardhat node uses.
const wallet = (index: number) => HDNodeWallet.fromPhrase('test '.repeat(11) + 'junk', undefined, `m/44'/60'/0'/0/${index}`);
const PIN = '04291735';
/** A card made here, apart from the operator command, so both sides are held to the written format. */
async function cardLink(index: number) {
  const salt = randomBytes(16), nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getBytes(await scrypt(toUtf8Bytes(PIN), salt, 131_072, 8, 1, 32)), nonce);
  return `/family#card=${Buffer.concat([salt, nonce, cipher.update(getBytes(wallet(index).privateKey)), cipher.final(), cipher.getAuthTag()]).toString('hex')}`;
}
/** A card from the real operator command. Family 10 is account 17. */
function operatorCard() {
  const text = execFileSync(process.execPath, ['scripts/wallet-cli.ts', 'card', '--family', '10', '--site', 'http://127.0.0.1:3022'],
    { cwd: '../contracts', encoding: 'utf8', env: { ...process.env, AEGIS_TEST_MNEMONIC: 'test '.repeat(11) + 'junk' } });
  return { link: /^http\S+$/m.exec(text)![0], pin: /^PIN: (\d{4} \d{4})$/m.exec(text)![1] };
}
async function enter(page: Page, pin = PIN) {
  await page.getByLabel('Enter the PIN for your card').fill(pin);
  await page.getByRole('button', { name: 'Open my record' }).click();
}
async function openCard(page: Page, index: number) { await page.goto(await cardLink(index)); await enter(page); }
const values = (page: Page) => page.locator('.family-story dd');
type Call = { host: string; method: string };
type Question = { id: number; method: string };

/** What a test can do to a message: replace the reply, lose the request, stay silent, or deliver it and lose only the reply. */
type Fate = object | 'lost' | 'silent' | 'reply lost' | 'reply silent' | undefined;
/** Watches the stand-in tunnel. One message can hold several calls. `connect` may refuse or delay the nth connection. The stand-in is not Nym. */
async function watch(page: Page, answer: (call: Call) => Fate = () => undefined, connect: (attempt: number) => boolean | Promise<boolean> = () => true) {
  const { rpc } = fixtures();
  const calls: Call[] = [], messages: Call[][] = [], direct: string[] = [];
  const tunnel: { socket?: WebSocketRoute; attempts: number } = { attempts: 0 };
  page.on('request', request => { if (!/^(http:\/\/127\.0\.0\.1:3022\/|data:|blob:)/.test(request.url())) direct.push(request.url()); });
  await page.routeWebSocket('ws://127.0.0.1:3998', async socket => {
    tunnel.socket = socket;
    if (!await connect(++tunnel.attempts)) { void socket.close(); return; }
    const server = socket.connectToServer(), dropped = new Set<number>();
    server.onMessage(message => { if (!dropped.has(JSON.parse(String(message)).id)) socket.send(message); });
    socket.onMessage(message => {
      const { id, url, body } = JSON.parse(String(message));
      const request = JSON.parse(Buffer.from(body, 'base64').toString()) as Question | Question[];
      const list = [request].flat().map(({ method }) => ({ host: new URL(url).host, method }));
      calls.push(...list); messages.push(list);
      const replies = list.map(answer), fate = replies.find(reply => typeof reply === 'string');
      if (fate) {
        if (fate.startsWith('reply')) { dropped.add(id); server.send(message); }
        if (fate.endsWith('lost')) socket.send(JSON.stringify({ id, error: 'pooled connection failed' }));
        return;
      }
      if (!replies.some(Boolean)) { server.send(message); return; }
      const answers = [request].flat().map((question, i) => ({ jsonrpc: '2.0', id: question.id, ...(replies[i] as object ?? { error: { code: -32000, message: 'no answer' } }) }));
      socket.send(JSON.stringify({ id, status: 200, headers: [['content-type', 'application/json']],
        body: Buffer.from(JSON.stringify(Array.isArray(request) ? answers : answers[0])).toString('base64') }));
    });
  });
  return { rpc, calls, messages, direct, tunnel, sent: () => calls.filter(call => call.method === 'eth_sendRawTransaction') };
}

/** All tests share one chain, so each change is undone at the end. */
async function onChain(work: (chain: JsonRpcProvider) => Promise<void>) {
  const chain = new JsonRpcProvider(fixtures().rpc, 31337, { staticNetwork: true });
  const snapshot = await chain.send('evm_snapshot', []);
  try { await work(chain); } finally { await chain.send('evm_revert', [snapshot]); chain.destroy(); }
}

const ask = (page: Page, url: string) => page.evaluate(async target => {
  try {
    const reply = await fetch(target, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }) });
    return (await reply.json()).result as string;
  } catch (error) { return `threw ${(error as Error).message}`; }
}, url);

test('nothing leaves the page except through the tunnel', async ({ page }) => {
  const { rpc, direct } = await watch(page);
  await page.goto('/family');
  await expect(page.getByText('Open the link on your family card.', { exact: false })).toBeVisible();
  expect(await ask(page, rpc)).toBe('threw tunnel');
  await page.goto('about:blank');
  await page.goto(await cardLink(17));
  await expect(page.getByText('Private connection on', { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(await ask(page, rpc)).toBe('0x7a69');
  expect(await ask(page, 'https://example.com')).toBe('threw blocked');

  const blocked = await page.evaluate(async target => {
    const found: string[] = [];
    document.addEventListener('securitypolicyviolation', event => found.push(`${event.effectiveDirective} ${new URL(event.blockedURI).origin}`));
    const request = new XMLHttpRequest();
    const failed = new Promise(resolve => { request.onerror = resolve; });
    request.open('POST', target); request.send('{}');
    const image = new Image();
    const broken = new Promise(resolve => { image.onerror = resolve; });
    image.src = `${target}/pixel.png`;
    navigator.sendBeacon(target, '{}');
    await Promise.all([failed, broken]);
    await new Promise(resolve => setTimeout(resolve, 500));
    return found.sort();
  }, rpc);
  expect(blocked).toEqual([`connect-src ${rpc}`, `connect-src ${rpc}`, `img-src ${rpc}`]);
  expect(direct.filter(url => !url.startsWith(rpc))).toEqual([]);
});

test('a family card opens the record and leaves no key behind', async ({ page }) => {
  const { direct, sent } = await watch(page);
  await openCard(page, 17);
  await expect(values(page)).toHaveText(['UAH 12,300', 'UAH 10,800', 'UAH 1,500', 'UAH 0', 'UAH 12,300'], { timeout: 60_000 });
  await expect(page.getByText('Your limit is UAH 12,300. You had already received UAH 10,800, so this payment was UAH 1,500.')).toBeVisible();
  await expect(page.getByText('Made-up families and test money.', { exact: false })).toBeVisible();
  const { privateKey, address } = wallet(17);
  const left = await page.evaluate(() => JSON.stringify([location.href, { ...localStorage }, { ...sessionStorage }, history.state]) + document.body.innerText);
  expect(left.toLowerCase()).not.toContain(privateKey.slice(2).toLowerCase());
  expect(await page.evaluate(() => location.href)).toMatch(/\/family$/);
  await page.getByText('What this page contacted').click();
  const panel = page.locator('details');
  await expect(panel).toContainText(new URL(fixtures().rpc).host);
  expect((await panel.innerText()).toLowerCase()).not.toContain(address.slice(2).toLowerCase());
  expect(direct).toEqual([]);
  expect(sent()).toEqual([]);
});

test('a card opens only with its PIN, and nothing about the family is sent before that', async ({ page }) => {
  const { calls, direct } = await watch(page);
  const { link, pin } = operatorCard();
  await page.goto(link);
  // The page connects while it waits for the PIN.
  await expect(page.getByLabel('Enter the PIN for your card')).toBeVisible();
  await expect(page.getByText('Private connection on', { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => location.href)).toMatch(/\/family$/);
  await expect(page.getByRole('button', { name: 'Open my record' })).toBeDisabled();
  await enter(page, pin === '0000 0000' ? '0000 0001' : '0000 0000');
  await expect(page.getByText('That PIN isn’t right. Try again.')).toBeVisible({ timeout: 30_000 });
  await expect(values(page)).toHaveCount(0);
  expect(calls).toEqual([{ host: new URL(fixtures().rpc).host, method: 'eth_blockNumber' }]);
  await enter(page, pin);
  await expect(values(page)).toHaveText(['UAH 12,300', 'UAH 10,800', 'UAH 1,500', 'UAH 0', 'UAH 12,300'], { timeout: 60_000 });
  await expect(page.getByLabel('Enter the PIN for your card')).toHaveCount(0);
  expect(direct).toEqual([]);
});

test('a link that holds a plain key is refused', async ({ page }) => {
  const { calls, direct } = await watch(page);
  for (const card of [wallet(17).privateKey.slice(2), 'ab'.repeat(75), '']) {
    await page.goto('about:blank');
    await page.goto(`/family#card=${card}`);
    await expect(page.getByText('This card link can’t be used. Ask for a new card with a PIN.')).toBeVisible();
    await expect(page.getByLabel('Enter the PIN for your card')).toHaveCount(0);
    expect(await page.evaluate(() => location.href)).toMatch(/\/family$/);
  }
  await page.waitForTimeout(1_000);
  expect(calls).toEqual([]);
  expect(direct).toEqual([]);
});

test('Chrome keeps the encrypted link in its history, and never the key', async ({ baseURL }) => {
  const profile = mkdtempSync(join(tmpdir(), 'aegis-chrome-'));
  try {
    const context = await chromium.launchPersistentContext(profile, { channel: 'chrome', baseURL });
    const { link, pin } = operatorCard();
    try {
      const page = context.pages()[0] ?? await context.newPage();
      await page.goto(link);
      await enter(page, pin);
      await expect(values(page).first()).toHaveText('UAH 12,300', { timeout: 60_000 });
    } finally { await context.close(); }
    const history = readFileSync(join(profile, 'Default', 'History')).toString('latin1');
    // Finding the encrypted card proves this file recorded the visit.
    expect(history.includes(link.split('#card=')[1])).toBe(true);
    const key = wallet(17).privateKey.slice(2), raw = Buffer.from(key, 'hex').toString('latin1');
    for (const name of readdirSync(profile, { recursive: true, encoding: 'utf8' })) {
      const path = join(profile, name);
      if (!statSync(path, { throwIfNoEntry: false })?.isFile()) continue;
      const text = readFileSync(path).toString('latin1');
      expect(text.toLowerCase().includes(key) || text.includes(raw), `${name} holds the key`).toBe(false);
    }
  } finally { rmSync(profile, { recursive: true, force: true }); }
});

/** Slow enough for the message about a new route to be seen. */
const slowly = () => new Promise<boolean>(resolve => setTimeout(() => resolve(true), 1_500));
const RECORD = ['UAH 12,300', 'UAH 10,800', 'UAH 1,500', 'UAH 0', 'UAH 12,300'];
const asked = (page: Page) => page.getByLabel('Enter the PIN for your card');

test('a connection that fails once gets one new route, and the PIN is asked again', async ({ page }) => {
  const { tunnel, direct } = await watch(page, undefined, attempt => attempt > 1 && slowly());
  await page.goto(await cardLink(17));
  await expect(page.getByText('Trying another private route.', { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Private connection on', { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(tunnel.attempts).toBe(2);
  // The second load took the card from the link again, and cleared the link again.
  expect(await page.evaluate(() => location.href)).toMatch(/\/family$/);
  await expect(asked(page)).toHaveValue('');
  await enter(page);
  await expect(values(page)).toHaveText(RECORD, { timeout: 60_000 });
  const left = await page.evaluate(() => JSON.stringify([location.href, { ...localStorage }, { ...sessionStorage }, history.state]));
  for (const secret of [wallet(17).privateKey.slice(2), PIN, 'card=', 'aegisSecondTry']) expect(left.toLowerCase()).not.toContain(secret.toLowerCase());
  expect(direct).toEqual([]);
});

test('a connection that fails twice stops, and "Try again" starts a new visit', async ({ page }) => {
  const { calls, tunnel, direct, rpc } = await watch(page, undefined, attempt => attempt > 2);
  await page.goto(await cardLink(17));
  await expect(page.getByText('The private connection failed. Nothing was sent.')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3_000);
  expect(tunnel.attempts).toBe(2);
  expect(calls).toEqual([]);
  expect(await ask(page, rpc)).toBe('threw tunnel');
  await expect(asked(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await enter(page);
  await expect(values(page)).toHaveText(RECORD, { timeout: 60_000 });
  expect(tunnel.attempts).toBe(3);
  expect(direct).toEqual([]);
});

test('a tunnel that stops while the record opens gets one new route, then stops the page', async ({ page }) => {
  const cut: number[] = [];
  const watched = await watch(page, ({ method }) => {
    // The first read after the PIN. Reads before it are only the greeting.
    if (method === 'eth_call' && !cut.includes(watched.tunnel.attempts)) { cut.push(watched.tunnel.attempts); void watched.tunnel.socket!.close(); return {}; }
    return undefined;
  }, attempt => attempt === 1 || slowly());
  await openCard(page, 17);
  await expect(page.getByText('Trying another private route.', { exact: false })).toBeVisible({ timeout: 30_000 });
  await enter(page);
  await expect(page.getByText('The private connection failed. Nothing was sent.')).toBeVisible({ timeout: 30_000 });
  expect(cut).toEqual([1, 2]);
  const before = watched.calls.length;
  expect(await ask(page, watched.rpc)).toBe('threw tunnel');
  await page.waitForTimeout(5_000);
  expect(watched.calls.length).toBe(before);
  expect(watched.tunnel.attempts).toBe(2);
  expect(watched.direct).toEqual([]);
  await expect(page.locator('.family-story')).toHaveCount(0);
});

for (const fate of ['lost', 'silent'] as const) {
  test(`a ${fate} read is asked once more through the tunnel`, async ({ page }) => {
    let dropped = 0;
    const { tunnel, messages, direct } = await watch(page, ({ method }) => method === 'eth_call' && !dropped ? (dropped = messages.length, fate) : undefined);
    await openCard(page, 17);
    await expect(values(page)).toHaveText(RECORD, { timeout: 90_000 });
    const first = JSON.stringify(messages[dropped - 1]);
    expect(messages.slice(dropped).some(message => JSON.stringify(message) === first)).toBe(true);
    expect(tunnel.attempts).toBe(1);
    expect(direct).toEqual([]);
  });
}

for (const fate of ['reply lost', 'reply silent', 'tunnel lost'] as const) {
  test(`a transfer is sent only once: ${fate}`, async ({ page }) => {
    await onChain(async () => {
      const { sent, tunnel, direct } = await watch(page, ({ method }) => {
        if (method !== 'eth_sendRawTransaction') return undefined;
        if (fate !== 'tunnel lost') return fate;
        setTimeout(() => void tunnel.socket!.close(), 500);
        return 'reply silent';
      });
      await openCard(page, 17);
      await page.getByRole('button', { name: 'Get my cash' }).click({ timeout: 60_000 });
      await page.getByRole('button', { name: 'Yes, give it to Corner Shop (demo)' }).click();
      if (fate === 'tunnel lost') {
        await expect(page.getByText('The private connection failed after your transfer was sent.', { exact: false })).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
        await page.waitForTimeout(3_000);
      } else await expect(page.getByText('Show this code to Corner Shop (demo)')).toBeVisible({ timeout: 60_000 });
      // The page never loads itself again once a transfer may have left.
      expect(tunnel.attempts).toBe(1);
      expect(sent()).toEqual([{ host: 'sponsor.test', method: 'eth_sendRawTransaction' }]);
      expect(direct).toEqual([]);
    });
  });
}

test('a family with no BNB collects once, and its record stays', async ({ page }) => {
  await onChain(async chain => {
    const { address } = wallet(17);
    await chain.send('hardhat_setBalance', [address, '0x0']);
    let lost = false;
    const { calls, direct, sent } = await watch(page, ({ method }) =>
      lost && method === 'eth_getTransactionReceipt' ? { error: { code: -32000, message: 'no answer' } } : undefined);
    await openCard(page, 17);
    await expect(values(page).last()).toHaveText('UAH 12,300', { timeout: 60_000 });
    lost = true;
    await page.getByRole('button', { name: 'Get my cash' }).click();
    await expect(page.getByText('Give all the money in your wallet (UAH 12,300) to Corner Shop (demo)?', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Yes, give it to Corner Shop (demo)' }).dblclick();
    // The transfer was sent, but its result is unknown. Only "Check again" is offered.
    await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Get my cash' })).toHaveCount(0);
    lost = false;
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.getByText('Show this code to Corner Shop (demo)')).toBeVisible({ timeout: 30_000 });
    await expect(values(page).last()).not.toHaveText('UAH 12,300');
    const hash = await page.locator('.hash').innerText();
    await expect(page.locator('.code')).toHaveText(hash.slice(2, 10));
    await expect(values(page)).toHaveText(['UAH 12,300', 'UAH 10,800', 'UAH 1,500', 'UAH 0', 'UAH 0'], { timeout: 60_000 });
    expect(sent()).toEqual([{ host: 'sponsor.test', method: 'eth_sendRawTransaction' }]);
    expect(calls.filter(call => call.method === 'pm_isSponsorable')).toHaveLength(1);
    expect(direct).toEqual([]);
    const transaction = await chain.getTransaction(hash);
    expect(transaction!.from).toBe(address);
    expect(transaction!.gasPrice).toBe(0n);
    expect(await chain.getBalance(address)).toBe(0n);
  });
});

test('a refused sponsor request sends nothing', async ({ page }) => {
  const { sent } = await watch(page, ({ method }) => method === 'pm_isSponsorable' ? { result: { sponsorable: false } } : undefined);
  await openCard(page, 17);
  await page.getByRole('button', { name: 'Get my cash' }).click({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Yes, give it to Corner Shop (demo)' }).click();
  await expect(page.getByText('The fee sponsor did not accept this request. Nothing was sent.')).toBeVisible({ timeout: 30_000 });
  expect(sent()).toEqual([]);
});

test('collection is closed to a family until its programme closes', async ({ page }) => {
  await onChain(async chain => {
    // A wallet that is only in the open programme and has received nothing.
    const { small } = fixtures(), registrar = await chain.getSigner(1);
    const { withLocalCleartext } = await import('../app/local-cleartext');
    const aegis = new Contract(small, ['function enrol(address,bytes32,bytes32[],bytes)'], registrar);
    await withLocalCleartext(fixtures().rpc, registrar, registrar.address, async () => {}, async session => {
      const { encryptedValues, inputProof } = await session.encrypt([{ type: 'euint8', value: 2n }, ...[true, true, false].map(value => ({ type: 'ebool' as const, value }))], small);
      await (await aegis.enrol(wallet(75).address, encryptedValues[0], encryptedValues.slice(1), inputProof, { gasLimit: 16_000_000 })).wait();
    });
    await openCard(page, 75);
    await expect(page.getByText('No payment has been added for you in this programme.', { exact: false })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Collection opens when the programme closes, so the timing cannot show which agency paid you.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Get my cash' })).toBeDisabled();
  });
});

test('a saved file with a wrong payment is noticed', async ({ page }) => {
  await watch(page);
  await page.route('**/test-events/main.json', async route => {
    const saved = await (await route.fetch()).json();
    const mine = saved.payments.filter((payment: { household: string }) => payment.household === '9');
    mine[1].amount = mine[0].amount;
    await route.fulfill({ json: saved });
  });
  await openCard(page, 17);
  await expect(page.getByText('Your record could not be opened.', { exact: false })).toBeVisible({ timeout: 60_000 });
  await expect(values(page)).toHaveCount(0);
});

test('questions asked together travel once, and only lasting answers are kept', async () => {
  const rpc = 'https://chain.example/', sent: { url: string; body: unknown }[] = [];
  let allowed = '0x0', broken = false, silent = false;
  const send = combine(async (input, init) => {
    const body = JSON.parse(String(init!.body));
    sent.push({ url: String(input), body });
    if (broken) throw new Error('tunnel');
    if (silent) return Response.json([]);
    // Answers may arrive in any order.
    return Response.json(Array.isArray(body) ? body.map(({ id, method, params }) => method === 'eth_call' && params[0].data.startsWith(granted.slice(0, 10))
      ? { id, result: allowed } : { id, result: `0x${method.length}` }).reverse() : { id: body.id, result: 'direct' });
  }, rpc);
  const facts = new Interface(['function token() view returns(address)', 'function persistAllowed(bytes32,address) view returns(bool)', 'function receivedOf(uint256) view returns(bytes32)']);
  const granted = facts.encodeFunctionData('persistAllowed', [`0x${'1'.repeat(64)}`, `0x${'2'.repeat(40)}`]);
  const call = async (id: number, method: string, data?: string, url = rpc) =>
    (await send(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id, method, params: data ? [{ to: `0x${'A'.repeat(40)}`, data }, 'latest'] : [] }) })).json();

  expect(await Promise.all([call(7, 'eth_blockNumber'), call(8, 'eth_call', facts.encodeFunctionData('token'))])).toEqual([
    { jsonrpc: '2.0', id: 7, result: '0x15' }, { jsonrpc: '2.0', id: 8, result: '0x8' }]);
  expect(sent).toHaveLength(1);
  await call(9, 'eth_call', facts.encodeFunctionData('token'));
  expect(sent).toHaveLength(1);
  // A balance or total can change, so it is always asked again.
  for (let i = 0; i < 2; i++) await call(i, 'eth_call', facts.encodeFunctionData('receivedOf', [1]));
  expect(sent).toHaveLength(3);
  // Access that is not granted yet is asked again. Once granted, it stays.
  expect((await call(1, 'eth_call', granted)).result).toBe('0x0');
  allowed = '0x1';
  for (let i = 0; i < 2; i++) expect((await call(2, 'eth_call', granted)).result).toBe('0x1');
  expect(sent).toHaveLength(5);
  // An answer the server leaves out is an error, and the question can be asked again.
  silent = true;
  await expect(call(6, 'eth_call', facts.encodeFunctionData('persistAllowed', [`0x${'4'.repeat(64)}`, `0x${'2'.repeat(40)}`]))).rejects.toThrow(/left out/);
  silent = false;
  expect((await call(6, 'eth_call', facts.encodeFunctionData('persistAllowed', [`0x${'4'.repeat(64)}`, `0x${'2'.repeat(40)}`]))).result).toBe('0x1');
  // Other services are left alone, and a failure reaches every caller and is not kept.
  expect((await call(3, 'pm_isSponsorable', undefined, 'https://sponsor.example/')).result).toBe('direct');
  broken = true;
  for (const outcome of await Promise.allSettled([call(4, 'eth_blockNumber'), call(5, 'eth_call', facts.encodeFunctionData('persistAllowed', [`0x${'3'.repeat(64)}`, `0x${'2'.repeat(40)}`]))])) expect(outcome.status).toBe('rejected');
});

test('only listed reads get a second copy, and a transfer never does', async () => {
  const zama = 'https://zama.example', chain = 'https://chain.example/', quick = { again: 60, giveUp: 200 };
  const notes: string[] = [];
  Object.assign(globalThis, { window: { dispatchEvent: (event: CustomEvent) => notes.push(JSON.stringify(event.detail)) } });
  type Plan = 'lost' | 'silent' | number;
  /** Runs one request against a list of outcomes, and reports how many copies left. */
  const run = async (plan: Plan[], url: string, init: RequestInit, times = 1) => {
    let copies = 0;
    const send = repeatReads(async () => {
      const next = plan[copies++] ?? 200;
      if (next === 'lost') throw new Error('pooled connection failed');
      if (next === 'silent') return new Promise<Response>(() => {});
      return new Response(String(copies), { status: next });
    }, zama, quick);
    let result = '';
    for (let i = 0; i < times; i++) result = await send(url, init).then(async reply => `${reply.status} from copy ${await reply.text()}`, error => `threw ${error.message}`);
    return { copies, result };
  };
  const post = (...methods: string[]) => ({ method: 'POST', body: JSON.stringify(methods.length === 1 ? { method: methods[0], params: ['0xsigned'] } : methods.map(method => ({ method, params: ['0xsigned'] }))) });
  const reads = ['eth_call', 'eth_blockNumber', 'eth_chainId', 'eth_estimateGas', 'eth_getBlockByNumber', 'eth_getLogs', 'eth_getTransactionCount', 'eth_getTransactionReceipt', 'pm_isSponsorable'];

  const repeated: [string, RequestInit][] = [...reads.map((method): [string, RequestInit] => [chain, post(method)]), [chain, post(...reads)],
    [`${zama}/v2/keyurl`, {}], [`${zama}/v2/user-decrypt`, { method: 'POST', body: '{"handles":[]}' }]];
  for (const [url, init] of repeated) {
    for (const first of ['lost', 'silent', 502] as const) expect(await run([first], url, init)).toEqual({ copies: 2, result: '200 from copy 2' });
    expect(await run(['lost', 'lost', 200], url, init)).toEqual({ copies: 2, result: 'threw pooled connection failed' });
    expect(await run([200], url, init)).toEqual({ copies: 1, result: '200 from copy 1' });
  }
  expect(await run(['silent', 'silent'], chain, post('eth_call'))).toEqual({ copies: 2, result: 'threw no answer' });
  // A refusal is an answer.
  expect(await run([400], `${zama}/v2/user-decrypt`, { method: 'POST', body: '{}' })).toEqual({ copies: 1, result: '400 from copy 1' });

  const single: [string, RequestInit][] = [[chain, post('eth_sendRawTransaction')], [chain, post('eth_call', 'eth_sendRawTransaction')], [chain, post('eth_call', 'eth_other')],
    [chain, { method: 'POST', body: '[]' }], [chain, { method: 'POST', body: 'not json' }], [chain, { method: 'POST', body: 'null' }],
    [`${zama}/v2/input-proof`, { method: 'POST', body: '{}' }], ['https://other.example/v2/user-decrypt', { method: 'POST', body: '{}' }]];
  for (const [url, init] of single) {
    expect((await run(['lost'], url, init)).copies).toBe(1);
    expect((await run([502], url, init)).copies).toBe(1);
  }
  // ethers asks again by itself after "429 too many requests". The same signed transfer must still leave only once.
  expect(await run([429, 200], chain, post('eth_sendRawTransaction'), 2)).toEqual({ copies: 1, result: 'threw already sent' });
  // A late first answer still counts, and a silent transfer is not copied.
  let copies = 0;
  const slow = repeatReads(() => new Promise(resolve => { const copy = ++copies; setTimeout(() => resolve(new Response(String(copy))), copy === 1 ? 100 : 5_000); }), zama, quick);
  expect(await (await slow(chain, post('eth_call'))).text()).toBe('1');
  expect(copies).toBe(2);
  copies = 0;
  void slow(chain, post('eth_sendRawTransaction'));
  await new Promise(resolve => setTimeout(resolve, 250));
  expect(copies).toBe(1);
  expect(notes.join()).not.toMatch(/0xsigned|handles|params/);
});
