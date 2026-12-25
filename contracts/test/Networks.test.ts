import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { connect } from '../scripts/networks.ts';

describe('Connection to public servers', () => {
  /** A small server whose answers the test decides. */
  async function withServer(answer: (questions: any[], packet: number) => unknown, work: (provider, packets: any[][]) => Promise<void>) {
    const packets: any[][] = [];
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', (part) => (body += part));
      request.on('end', () => {
        const questions = [JSON.parse(body)].flat();
        packets.push(questions);
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(answer(questions, packets.length)));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const provider = connect(`http://127.0.0.1:${(server.address() as any).port}`, 97n);
    provider.pause = 1;
    try {
      await work(provider, packets);
    } finally {
      provider.destroy();
      await new Promise((resolve) => server.close(resolve));
    }
  }
  const good = (q) => ({ jsonrpc: '2.0', id: q.id, result: q.params[0] });
  const busy = { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'busy' } };
  const ask = (provider, count: number) =>
    Promise.all(Array.from({ length: count }, (_, i) => provider.send('eth_getCode', [`0x${i}`, 'latest'])));

  it('asks again for exactly the answers that a server left out', async () => {
    await withServer(
      (questions, packet) => (packet === 1 ? questions.slice(3).map(good) : questions.map(good)),
      async (provider, packets) => {
        assert.deepEqual(await ask(provider, 10), Array.from({ length: 10 }, (_, i) => `0x${i}`));
        assert.deepEqual(packets.map((p) => p.length), [10, 3]);
      }
    );
  });
  it('survives one short refusal for a whole packet and keeps packets small', async () => {
    await withServer(
      (questions, packet) => (packet <= 3 ? busy : questions.map(good)),
      async (provider, packets) => {
        assert.equal((await ask(provider, 60)).length, 60);
        assert.ok(packets.every((p) => p.length <= 20));
      }
    );
  });
  it('gives up after five tries, and passes a real error on at once', async () => {
    await withServer(
      () => busy,
      async (provider, packets) => {
        await assert.rejects(ask(provider, 1), /missing response for request/);
        assert.equal(packets.length, 5);
      }
    );
    await withServer(
      ([q]) => ({ jsonrpc: '2.0', id: q.id, error: { code: 3, message: 'execution reverted' } }),
      async (provider, packets) => {
        await assert.rejects(ask(provider, 1));
        assert.equal(packets.length, 1);
      }
    );
  });
  it('never repeats a transaction', async () => {
    await withServer(
      () => busy,
      async (provider, packets) => {
        await assert.rejects(provider.send('eth_sendRawTransaction', ['0x00']));
        assert.equal(packets.length, 1);
      }
    );
  });
});
