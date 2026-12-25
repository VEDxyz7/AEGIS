import type { Page, WebSocketRoute } from '@playwright/test';
import { createCipheriv, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { HDNodeWallet, Interface, JsonRpcProvider, getBytes, scrypt, toUtf8Bytes } from 'ethers';

export const fixtures = () => JSON.parse(readFileSync('.playwright-fixture.json', 'utf8'));
type Call = { host: string; method: string };
type Question = { id: number; method: string; params: any[] };

/** What a test can do to a message: replace the reply, lose the request, stay silent, or deliver it and lose only the reply. */
type Fate = object | 'lost' | 'silent' | 'reply lost' | 'reply silent' | undefined;
/** Watches the stand-in tunnel. One message can hold several calls. `connect` may refuse or delay the nth connection. The stand-in is not Nym. */
export async function watch(page: Page, answer: (call: Call, question: Question) => Fate = () => undefined, connect: (attempt: number) => boolean | Promise<boolean> = () => true) {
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
      const replies = list.map((call, i) => answer(call, [request].flat()[i])), fate = replies.find(reply => typeof reply === 'string');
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


const secrets = new Interface(['function userDecryptV1(tuple(bytes32 handle,address contractAddress)[],tuple(address,bytes,address[],uint256,uint256,bytes),bytes)', 'function Error(string)']);
/** The values that a question to the stand-in for Zama wants to open. Any other question wants none. */
export function wanted({ method, params }: { method: string; params: any[] }): string[] {
  if (method !== 'eth_call' || !params[0].data?.startsWith(secrets.getFunction('userDecryptV1')!.selector)) return [];
  return secrets.decodeFunctionData('userDecryptV1', params[0].data)[0].map((pair: { handle: string }) => pair.handle);
}
/** What the stand-in answers while Zama has not finished a value. The words are the ones Zama's server uses. */
export const notReady = { error: { code: 3, message: 'execution reverted', data: secrets.encodeFunctionData('Error', ['readiness_check_timed_out']) } };

export const ask = (page: Page, url: string) => page.evaluate(async target => {
  try {
    const reply = await fetch(target, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }) });
    return (await reply.json()).result as string;
  } catch (error) { return `threw ${(error as Error).message}`; }
}, url);

/** Slow enough for the message about a new route to be seen. */
export const slowly = () => new Promise<boolean>(resolve => setTimeout(() => resolve(true), 1_500));

// The public development phrase every local Hardhat node uses.
export const wallet = (index: number) => HDNodeWallet.fromPhrase('test '.repeat(11) + 'junk', undefined, `m/44'/60'/0'/0/${index}`);
export const PIN = '04291735';
/** A card made here, apart from the operator command, so both sides are held to the written format. */
export async function cardLink(index: number) {
  const salt = randomBytes(16), nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getBytes(await scrypt(toUtf8Bytes(PIN), salt, 131_072, 8, 1, 32)), nonce);
  return `/family#card=${Buffer.concat([salt, nonce, cipher.update(getBytes(wallet(index).privateKey)), cipher.final(), cipher.getAuthTag()]).toString('hex')}`;
}
export async function enter(page: Page, pin = PIN) {
  await page.getByLabel('Enter the PIN for your card').fill(pin);
  await page.getByRole('button', { name: 'Open my record' }).click();
}
export async function openCard(page: Page, index: number) { await page.goto(await cardLink(index)); await enter(page); }
/** All tests share one chain, so each change is undone at the end. */
export async function onChain(work: (chain: JsonRpcProvider) => Promise<void>) {
  const chain = new JsonRpcProvider(fixtures().rpc, 31337, { staticNetwork: true });
  const snapshot = await chain.send('evm_snapshot', []);
  try { await work(chain); } finally { await chain.send('evm_revert', [snapshot]); chain.destroy(); }
}

/** Everything this tab kept or shows, as one lower-case text. */
export async function traces(page: Page) {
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
