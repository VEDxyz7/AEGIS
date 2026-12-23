import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createDecipheriv } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Contract, Interface, Wallet, getBytes, hexlify, scrypt, toUtf8Bytes } from 'ethers';
import { LOCAL_CHAIN, connect } from '../scripts/networks.ts';
import { getAegis } from '../scripts/runtime.ts';
import { makeCard, cashAgentIndex, familyNumber, familyStart, walletAt } from '../scripts/wallets.ts';
import { withNode } from './helpers/node.ts';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const phrase = 'test '.repeat(11) + 'junk';
async function command(...args: string[]) {
  const child = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, AEGIS_TEST_MNEMONIC: phrase } });
  let text = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { text += chunk; });
  const [code] = await once(child, 'close');
  return { code, text };
}

describe('Cash commands', () => {
  it('prints one agent address, and a card only for a family whose key is private', async () => {
    const agent = await command('scripts/wallet-cli.ts', 'cash-agent');
    assert.equal(agent.text, `${walletAt(phrase, cashAgentIndex).address}\n`);
    const { code, text } = await command('scripts/wallet-cli.ts', 'card', '--family', '10', '--site', 'http://localhost:3000');
    assert.equal(code, 0, text);
    assert.match(text, /Do not share them/);
    const [, card, first, last] = /^http:\/\/localhost:3000\/family#card=([0-9a-f]{152})\nPIN: (\d{4}) (\d{4})$/m.exec(text)!;
    const pin = first + last;
    const family = walletAt(phrase, familyStart + 9);
    assert.ok(!text.toLowerCase().includes(family.privateKey.slice(2)), 'the key is never printed');
    const open = async (guess: string) => {
      const bytes = getBytes(`0x${card}`);
      const decipher = createDecipheriv('aes-256-gcm', getBytes(await scrypt(toUtf8Bytes(guess), bytes.slice(0, 16), 131_072, 8, 1, 32)), bytes.slice(16, 28));
      decipher.setAuthTag(bytes.slice(60));
      return hexlify(Buffer.concat([decipher.update(bytes.slice(28, 60)), decipher.final()]));
    };
    assert.equal(new Wallet(await open(pin)).address, family.address);
    await assert.rejects(open(pin === '00000000' ? '00000001' : '00000000'));
    const again = await makeCard(phrase, 10, 'https://aegis.example');
    assert.notEqual(again.link.slice(-152), card, 'every card gets its own salt and nonce');

    const demo = await command('scripts/wallet-cli.ts', 'card', '--family', '43', '--site', 'http://localhost:3000');
    assert.equal(demo.code, 1);
    assert.match(demo.text, /public demo family/);
    assert.doesNotMatch(demo.text, /card=/);
    for (const family of [undefined, '0', '51', '-1', '1.5', 'x']) assert.throws(() => familyNumber(family), /1 to 50/);
    for (const site of ['http://example.org', 'ftp://localhost', 'nowhere', '']) await assert.rejects(makeCard(phrase, 10, site), /https|--site/);
  });

  it('verifies a real local collection, prints no amount, and fails for the wrong family', async function () {
    this.timeout(120_000);
    const dir = await mkdtemp(join(tmpdir(), 'aegis-cash-'));
    try {
      await withNode(async url => {
        const record = join(dir, 'main.json');
        const run = await command('scripts/aegis.ts', 'full', '--programme', 'main', '--record', record);
        assert.equal(run.code, 0, run.text);
        const provider = connect(url, LOCAL_CHAIN);
        try {
          const asset = await (await getAegis(JSON.parse(await readFile(record, 'utf8')).address, provider)).token();
          const token = new Contract(asset, ['function confidentialBalanceOf(address) view returns(bytes32)'], provider);
          const transfer = new Interface(['function confidentialTransfer(address,bytes32)']);
          const collect = async (index: number, gasPrice: bigint) => {
            const wallet = walletAt(phrase, index);
            const data = transfer.encodeFunctionData('confidentialTransfer', [walletAt(phrase, cashAgentIndex).address, await token.confidentialBalanceOf(wallet.address)]);
            const raw = await wallet.signTransaction({ type: 0, chainId: 31337, nonce: await provider.getTransactionCount(wallet.address), to: asset, data, gasPrice, gasLimit: 5_000_000 });
            if (gasPrice === 0n) await provider.send('hardhat_setNextBlockBaseFeePerGas', ['0x0']);
            return await provider.send('eth_sendRawTransaction', [raw]) as string;
          };
          const verify = (hash: string, family: number) => command('scripts/verify-cash.ts', '--network', 'local', '--hash', hash, '--family', String(family));
          const free = await collect(familyStart + 9, 0n), paidFee = await collect(familyStart + 10, 10n ** 10n);
          const [good, wrong, fee] = await Promise.all([verify(free, 10), verify(free, 12), verify(paidFee, 11)]);
          assert.equal(good.code, 0, good.text);
          assert.equal(good.text, ['Transfer succeeded with no fee: PASS', 'Cash agent opens the full amount the family was paid: PASS',
            'Stranger opening the amount: PASS (refused)', 'Family wallet is now empty: PASS', ''].join('\n'));
          assert.equal(wrong.code, 1);
          assert.match(wrong.text, /no fee: FAIL/);
          assert.match(wrong.text, /family was paid: FAIL/);
          assert.equal(fee.code, 1);
          assert.match(fee.text, /no fee: FAIL/);
          assert.equal(fee.text.match(/FAIL/g)!.length, 1, fee.text);
        } finally { provider.destroy(); }
      });
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
