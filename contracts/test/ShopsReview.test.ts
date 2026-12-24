import assert from 'node:assert/strict';
import { ethers, fhevm, helpers, gas, UNIT, decrypt64 } from './helpers/aegis.js';
import { hiddenPayment } from '../scripts/shopcode.ts';

describe('Spending adversarial regressions', function () {
  this.timeout(120_000);
  async function fixture() {
    const all = await ethers.getSigners(), family = all[40], other = all[41], wallets = all.slice(20, 28);
    const token = await ethers.deployContract('MockCUSD', [], gas), tk = await token.getAddress();
    const shops = await ethers.deployContract('Shops', [tk, wallets.map(w => w.address)], gas), at = await shops.getAddress();
    await (await token.mint(family.address, 100n * UNIT, gas)).wait();
    return { token, tk, shops, at, family, other, wallets };
  }
  it('reused input still debits real money and cannot fabricate an unpaid shop receipt', async () => {
    const c = await fixture(), value = hiddenPayment(75n * UNIT, 3);
    const input = await helpers.encryptUint64({ value, contractAddress: c.tk, userAddress: c.family.address });
    const transfer = who => c.token.connect(who)['confidentialTransferAndCall(address,bytes32,bytes,bytes)'](
      c.at, input.externalEuint64, input.inputProof, '0x', gas);
    for (let i = 0; i < 3; i++) await (await transfer(c.family)).wait();
    for (const i of [2, 3]) assert.equal(await decrypt64((await c.shops.paymentOf(i)).paid, c.at, c.family) === 0n, true);
    await assert.rejects(transfer(c.other));
    assert.equal(await c.shops.payments(), 3n);
    await (await c.shops.payOut(gas)).wait();
    assert.equal(await decrypt64(await c.token.confidentialBalanceOf(c.wallets[2].address), c.tk, c.wallets[2]) === value - 3n, true);
  });
  it('many tiny payments do not increase payout work, and a contract shop cannot block the other seven', async () => {
    const c = await fixture();
    const send = async () => {
      const e = await helpers.encryptUint64({ value: hiddenPayment(10_000n, 3), contractAddress: c.tk, userAddress: c.family.address });
      return (await c.token.connect(c.family)['confidentialTransferAndCall(address,bytes32,bytes,bytes)'](c.at, e.externalEuint64, e.inputProof, '0x', gas)).wait();
    };
    await send();
    await (await c.shops.payOut(gas)).wait(); // Initialise the eight public recipient balance slots before comparing history lengths.
    await send();
    const first = await (await c.shops.payOut(gas)).wait();
    for (let i = 0; i < 32; i++) await send();
    const second = await (await c.shops.payOut(gas)).wait();
    const [a, b] = await Promise.all([first, second].map(r => fhevm.computeTransactionHCU(r.hash)));
    assert.equal(a.globalHCU, b.globalHCU);
    assert.equal(first.logs.length, second.logs.length);
    const list = [c.tk, ...c.wallets.slice(1).map(w => w.address)];
    // A different token contract is an unusual shop address; no receiver callback is made during payOut.
    const unusual = await ethers.deployContract('MockCUSD', [], gas);
    list[0] = await unusual.getAddress();
    const shared = await ethers.deployContract('Shops', [c.tk, list], gas);
    const e = await helpers.encryptUint64({ value: hiddenPayment(UNIT, 3), contractAddress: c.tk, userAddress: c.family.address });
    await (await c.token.connect(c.family)['confidentialTransferAndCall(address,bytes32,bytes,bytes)'](await shared.getAddress(), e.externalEuint64, e.inputProof, '0x', gas)).wait();
    assert.equal((await (await shared.payOut(gas)).wait()).status, 1);
  });
});
