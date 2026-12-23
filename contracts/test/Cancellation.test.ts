import assert from 'node:assert/strict';
import { UNIT, advance, balance, decrypt64, decryptSize, ethers, fund, gas, getFundingProof,
  helpers, logsOf, round, setup as create, submitFunding } from './helpers/aegis.js';

const rate = 12_300n * UNIT;
const cancelDelay = 120;

async function reach(time) {
  await ethers.provider.send('evm_setNextBlockTimestamp', [time]);
  await ethers.provider.send('evm_mine', []);
}

for (const contractName of ['Aegis', 'AegisFair']) describe(`Unconfirmed funding recovery, ${contractName}`, () => {
  const setup = (coverage, options = {}) => create(coverage, { contractName, ...options });
  it('rejects early, inactive and active cancellation, duplicate cancellation and a valid late proof', async () => {
    const c = await setup([[true, true, true]], { cancelDelay });
    const outsider = c.aegis.connect(c.outsider);
    assert.equal(await c.aegis.cancelDelay(), BigInt(cancelDelay));
    await submitFunding(c, 0, rate);
    await fund(c, 1, rate);
    const signed = await getFundingProof(c, 0);
    assert.equal(signed.clearValue, true);
    await reach(c.closesAt + cancelDelay - 2);
    await assert.rejects(outsider.cancelUnconfirmed(0, gas));
    await reach(c.closesAt + cancelDelay);
    await assert.rejects(outsider.cancelUnconfirmed(1, gas));
    await assert.rejects(outsider.cancelUnconfirmed(2, gas));
    await (await outsider.cancelUnconfirmed(0, gas)).wait();
    assert.equal((await c.aegis.roundOf(0)).status, 5n);
    await assert.rejects(outsider.cancelUnconfirmed(0, gas));
    await assert.rejects(c.aegis.confirmFunding(0, true, signed.checkSignaturesArgs.decryptionProof, gas));
    await assert.rejects(c.aegis.process(0, 0, 1, gas));
  });

  it('returns the actual deposit or zero with the same events and grants no family access', async () => {
    const receipts = [];
    for (const money of [3n * rate, 3n * rate - 1n]) {
      const c = await setup([[true, true], [true, false]], { sizes: [2, 1], money, cancelDelay });
      const agency = c.agencies[0];
      await submitFunding(c, 0, rate);
      const before = await balance(c, agency);
      const ag = await c.aegis.getAddress();
      await reach(c.closesAt + cancelDelay);
      const receipt = await (await c.aegis.connect(c.outsider).cancelUnconfirmed(0, gas)).wait();
      const amount = logsOf(c.token, c.tk, receipt, 'ConfidentialTransfer')[0].args.amount;
      assert.equal(await decrypt64(amount, c.tk, agency), money === 3n * rate ? money : 0n);
      assert.equal(await balance(c, agency), money);
      assert.equal(await balance(c, agency) - before, money === 3n * rate ? money : 0n);
      const event = logsOf(c.aegis, ag, receipt, 'RoundCancelled')[0];
      assert.deepEqual([...event.args], [0n]);
      receipts.push(receipt.logs.map(l => [l.address === ag, l.address === c.tk, l.topics[0]]));
      for (const i of [0, 1]) {
        await assert.rejects(decryptSize(await c.aegis.householdSizeOf(i), c.at, agency));
        await assert.rejects(decrypt64(await c.aegis.limitOf(i), c.at, agency));
        await assert.rejects(decrypt64(await c.aegis.receivedOf(i), c.at, agency));
        await assert.rejects(helpers.decryptBool({ ebool: await c.aegis.coverageOf(i, 0),
          contractAddress: c.at, userAddress: agency.address }));
      }
      const left = (await c.aegis.roundOf(0)).left;
      await assert.rejects(decrypt64(left, c.at, agency));
      assert.equal((await c.aegis.roundOf(0)).next, 0n);
    }
    assert.deepEqual(receipts[0], receipts[1]);
  });

  it('unblocks settlement and sweep of other rounds once the pending round is cancelled', async () => {
    const c = await setup([[true, true, true], [true, false, true]], { cancelDelay });
    await submitFunding(c, 0, rate);
    await fund(c, 1, rate);
    await round(c, 1);
    await fund(c, 2, rate);
    await round(c, 2);
    await reach(c.closesAt + c.sweepDelay);
    await assert.rejects(c.aegis.settle(1, gas));
    await assert.rejects(c.aegis.sweep(gas));
    await advance(cancelDelay);
    await (await c.aegis.cancelUnconfirmed(0, gas)).wait();
    await (await c.aegis.settle(1, gas)).wait();
    await (await c.aegis.settle(2, gas)).wait();
    await (await c.aegis.sweep(gas)).wait();
    assert.equal(await balance(c, c.treasury), rate);
    assert.equal(await c.aegis.swept(), true);
  });
});
