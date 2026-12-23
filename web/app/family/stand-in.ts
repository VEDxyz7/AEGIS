import type { Send } from './gate';

/** `error` plays a request that Nym lost. */
type Reply = { id: number; error?: string; status: number; headers: [string, string][]; body: string };
type Waiting = { resolve: (reply: Reply) => void; reject: (error: Error) => void };

/** Local tests only. Plays Nym's role over one WebSocket, with the same input and output as mixFetch. */
export async function standIn(address: string, onFailed: () => void): Promise<Send> {
  const socket = new WebSocket(address);
  const waiting = new Map<number, Waiting>();
  let next = 0;
  await new Promise<void>((resolve, reject) => { socket.onopen = () => resolve(); socket.onerror = socket.onclose = () => reject(new Error('aegis-stand-in')); });
  socket.onmessage = event => {
    const reply = JSON.parse(event.data) as Reply;
    if (reply.error) waiting.get(reply.id)?.reject(new Error(reply.error)); else waiting.get(reply.id)?.resolve(reply);
    waiting.delete(reply.id);
  };
  socket.onclose = () => {
    for (const { reject } of waiting.values()) reject(new Error('tunnel'));
    waiting.clear();
    onFailed();
  };
  return async (input, init) => {
    const request = new Request(input instanceof URL ? input.href : input, init);
    const body = btoa(String.fromCharCode(...new Uint8Array(await request.arrayBuffer())));
    if (socket.readyState !== WebSocket.OPEN) throw new Error('tunnel');
    const id = next++;
    const reply = await new Promise<Reply>((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, url: request.url, method: request.method, headers: [...request.headers], body }));
    });
    return new Response(Uint8Array.from(atob(reply.body), c => c.charCodeAt(0)), { status: reply.status, headers: reply.headers });
  };
}
