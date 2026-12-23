import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Wallet } from 'ethers';
import { main, small } from '../scripts/programmes.ts';
import { demoFamilyKey, shareGas, writeWalletFiles } from '../scripts/wallets.ts';

describe('Operator wallet files', () => {
  it('uses exclusive owner-only files, prints only public identities, and rejects unsupported chains', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'aegis-wallet-test-'));
    const env = join(dir, '.env');
    const roster = join(dir, 'family-roster.json');
    try {
      await assert.rejects(writeWalletFiles(1n, env, roster), /chain IDs/);
      await assert.rejects(shareGas('testnet', false), /confirm-testnet/);
      const fixture = 'test '.repeat(11) + 'junk';
      const identities = await writeWalletFiles(31337n, env, roster, () => fixture);
      const before = await readFile(env);
      assert.equal((await stat(env)).mode & 0o777, 0o600);
      assert.equal((await stat(roster)).mode & 0o777, 0o600);
      assert.equal(identities.families.length, 50);
      assert.equal(new Set([...identities.families, ...Object.values(identities.roles), identities.stranger]).size, 59);
      assert.deepEqual(JSON.parse(await readFile(roster, 'utf8')), identities.families);
      assert.ok(!JSON.stringify(identities).includes(fixture));
      // The public demo key opens one family wallet and never an operator wallet.
      const demo = new Wallet(demoFamilyKey(fixture)).address;
      assert.equal(demo, identities.families[42]);
      assert.ok(!Object.values(identities.roles).includes(demo));
      // One person, paid 10,800 and then 1,500, and never paid by the small programme into the same wallet.
      assert.deepEqual([main.sizes[42], main.coverage[42], small.sizes[42]], [1, [true, true, false], undefined]);
      await assert.rejects(writeWalletFiles(31337n, env, roster, () => fixture), /already exists/);
      assert.deepEqual(await readFile(env), before);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
