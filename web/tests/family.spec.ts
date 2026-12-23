import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { Contract, HDNodeWallet, Interface, JsonRpcProvider } from 'ethers';
import { combine } from '../app/family/combine';

const fixtures = () => JSON.parse(readFileSync('.playwright-fixture.json', 'utf8'));
// The public development phrase every local Hardhat node uses.
const wallet = (index: number) => HDNodeWallet.fromPhrase('test '.repeat(11) + 'junk', undefined, `m/44'/60'/0'/0/${index}`);
const cardLink = (index: number) => `/family#card=${wallet(index).privateKey.slice(2)}`;
const values = (page: Page) => page.locator('.family-story dd');
type Call = { host: string; method: string };
type Question = { id: number; method: string };

/** Watches the stand-in tunnel. `answer` may replace a reply. One message can hold several calls. The stand-in is not Nym. */
async function watch(page: Page, answer: (call: Call) => object | undefined = () => undefined) {
  const { rpc } = fixtures();
  const calls: Call[] = [], messages: Call[][] = [], direct: string[] = [];
  const tunnel: { socket?: WebSocketRoute } = {};
  page.on('request', request => { if (!/^(http:\/\/127\.0\.0\.1:3022\/|data:|blob:)/.test(request.url())) direct.push(request.url()); });
  await page.routeWebSocket('ws://127.0.0.1:3998', socket => {
    tunnel.socket = socket;
    const server = socket.connectToServer();
    socket.onMessage(message => {
      const { id, url, body } = JSON.parse(String(message));
      const request = JSON.parse(Buffer.from(body, 'base64').toString()) as Question | Question[];
      const list = [request].flat().map(({ method }) => ({ host: new URL(url).host, method }));
      calls.push(...list); messages.push(list);
      const replies = list.map(answer);
      if (!replies.some(Boolean)) { server.send(message); return; }
      const answers = [request].flat().map((question, i) => ({ jsonrpc: '2.0', id: question.id, ...(replies[i] ?? { error: { code: -32000, message: 'no answer' } }) }));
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
  await page.goto(cardLink(17));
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
  await page.goto(cardLink(17));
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

test('a tunnel that stops halfway stops the page', async ({ page }) => {
  const state: { tunnel?: { socket?: WebSocketRoute }; cut: boolean } = { cut: false };
  const watched = await watch(page, ({ method }) => {
    if (method === 'eth_call' && !state.cut && watched.messages.length > 1) { state.cut = true; void state.tunnel!.socket!.close(); return {}; }
    return undefined;
  });
  state.tunnel = watched.tunnel;
  await page.goto(cardLink(17));
  // The key has left the address bar, so a family has to open its link again.
  await expect(page.getByText('The private connection failed. Nothing was sent. Open the link on your card again to retry.')).toBeVisible({ timeout: 30_000 });
  const before = watched.calls.length;
  expect(await ask(page, watched.rpc)).toBe('threw tunnel');
  await page.waitForTimeout(5_000);
  expect(watched.calls.length).toBe(before);
  expect(watched.direct).toEqual([]);
  await expect(page.locator('.family-story')).toHaveCount(0);
});

test('a family with no BNB collects once, and its record stays', async ({ page }) => {
  await onChain(async chain => {
    const { address } = wallet(17);
    await chain.send('hardhat_setBalance', [address, '0x0']);
    let lost = false;
    const { calls, direct, sent } = await watch(page, ({ method }) =>
      lost && method === 'eth_getTransactionReceipt' ? { error: { code: -32000, message: 'no answer' } } : undefined);
    await page.goto(cardLink(17));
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
  await page.goto(cardLink(17));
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
    await page.goto(cardLink(75));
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
  await page.goto(cardLink(17));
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
