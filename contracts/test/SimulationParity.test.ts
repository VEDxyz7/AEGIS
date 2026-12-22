import assert from 'node:assert/strict';
import { parityFixture, programmePayments } from '../../simulation/src/model.ts';
import { balance, decrypt64, fund, logsOf, round, setup } from './helpers/aegis.js';

describe('Simulation parity', function () {
  this.timeout(60_000);

  it('matches every receipt for 50 seeded families and three agencies', async () => {
    const fixture = parityFixture();
    const expected = programmePayments(fixture);
    const c = await setup(fixture.coverage, { sizes: fixture.sizes, limit: fixture.limit });
    for (const [agency, rate] of fixture.rates.entries()) {
      await fund(c, agency, rate);
      const receipts = await round(c, agency);
      const transfers = receipts.flatMap(r => logsOf(c.token, c.tk, r, 'ConfidentialTransfer'));
      assert.equal(transfers.length, c.families.length);
      for (const [i, event] of transfers.entries()) {
        assert.equal(event.args.to, c.families[i].address);
        assert.equal(await decrypt64(event.args.amount, c.tk, c.families[i]), expected[agency][i]);
      }
    }
    for (const [i, family] of c.families.entries()) {
      assert.equal(await balance(c, family), expected.reduce((sum, items) => sum + items[i], 0n));
    }
  });
});
