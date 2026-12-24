import assert from 'node:assert/strict';
import { ethers, helpers, gas, UNIT, decrypt64, fhevm } from './helpers/aegis.js';
import { hiddenPayment, readPayment } from '../scripts/shopcode.ts';

describe('Shop change review', function () {
  this.timeout(120_000);
  async function fixture(money = 1000n * UNIT, count = 2, shopCount = 8) {
    const all = await ethers.getSigners(), families = all.slice(40, 40 + count), shops = all.slice(20, 20 + shopCount);
    const token = await ethers.deployContract('MockCUSD', [], gas), tk = await token.getAddress();
    const contract = await ethers.deployContract('Shops', [tk, shops.map(s => s.address)], gas), at = await contract.getAddress();
    for (const family of families) await (await token.mint(family.address, money, gas)).wait();
    const send = async (family, raw) => {
      const input = await helpers.encryptUint64({ value: raw, contractAddress: tk, userAddress: family.address });
      return (await token.connect(family)['confidentialTransferAndCall(address,bytes32,bytes,bytes)'](at, input.externalEuint64, input.inputProof, '0x', gas)).wait();
    };
    const transfers = receipt => receipt.logs.filter(l => l.address === tk).map(l => token.interface.parseLog(l)).filter(l => l?.name === 'ConfidentialTransfer');
    const holds = who => token.confidentialBalanceOf(who.address).then(h => decrypt64(h, tk, who));
    return { families, shops, token, tk, contract, at, send, transfers, holds, agent: all[70] };
  }

  it('hides different shop histories in both the remaining money and a later cash collection', async () => {
    const c = await fixture(), [a, b] = c.families;
    for (let step = 0; step < 8; step++) {
      for (const [family, shop] of [[a, step + 1], [b, 8 - step]] as const) {
        const nominal = BigInt(step + 1) * UNIT;
        const receipt = await c.send(family, hiddenPayment(nominal, shop));
        const flow = c.transfers(receipt);
        assert.equal(flow.length, 3);
        const values = await Promise.all(flow.map(l => decrypt64(l.args.amount, c.tk, family)));
        assert.equal(values[0] - values[1] - values[2] === nominal - 16n && values[1] === BigInt(shop) && values[2] === 0n, true);
        const id = await c.contract.lastPaymentOf(family.address), kept = await c.contract.paymentOf(id);
        assert.equal(kept.time, BigInt((await ethers.provider.getBlock(receipt.blockNumber)).timestamp));
        assert.equal(readPayment(await decrypt64(kept.paid, c.at, family)).shop, shop);
        const part = await decrypt64(await c.contract.partOf(id, shop), c.at, c.shops[shop - 1]);
        assert.equal(part === nominal - 16n && (part & 15n) === 0n, true);
        await assert.rejects(decrypt64(flow[1].args.amount, c.tk, c.agent), /not authorized to decrypt/);
      }
      assert.equal(await c.holds(a) === await c.holds(b), true, 'Equal prices and counts leave equal balances despite different shops');
    }
    for (const family of [a, b]) {
      const receipt = await (await c.token.connect(family)['confidentialTransfer(address,bytes32)'](
        c.agent.address, await c.token.confidentialBalanceOf(family.address), gas)).wait();
      const cash = await decrypt64(c.transfers(receipt)[0].args.amount, c.tk, c.agent);
      assert.equal(cash === 964n * UNIT + 8n * 16n, true, 'Cash has no shop-dependent residue');
    }
    for (let n = 1; n <= 8; n++) assert.equal((await decrypt64(await c.contract.totalOf(n), c.at, c.shops[n - 1]) & 15n) === 0n, true);
  });

  it('returns the exact change at the largest valid two-decimal uint64 price', async () => {
    const max = (1n << 64n) - 1n, nominal = max / 10_000n * 10_000n;
    const c = await fixture(max, 1), family = c.families[0];
    const receipt = await c.send(family, hiddenPayment(nominal, 8));
    const values = await Promise.all(c.transfers(receipt).map(l => decrypt64(l.args.amount, c.tk, family)));
    assert.equal(values[0] === nominal - 8n && values[1] === 8n && values[2] === 0n, true);
    assert.equal(await c.holds(family) === max - nominal + 16n, true);
    await (await c.contract.payOut(gas)).wait();
    assert.equal(await c.holds(c.shops[7]) === nominal - 16n, true);
  });

  it('cannot create shop credit with tag-only inputs, invalid tags or a short deposit', async () => {
    const c = await fixture(UNIT, 1), family = c.families[0];
    const initial = await c.holds(family), costs = [];
    for (const raw of [1n, 8n, 0n, 9n, 15n, hiddenPayment(2n * UNIT, 3)]) {
      const receipt = await c.send(family, raw), id = await c.contract.lastPaymentOf(family.address);
      const values = await Promise.all(c.transfers(receipt).map(l => decrypt64(l.args.amount, c.tk, family)));
      assert.equal(values.length === 3 && values[0] - values[1] - values[2] === 0n, true);
      assert.equal(await c.holds(family) === initial, true);
      for (let n = 1; n <= 8; n++) assert.equal(await decrypt64(await c.contract.partOf(id, n), c.at, c.shops[n - 1]) === 0n, true);
      costs.push((await fhevm.computeTransactionHCU(receipt.hash)).globalHCU);
    }
    assert.equal(costs.slice(1).every(v => v === costs[1]), true, 'Malformed inputs do not change the work after initialization');
  });

  it('sends change to the family, not to an approved operator, and denies reuse of the change by a stranger', async () => {
    const c = await fixture(), [family, stranger] = c.families, operator = c.agent;
    await (await c.token.mint(operator.address, 0n, gas)).wait(); // Materialize its zero balance before opening it.
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 3600;
    await (await c.token.connect(family).setOperator(operator.address, expiry, gas)).wait();
    const raw = hiddenPayment(UNIT, 7), input = await helpers.encryptUint64({ value: raw, contractAddress: c.tk, userAddress: operator.address });
    const receipt = await (await c.token.connect(operator)['confidentialTransferFromAndCall(address,address,bytes32,bytes,bytes)'](
      family.address, c.at, input.externalEuint64, input.inputProof, '0x', gas)).wait();
    const flow = c.transfers(receipt);
    assert.equal(flow[1].args.to, family.address);
    assert.equal(await c.holds(family) === 999n * UNIT + 16n, true);
    assert.equal(await c.holds(operator) === 0n, true);
    await assert.rejects(c.token.connect(stranger)['confidentialTransfer(address,bytes32)'](
      stranger.address, flow[1].args.amount, gas), /UnauthorizedUseOfEncryptedAmount|reverted/);
  });

  it('returns tags at both shop-count boundaries and leaves only untagged totals', async () => {
    for (const count of [5, 10]) {
      const c = await fixture(UNIT, 1, count), family = c.families[0];
      const receipt = await c.send(family, hiddenPayment(UNIT, count));
      const change = await decrypt64(c.transfers(receipt)[1].args.amount, c.tk, family);
      assert.equal(change === BigInt(count) && await c.holds(family) === 16n, true);
      const value = await decrypt64(await c.contract.totalOf(count), c.at, c.shops[count - 1]);
      assert.equal(value === UNIT - 16n && readPayment(value).shop === 0, true);
    }
  });
});
