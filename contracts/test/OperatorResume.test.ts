import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transaction } from 'ethers';
import { walletAt } from '../scripts/wallets.ts';
import { resumeProvisioning } from '../scripts/provisioning.ts';
import { readLogRanges } from '../scripts/log-ranges.ts';

describe('Operator recovery', () => {
  it('resumes an accepted-but-unacknowledged provisioning step without repeating mint or wrap', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-prepare-test-'));
    const signer = walletAt('test '.repeat(11) + 'junk', 0);
    const receipts = new Map();
    const steps = ['mint', 'approve', 'wrap'].map((stage, i) => ({ stage, transaction: { to: signer.address, data: `0x0${i}` } }));
    let uncertain = true;
    const provider = {
      async getTransactionReceipt(hash) { return receipts.get(hash); },
      async getTransactionCount() { return receipts.size; },
      async getTransaction(hash) { return receipts.get(hash); },
      async send() { return '0x1'; },
      async broadcastTransaction(raw) {
        const { hash, nonce } = Transaction.from(raw);
        assert.equal(nonce, receipts.size);
        receipts.set(hash, { hash, status: 1 });
        if (uncertain) { uncertain = false; throw Error('transport interrupted'); }
      },
      async waitForTransaction(hash) { return receipts.get(hash); },
    };
    try {
      const path = join(dir, 'prepare.json');
      const run = () => resumeProvisioning(path, 31337n, signer, provider, steps, () => {});
      await assert.rejects(run(), /acceptance uncertain/);
      assert.equal(receipts.size, 1);
      await run(); await run();
      assert.equal(receipts.size, 3);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it('reads inclusive ranges from the saved start block, each at most ten thousand blocks', async () => {
    const ranges = await readLogRanges(413, 20413, async (from, to) => [[from, to]]);
    assert.deepEqual(ranges, [[413, 10412], [10413, 20412], [20413, 20413]]);
  });
});
