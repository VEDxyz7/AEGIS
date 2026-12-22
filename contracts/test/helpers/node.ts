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
