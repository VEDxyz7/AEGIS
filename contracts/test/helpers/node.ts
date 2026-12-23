import { network } from 'hardhat';

/** Runs work against a fresh local node and points the operator scripts at it. */
export async function withNode(work: (url: string) => Promise<void>) {
  const oldUrl = process.env.AEGIS_LOCAL_RPC_URL;
  const node = await network.createServer('hardhatMainnet', '127.0.0.1', 0);
  const { port } = await node.listen();
  const url = `http://127.0.0.1:${port}`;
  process.env.AEGIS_LOCAL_RPC_URL = url;
  try { await work(url); }
  finally {
    if (oldUrl === undefined) delete process.env.AEGIS_LOCAL_RPC_URL;
    else process.env.AEGIS_LOCAL_RPC_URL = oldUrl;
    await node.close();
  }
}

/**
 * Stands in front of a node like a busy public server. For a moment after each block, some answers come from a machine
 * that has not seen that block yet.
 */
export async function withLaggingServer(url: string, late: () => boolean, work: () => Promise<void>, moment = 400) {
  const { createServer } = await import('node:http');
  const ask = async (body: string) => (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body })).text();
  const reads = ['eth_call', 'eth_blockNumber', 'eth_getCode', 'eth_getTransactionCount'];
  let head = 0, since = 0;
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const asked = JSON.parse(body), questions = [asked].flat();
    let before: string | undefined;
    // One machine answers a whole request, so all its questions are late together.
    if (questions.every(({ method }) => reads.includes(method))) {
      const newest = Number(JSON.parse(await ask('{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}')).result);
      if (newest !== head) [head, since] = [newest, Date.now()];
      if (head > 0 && Date.now() - since < moment && late()) before = `0x${(head - 1).toString(16)}`;
    }
    if (before) for (const { method, params } of questions) if (method !== 'eth_blockNumber') params[1] = before;
    const answer = JSON.parse(await ask(JSON.stringify(Array.isArray(asked) ? questions : questions[0])));
    for (const reply of [answer].flat()) {
      if (before && questions.find(({ id }) => id === reply.id)?.method === 'eth_blockNumber') reply.result = before;
    }
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(answer));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.AEGIS_LOCAL_RPC_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try { await work(); }
  finally {
    process.env.AEGIS_LOCAL_RPC_URL = url;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
