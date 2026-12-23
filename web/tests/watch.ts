import type { Page, WebSocketRoute } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const fixtures = () => JSON.parse(readFileSync('.playwright-fixture.json', 'utf8'));
type Call = { host: string; method: string };
type Question = { id: number; method: string };

/** What a test can do to a message: replace the reply, lose the request, stay silent, or deliver it and lose only the reply. */
type Fate = object | 'lost' | 'silent' | 'reply lost' | 'reply silent' | undefined;
/** Watches the stand-in tunnel. One message can hold several calls. `connect` may refuse or delay the nth connection. The stand-in is not Nym. */
export async function watch(page: Page, answer: (call: Call) => Fate = () => undefined, connect: (attempt: number) => boolean | Promise<boolean> = () => true) {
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


export const ask = (page: Page, url: string) => page.evaluate(async target => {
  try {
    const reply = await fetch(target, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }) });
    return (await reply.json()).result as string;
  } catch (error) { return `threw ${(error as Error).message}`; }
}, url);

/** Slow enough for the message about a new route to be seen. */
export const slowly = () => new Promise<boolean>(resolve => setTimeout(() => resolve(true), 1_500));
