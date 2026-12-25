import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseEther, Transaction } from 'ethers';
import { shopsCommand } from '../scripts/shops.ts';
import { connect, LOCAL_CHAIN } from '../scripts/networks.ts';
import { withNode, withLaggingServer } from './helpers/node.ts';

describe('Uniform shop fee money', function () {
  this.timeout(180_000);
  async function fixture(url, dir, few = false) {
    const provider = connect(url, LOCAL_CHAIN), wallets = (await provider.send('eth_accounts', [])).slice(8, 58);
    const target = parseEther('0.0005');
    for (const [i, address] of wallets.entries()) await provider.send('hardhat_setBalance', [address,
      few && ![2, 3].includes(i) ? '0x' + (target * 2n).toString(16) : '0x0']);
    if (!few) await provider.send('hardhat_setBalance', [wallets[0], '0x' + (target * 2n).toString(16)]);
    const file = join(dir, 'fees.json'), lines: string[] = [];
    return { provider, wallets, target, file, lines,
      run: (confirm = false, hooks = {}, extra: string[] = []) => shopsCommand(['fees', '--network', 'local', '--record', file,
        ...(confirm ? ['--confirm-testnet'] : []), ...extra], { log: line => lines.push(line), ...hooks }) };
  }
  it('previews without signing or saving, and excludes the two public-key wallets', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-fees-preview-'));
    try { await withNode(async url => {
      const f = await fixture(url, dir);
      try {
        const before = await f.provider.send('eth_blockNumber', []), quote = await f.run();
        assert.equal(quote.count, 47); assert.equal(quote.target, f.target);
        assert.equal(quote.topUps, 47n * f.target);
        assert.equal(quote.cost, quote.topUps + quote.gasFees);
        assert.equal(await f.provider.send('eth_blockNumber', []), before);
        await assert.rejects(access(f.file));
        assert.ok(f.lines.some(l => l.includes('47')));
      } finally { f.provider.destroy(); }
    }); } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('resumes signed, broadcast and mined interruptions without paying any family twice', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-fees-restart-'));
    try { await withNode(async url => {
      const f = await fixture(url, dir);
      try {
        await assert.rejects(f.run(true, { afterSigned: () => { throw Error('stop before broadcast'); } }), /stop before broadcast/);
        let state = JSON.parse(await readFile(f.file, 'utf8'));
        const pending = state.pending, raw = Transaction.from(pending.raw);
        assert.equal(raw.hash, pending.hash); assert.equal(raw.chainId, 31337n);
        assert.equal(await f.provider.getTransactionReceipt(pending.hash), null);
        await assert.rejects(f.run(true, {}, ['--target', '0.0006']), /previous|target/);
        await assert.rejects(f.run(true, { afterBroadcast: () => { throw Error('lost broadcast reply'); } }));
        assert.equal((await f.provider.getTransactionReceipt(pending.hash)).status, 1);
        const nonce = await f.provider.getTransactionCount((await f.provider.send('eth_accounts', []))[0]);
        await assert.rejects(f.run(true, { beforeRecord: () => { throw Error('stop after mining'); } }), /stop after mining/);
        assert.equal(await f.provider.getTransactionCount((await f.provider.send('eth_accounts', []))[0]), nonce);
        await f.run(true);
        const block = await f.provider.send('eth_blockNumber', []);
        await f.run(true);
        assert.equal(await f.provider.send('eth_blockNumber', []), block);
        for (const [i, address] of f.wallets.entries()) {
          const balance = await f.provider.getBalance(address);
          assert.equal(balance === (i === 0 ? 2n * f.target : [1, 42].includes(i) ? 0n : f.target), true);
        }
        state = JSON.parse(await readFile(f.file, 'utf8'));
        assert.equal(state.transactions.length, 47);
        assert.equal(new Set(state.transactions.map(t => t.hash)).size, 47);
        assert.ok(state.transactions.every(t => ![2, 43].includes(t.family)));
        assert.doesNotMatch(await readFile(f.file, 'utf8'), /privateKey|mnemonic|test test/);
      } finally { f.provider.destroy(); }
    }); } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('checks the deployer can afford the complete pass before sending anything', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-fees-short-'));
    try { await withNode(async url => {
      const f = await fixture(url, dir);
      try {
        await f.provider.send('hardhat_setBalance', [(await f.provider.send('eth_accounts', []))[0], '0x0']);
        const block = await f.provider.send('eth_blockNumber', []);
        await assert.rejects(f.run(true), /Deployer is short/);
        assert.equal(await f.provider.send('eth_blockNumber', []), block);
      } finally { f.provider.destroy(); }
    }); } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('gives a wallet that already holds some fee money only the difference', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-fees-part-'));
    try { await withNode(async url => {
      const f = await fixture(url, dir, true);
      try {
        await f.provider.send('hardhat_setBalance', [f.wallets[2], '0x' + (f.target / 5n).toString(16)]);
        const quote = await f.run(true);
        assert.equal(quote.topUps, f.target + f.target * 4n / 5n);
        for (const i of [2, 3]) assert.equal(await f.provider.getBalance(f.wallets[i]), f.target);
      } finally { f.provider.destroy(); }
    }); } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('refuses a fee journal inside the deployment folder', async () => {
    await withNode(async url => {
      const provider = connect(url, LOCAL_CHAIN);
      try {
        const before = await provider.send('eth_blockNumber', []);
        await assert.rejects(shopsCommand(['fees', '--network', 'local', '--confirm-testnet', '--record', 'deployments/forbidden-fees.json'],
          { log: () => {} }), /outside the deployment folder/);
        assert.equal(await provider.send('eth_blockNumber', []), before);
      } finally { provider.destroy(); }
    });
  });
  it('handles a lagging node and only fills current deficits', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-fees-lag-'));
    try { await withNode(async url => {
      const f = await fixture(url, dir, true); let late = false, answers = 0;
      try {
        await withLaggingServer(url, () => late && ++answers > 0, async () => {
          await f.run(true, { afterWrite: () => { late = true; } }); await f.run(true);
        });
        assert.ok(answers > 0);
        assert.equal(JSON.parse(await readFile(f.file, 'utf8')).transactions.length, 2);
      } finally { f.provider.destroy(); }
    }); } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('does not top up again when latest-block and native-balance reads lag behind its saved receipts', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-fees-old-balances-'));
    try { await withNode(async url => {
      const f = await fixture(url, dir, true);
      try {
        await f.run(true);
        const height = Number(await f.provider.send('eth_blockNumber', []));
        const stale = new Proxy(f.provider, { get(object, key) {
          if (key === 'getBlock') return tag => object.getBlock(tag === 'latest' ? height - 1 : tag);
          if (key === 'getBalance') return (address, tag) => object.getBalance(address, tag ?? height - 1);
          const member = Reflect.get(object, key, object); return typeof member === 'function' ? member.bind(object) : member;
        } });
        await f.run(true, { provider: stale });
        assert.equal(Number(await f.provider.send('eth_blockNumber', [])), height);
        assert.equal(JSON.parse(await readFile(f.file, 'utf8')).transactions.length, 2);
      } finally { f.provider.destroy(); }
    }); } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
