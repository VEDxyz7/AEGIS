import assert from 'node:assert/strict';
import { UNIT, advance, balance, decrypt64, decryptSize, encryptEnrolment, ethers, fhevm, fund, gas, getFundingProof,
  helpers, logsOf, process, round, seeded, setup as create, submitFunding } from './helpers/aegis.js';

const cap = 12_300n * UNIT;
const first = 10_800n * UNIT;
const gap = 1_500n * UNIT;

for (const contractName of ['Aegis', 'AegisFair']) describe(`AEGIS per person, ${contractName}`, function () {
  const setup = (coverage, options = {}) => create(coverage, { contractName, ...options });
  this.timeout(120_000);

  it('pays the exact UAH gap at six decimals and caps an oversized offer', async () => {
    const c = await setup([[true, true], [true, true]], { sizes: [1, 3] });
    await fund(c, 0, first);
    const [a] = await round(c, 0);
    await fund(c, 1, cap + UNIT);
    const [b] = await round(c, 1);
    const amounts = async receipt => Promise.all(logsOf(c.token, c.tk, receipt, 'ConfidentialTransfer')
      .map((log, i) => decrypt64(log.args.amount, c.tk, c.families[i])));
    assert.deepEqual(await amounts(a), [first, first * 3n]);
    assert.deepEqual(await amounts(b), [gap, gap * 3n]);
    assert.deepEqual(await Promise.all(c.families.map(f => balance(c, f))), [cap, 36_900n * UNIT]);
    assert.equal(await decrypt64((await c.aegis.roundOf(1)).covered, c.at, c.agencies[1]), 4n);
    assert.equal(await decrypt64((await c.aegis.roundOf(1)).left, c.at, c.auditor), first * 4n);
  });

  it('clamps size 12 to ten and excludes size zero from both refund groups', async () => {
    const c = await setup([[true, true], [true, true], [false, true], [true, true], [false, true]],
      { sizes: [12, 3, 1, 0, 0] });
    const { families: f } = c;
    assert.equal(await decryptSize(await c.aegis.householdSizeOf(0), c.at, f[0]), 10);
    assert.equal(await decrypt64(await c.aegis.limitOf(0), c.at, f[0]), cap * 10n);
    await fund(c, 0, first);
    await round(c, 0);
    await fund(c, 1, cap);
    await round(c, 1);
    assert.equal(await decrypt64((await c.aegis.roundOf(1)).covered, c.at, c.agencies[1]), 14n);
    assert.equal(await balance(c, f[0]), cap * 10n);
    assert.equal(await balance(c, f[3]), 0n);
    assert.equal(await balance(c, f[4]), 0n);
    const before = await balance(c, c.agencies[1]);
    await advance(3600);
    await (await c.aegis.settle(1, gas)).wait();
    assert.equal(await balance(c, c.agencies[1]), before);
    // AegisFair counts both groups at settlement.
    const r = await c.aegis.roundOf(1);
    assert.equal(await decrypt64(r.full, c.at, c.auditor), 1n);
    assert.equal(await decrypt64(r.reduced, c.at, c.auditor), 2n);
  });

  it('matches the integer model for twenty seeded confirmation orders', async () => {
    for (let seed = 101; seed <= 120; seed++) {
      const random = seeded(seed);
      const n = 8;
      const coverage = Array.from({ length: n }, () => Array.from({ length: 3 }, () => random() < .62));
      const sizes = coverage.map(() => Math.floor(random() * 13));
      const rates = [first, cap + UNIT, 7_523n * UNIT];
      const c = await setup(coverage, { sizes });
      const got = sizes.map(() => 0n);
      const cursor = [0, 0, 0];
      const paid = [0n, 0n, 0n];
      const order = [0, 1, 2];
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      for (const i of [0, 1, 2]) await submitFunding(c, i, rates[i]);
      for (const agency of order) {
        const { clearValue, checkSignaturesArgs } = await getFundingProof(c, agency);
        assert.equal(clearValue, true);
        await (await c.aegis.confirmFunding(agency, clearValue, checkSignaturesArgs.decryptionProof, gas)).wait();
      }
      for (const agency of order) while (cursor[agency] < n) {
        const count = 1 + Math.floor(random() * 4);
        const receipt = await process(c, agency, count);
        const transfers = logsOf(c.token, c.tk, receipt, 'ConfidentialTransfer');
        const end = Math.min(cursor[agency] + count, n);
        assert.equal(transfers.length, end - cursor[agency]);
        for (const [j, log] of transfers.entries()) {
          const h = cursor[agency] + j;
          const people = BigInt(Math.min(10, sizes[h]));
          const rate = rates[agency] > cap ? cap : rates[agency];
          const offer = coverage[h][agency] ? rate * people : 0n;
          const left = cap * people - got[h];
          const pay = offer < left ? offer : left;
          assert.equal(await decrypt64(log.args.amount, c.tk, c.families[h]), pay, `seed ${seed}, family ${h}`);
          got[h] += pay;
          paid[agency] += pay;
        }
        cursor[agency] = end;
      }
      for (const [i, family] of c.families.entries()) assert.equal(await balance(c, family), got[i]);
      for (const i of [0, 1, 2]) {
        const count = sizes.reduce((sum, size, h) => sum + (coverage[h][i] ? Math.min(10, size) : 0), 0);
        const rate = rates[i] > cap ? cap : rates[i];
        const info = await c.aegis.roundOf(i);
        assert.equal(await decrypt64(info.covered, c.at, c.agencies[i]), BigInt(count));
        assert.equal(await decrypt64(info.left, c.at, c.auditor), rate * BigInt(count) - paid[i]);
      }
    }
  });

  it('rejects out-of-order processing while an unconfirmed round leaves confirmed rounds free', async () => {
    const c = await setup([[true, true, true], [true, true, true]]);
    await submitFunding(c, 0, cap);
    await fund(c, 2, first);
    await fund(c, 1, cap);
    await assert.rejects(c.aegis.process(1, 0, 1, gas));
    await process(c, 2, 1);
    await assert.rejects(c.aegis.process(1, 0, 1, gas));
    assert.equal((await c.aegis.roundOf(1)).next, 0n);
    await round(c, 2);
    await round(c, 1);
    assert.equal((await c.aegis.roundOf(0)).status, 1n);
    assert.equal(await balance(c, c.families[0]), cap);
  });

  it('denies family size, limit, total, receipts and coverage to unauthorised roles', async () => {
    const c = await setup([[true, true, true], [true, false, true]], { sizes: [4, 2] });
    const initial = await c.aegis.receivedOf(0);
    assert.equal(await decrypt64(initial, c.at, c.families[0]), 0n);
    for (const who of [...c.agencies, c.families[1], c.registrar, c.auditor, c.outsider, c.treasury]) {
      await assert.rejects(decrypt64(initial, c.at, who));
    }
    await fund(c, 0, first);
    const [receipt] = await round(c, 0);
    const transfer = logsOf(c.token, c.tk, receipt, 'ConfidentialTransfer')[0];
    const [owner, other] = c.families;
    const size = await c.aegis.householdSizeOf(0);
    const limit = await c.aegis.limitOf(0);
    const total = await c.aegis.receivedOf(0);
    const coverage = await c.aegis.coverageOf(0, 0);
    const data = await c.aegis.roundOf(0);
    assert.equal(await decryptSize(size, c.at, owner), 4);
    assert.equal(await decrypt64(limit, c.at, owner), 4n * cap);
    assert.equal(await decrypt64(total, c.at, owner), 4n * first);
    assert.equal(await decrypt64(transfer.args.amount, c.tk, owner), 4n * first);
    for (const who of [...c.agencies, other, c.registrar, c.auditor, c.outsider, c.treasury]) {
      await assert.rejects(decryptSize(size, c.at, who));
      await assert.rejects(decrypt64(limit, c.at, who));
      await assert.rejects(decrypt64(total, c.at, who));
      await assert.rejects(decrypt64(transfer.args.amount, c.tk, who));
      await assert.rejects(helpers.decryptBool({ ebool: coverage, contractAddress: c.at, userAddress: who.address }));
      if (who.address !== c.agencies[0].address) await assert.rejects(decrypt64(data.covered, c.at, who));
      if (who.address !== c.auditor.address) {
        for (const handle of [data.left, data.full, data.reduced]) await assert.rejects(decrypt64(handle, c.at, who));
      }
      await assert.rejects(decrypt64(data.rate, c.at, who));
    }
    await assert.rejects(helpers.decryptPublicUint8({ euint8: size }));
    await assert.rejects(helpers.decryptPublicUint64({ euint64: limit }));
    await assert.rejects(helpers.decryptPublicUint64({ euint64: total }));
    await assert.rejects(helpers.decryptPublicUint64({ euint64: transfer.args.amount }));
  });

  it('rejects role collisions in deployment and household enrolment', async () => {
    const c = await setup([[true, true, true]], { withRoster: false });
    const agency = c.agencies.map(a => a.address);
    const cfg = [c.tk, c.registrar.address, c.auditor.address, c.treasury.address, cap, 2,
      c.closesAt, agency, c.sweepDelay, c.cancelDelay];
    for (const [index, address] of [[1, ethers.ZeroAddress], [0, c.outsider.address], [2, agency[0]],
      [3, c.auditor.address], [3, agency[1]]]) {
      const wrong = cfg.slice();
      wrong[index] = address;
      await assert.rejects(ethers.deployContract(contractName, wrong, gas));
    }
    for (const address of [...agency, c.registrar.address, c.auditor.address, c.treasury.address, c.tk, c.at]) {
      const e = await encryptEnrolment(1, [true, true, true], c.at, c.registrar.address);
      await assert.rejects(c.aegis.connect(c.registrar).enrol(address, e.encryptedValues[0],
        e.encryptedValues.slice(1), e.inputProof, gas));
    }
  });

  it('keeps calls and events uniform and rejects a stale batch while the round is active', async () => {
    const c = await setup([[true, true], [false, true], [true, true], [true, false], [false, false]],
      { sizes: [0, 4, 2, 1, 3] });
    await fund(c, 0, first);
    await round(c, 0);
    await fund(c, 1, cap);
    const signatures = [];
    for (let i = 0; i < 4; i++) {
      const receipt = await process(c, 1, 1);
      assert.equal(logsOf(c.token, c.tk, receipt, 'ConfidentialTransfer').length, 1);
      assert.equal(logsOf(c.aegis, c.at, receipt, 'Processed')[0].args.household, BigInt(i));
      const trace = await ethers.provider.send('debug_traceTransaction', [receipt.hash,
        { disableMemory: true, disableStack: true, disableStorage: true }]);
      const calls = trace.structLogs.filter(op => op.depth === 1 && /^(CALL|DELEGATECALL|STATICCALL)$/.test(op.op))
        .map(op => op.op);
      signatures.push({ calls, events: receipt.logs.map(log => [log.address, log.topics[0]]) });
      if (i === 0) await assert.rejects(c.aegis.process(1, 0, 1, gas));
    }
    assert.ok(signatures[0].calls.length > 0);
    for (const sig of signatures.slice(1)) assert.deepEqual(sig, signatures[0]);
    await round(c, 1);
  });

  it('uses one neutral first-round settlement and sweeps a held refund after the configured delay', async () => {
    const c = await setup([[true, true], [false, true]], { sizes: [2, 1], sweepDelay: 60 });
    await fund(c, 0, first);
    await round(c, 0);
    await fund(c, 1, cap);
    await round(c, 1);
    assert.equal(await c.aegis.sweepDelay(), 60n);
    const a = await balance(c, c.agencies[0]);
    const b = await balance(c, c.agencies[1]);
    await advance(3600);
    const ra = await (await c.aegis.settle(0, gas)).wait();
    const rb = await (await c.aegis.settle(1, gas)).wait();
    assert.equal(await balance(c, c.agencies[0]), a);
    assert.equal(await balance(c, c.agencies[1]), b);
    assert.deepEqual(ra.logs.map(l => [l.address, l.topics[0]]), rb.logs.map(l => [l.address, l.topics[0]]));
    assert.equal((await c.aegis.roundOf(0)).status, (await c.aegis.roundOf(1)).status);
    await assert.rejects(c.aegis.sweep(gas));
    await advance(60);
    await (await c.aegis.sweep(gas)).wait();
    assert.equal(await balance(c, c.treasury), 2n * first);
  });

  it('measures per-person HCU and gas at 1, 6, 7 and 8 families', async () => {
    for (const n of [1, 6, 7, 8]) {
      const c = await setup(Array.from({ length: 9 }, () => [true, true]), { sizes: Array(9).fill(10) });
      await fund(c, 0, cap);
      const receipt = await process(c, 0, n);
      const hcu = await fhevm.computeTransactionHCU(receipt.hash);
      console.log(`      ${n} families: ${hcu.globalHCU} HCU, depth ${hcu.maxHCUDepth}, ${receipt.gasUsed} gas`);
      assert.equal((await c.aegis.roundOf(0)).next, BigInt(n));
    }
  });
});
