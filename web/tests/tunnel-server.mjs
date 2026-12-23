import { WebSocketServer } from 'ws';

/** Local tests only. One WebSocket plays Nym, and requests to `sponsorHost` play BNB's fee sponsor. */
export function startTunnelServer({ port, rpc, sponsorHost }) {
  const requests = [];
  const server = new WebSocketServer({ host: '127.0.0.1', port, maxPayload: 50_000_000 });
  const post = body => fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  server.on('connection', socket => socket.on('message', async data => {
    const { id, url, body } = JSON.parse(data);
    const text = Buffer.from(body, 'base64').toString();
    // The page sends several questions to the chain as one list.
    const calls = [JSON.parse(text)].flat();
    const { host } = new URL(url);
    for (const { method } of calls) requests.push({ host, method });
    let reply;
    if (host === sponsorHost && calls[0].method === 'pm_isSponsorable') {
      reply = JSON.stringify({ jsonrpc: '2.0', id: calls[0].id, result: { sponsorable: true, sponsorName: 'Local stand-in' } });
    } else {
      // A local node accepts a zero-fee transaction only when the next block has no base fee.
      if (host === sponsorHost) await post(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'hardhat_setNextBlockBaseFeePerGas', params: ['0x0'] }));
      reply = await (await post(text)).text();
    }
    socket.send(JSON.stringify({ id, status: 200, headers: [['content-type', 'application/json']], body: Buffer.from(reply).toString('base64') }));
  }));
  return { requests, close: () => new Promise(resolve => { for (const client of server.clients) client.terminate(); server.close(resolve); }) };
}
