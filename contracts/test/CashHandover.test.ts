import assert from 'node:assert/strict';
import { HDNodeWallet, Interface, ZeroHash } from 'ethers';
import { UNIT, balance, decrypt64, ethers, fund, gas, round, setup } from './helpers/aegis.ts';

const token = new Interface(['function confidentialTransfer(address,bytes32) returns(bytes32)',
  'event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)']);
const walletFor = async (address: string) => {
  for (let i = 0; i < 80; i++) {
    const w = HDNodeWallet.fromPhrase('test '.repeat(11) + 'junk', undefined, `m/44'/60'/0'/0/${i}`);
    if (w.address === address) return w;
  }
  throw new Error('unknown account');
};

/** Does what the fee sponsor does on BSC: accepts a signed transaction whose gas price is zero. */
async function sponsored(raw: string) {
  await ethers.provider.send('hardhat_setNextBlockBaseFeePerGas', ['0x0']);
  const hash = await ethers.provider.send('eth_sendRawTransaction', [raw]);
  return (await ethers.provider.getTransactionReceipt(hash))!;
}

async function handOver(c, family, agent: string, handle?: string) {
  const amount = handle ?? await c.token.confidentialBalanceOf(family.address);
  const data = token.encodeFunctionData('confidentialTransfer(address,bytes32)', [agent, amount]);
  const nonce = await ethers.provider.getTransactionCount(family.address);
  const estimate = BigInt(await ethers.provider.send('eth_estimateGas', [{ from: family.address, to: c.tk, data }]));
  const raw = await (await walletFor(family.address)).signTransaction({ type: 0, chainId: 31337, to: c.tk, data, nonce, value: 0, gasPrice: 0, gasLimit: estimate * 12n / 10n });
  const receipt = await sponsored(raw);
  const event = receipt.logs.filter(log => log.address === c.tk).map(log => token.parseLog(log)).find(e => e?.name === 'ConfidentialTransfer');
  return { receipt, moved: event?.args.amount as string };
}

describe('Get my cash', () => {
  // Every test file shares one chain, so give the wallets their balances back.
  const emptied = new Map<string, bigint>();
  async function empty(address: string) {
    if (!emptied.has(address)) emptied.set(address, await ethers.provider.getBalance(address));
    await ethers.provider.send('hardhat_setBalance', [address, '0x0']);
  }
  after(async () => { for (const [address, value] of emptied) await ethers.provider.send('hardhat_setBalance', [address, `0x${value.toString(16)}`]); });

  it('hands a family\'s whole balance to a cash agent with no BNB and no encryption', async () => {
    // Family 0 is covered, family 1 is covered by nobody, family 2 is covered.
    const c = await setup([[true, true], [false, false], [true, false]], { sizes: [1, 3, 2], group: 2 });
    await fund(c, 0, 10_800n * UNIT); await round(c, 0);
    await fund(c, 1, 12_300n * UNIT); await round(c, 1);
    const agent = c.outsider;
    for (const family of c.families) await empty(family.address);

    const before = await balance(c, c.families[0]);
    assert.equal(before, 12_300n * UNIT);
    const first = await handOver(c, c.families[0], agent.address);
    assert.equal(first.receipt.status, 1);
    assert.equal(await decrypt64(first.moved, c.tk, agent), before, 'the agent can read exactly what it received');
    assert.equal(await balance(c, c.families[0]), 0n);

    const again = await handOver(c, c.families[0], agent.address);
    assert.equal(again.receipt.status, 1);
    assert.equal(await decrypt64(again.moved, c.tk, agent), 0n, 'a second hand-over moves nothing');

    const unpaid = await handOver(c, c.families[1], agent.address);
    assert.equal(await decrypt64(unpaid.moved, c.tk, agent), 0n, 'a family that was paid nothing can collect in the same way');
    const other = await handOver(c, c.families[2], agent.address);
    assert.equal(await decrypt64(other.moved, c.tk, agent), 21_600n * UNIT);

    // The AEGIS record is unchanged, so the family can still read its history.
    assert.equal(await decrypt64(await c.aegis.receivedOf(0), c.at, c.families[0]), before);
    // A third person cannot read the amount.
    await assert.rejects(decrypt64(first.moved, c.tk, c.auditor));
  });

  it('refuses a stranger who reuses a family\'s encrypted balance, and a wallet that was never paid', async () => {
    const c = await setup([[true, false], [true, false]], { sizes: [1, 1], group: 2 });
    await fund(c, 0, 10_800n * UNIT); await round(c, 0);
    const handle = await c.token.confidentialBalanceOf(c.families[0].address);
    await assert.rejects(c.token.connect(c.outsider)['confidentialTransfer(address,bytes32)'](c.auditor.address, handle, gas));
    assert.equal(await c.token.confidentialBalanceOf(c.outsider.address), ZeroHash);
    assert.equal(await balance(c, c.families[0]), 10_800n * UNIT);
  });
});
