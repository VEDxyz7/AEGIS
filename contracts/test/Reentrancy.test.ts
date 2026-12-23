import assert from 'node:assert/strict';
import { UNIT, advance, ethers, fund, gas, round, setup as create, submitFunding } from './helpers/aegis.js';

for (const contractName of ['Aegis', 'AegisFair']) describe(`Token callback guard, ${contractName}`, () => {
  const setup = (coverage, options = {}) => create(coverage, { contractName, ...options });
  it('rejects reentrant entry before checking the callback arguments during all five token operations', async () => {
    const c = await setup([[true, true], [false, true]], { tokenName: 'CallbackProbeToken', cancelDelay: 60 });
    const verify = async () => assert.equal(await c.token.callbackError(), ethers.id('ReentrancyGuardReentrantCall()').slice(0, 10));
    await fund(c, 0, 10_800n * UNIT);
    await verify();
    await round(c, 0);
    await verify();
    await submitFunding(c, 1, 10_800n * UNIT);
    await advance(3660);
    await (await c.aegis.cancelUnconfirmed(1, gas)).wait();
    await verify();
    await (await c.aegis.settle(0, gas)).wait();
    await verify();
    await (await c.aegis.sweep(gas)).wait();
    await verify();
  });
});
