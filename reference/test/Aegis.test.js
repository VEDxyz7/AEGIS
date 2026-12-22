const { ethers, fhevm } = require("hardhat");
const { FhevmType } = require("@fhevm/hardhat-plugin");
const assert = require("assert");

const CAP = 500, DAY = 86400, FAR = 2 ** 47;
const dec = async (h, addr, who) => Number(await fhevm.userDecryptEuint(FhevmType.euint64, h, addr, who));
const denied = (h, addr, who) => assert.rejects(fhevm.userDecryptEuint(FhevmType.euint64, h, addr, who), undefined, "decryption should be denied");
const skip = async (s) => { await ethers.provider.send("evm_increaseTime", [s]); await ethers.provider.send("evm_mine", []); };

// coverage: [[aCovers, bCovers], ...] one row per household
async function setup(coverage, { minGroup = 3, money = [1e6, 1e6] } = {}) {
  const s = await ethers.getSigners();
  const [registrar, auditor, treasury, A, B, outsider] = s;
  // fresh wallets, because programmes can have more families than the default test accounts
  const fam = [];
  for (let i = 0; i < coverage.length; i++) fam.push(ethers.Wallet.createRandom().connect(ethers.provider));
  const token = await (await ethers.getContractFactory("MockCUSD")).deploy();
  const now = (await ethers.provider.getBlock("latest")).timestamp;
  const aegis = await (await ethers.getContractFactory("Aegis")).deploy(await token.getAddress(), registrar.address, auditor.address,
    treasury.address, CAP, minGroup, now + 30 * DAY, [A.address, B.address]);
  const at = await aegis.getAddress(), tk = await token.getAddress();
  for (let i = 0; i < coverage.length; i++) {
    const e = await fhevm.createEncryptedInput(at, registrar.address).addBool(coverage[i][0]).addBool(coverage[i][1]).encrypt();
    await (await aegis.connect(registrar).enrol(fam[i].address, e.handles, e.inputProof)).wait();
  }
  await (await aegis.connect(registrar).lock()).wait();
  for (const [i, x] of [A, B].entries()) { await token.mint(x.address, money[i]); await token.connect(x).setOperator(at, FAR); }
  return { s, registrar, auditor, treasury, A, B, outsider, fam, token, aegis, at, tk };
}
async function fund(c, who, id, rate) {
  const e = await fhevm.createEncryptedInput(c.at, who.address).add64(rate).encrypt();
  await (await c.aegis.connect(who).fund(e.handles[0], e.inputProof)).wait();
  const h = (await c.aegis.roundOf(id)).funded;
  const r = await fhevm.publicDecrypt([h]);
  await (await c.aegis.confirmFunding(id, r.clearValues[h], r.decryptionProof)).wait();
  return r.clearValues[h];
}
const run = async (c, id, step = 6) => { const out = []; while ((await c.aegis.roundOf(id)).status === 2n) out.push(await (await c.aegis.process(id, step)).wait()); return out; };
const bal = async (c, w) => dec(await c.token.confidentialBalanceOf(w.address), c.tk, w);

describe("AEGIS", () => {
  it("pays the gap: $350 from A, then exactly $150 of B's $250", async () => {
    const c = await setup([[true, true], [true, false], [false, true], [false, false]]);
    assert.equal(await fund(c, c.A, 0, 350), true); await run(c, 0);
    assert.equal(await fund(c, c.B, 1, 250), true); await run(c, 1);
    assert.deepEqual([await bal(c, c.fam[0]), await bal(c, c.fam[1]), await bal(c, c.fam[2]), await bal(c, c.fam[3])], [500, 350, 250, 0]);
    assert.equal(await dec(await c.aegis.receivedOf(0), c.at, c.fam[0]), 500);
  });

  it("ATTACK agency B tries to decrypt everything it is not meant to see", async () => {
    const c = await setup([[true, true], [true, false], [false, true]]);
    await fund(c, c.A, 0, 350); await run(c, 0); await fund(c, c.B, 1, 250); const rc = await run(c, 1);
    for (const who of [c.B, c.A, c.registrar, c.outsider]) for (let h = 0; h < 3; h++) {
      await denied(await c.aegis.receivedOf(h), c.at, who);
      await denied(await c.token.confidentialBalanceOf(c.fam[h].address), c.tk, who);
    }
    const [ra, rb] = [await c.aegis.roundOf(0), await c.aegis.roundOf(1)];
    for (const h of [ra.rate, ra.covered, ra.left, ra.full, ra.reduced, rb.left, rb.full, rb.reduced]) await denied(h, c.at, c.B);
    for (let h = 0; h < 3; h++) await assert.rejects(fhevm.userDecryptEbool(await c.aegis.coverageOf(h, 1), c.at, c.B));
    const paid = rc[0].logs.filter((l) => l.address === c.tk).map((l) => { try { return c.token.interface.parseLog(l); } catch { return null; } }).filter((p) => p && p.name === "ConfidentialTransfer");
    assert.equal(paid.length, 3);                               // one transfer per family, covered or not
    for (const p of paid) await denied(p.args.amount, c.tk, c.B);
    assert.equal(await dec(paid[0].args.amount, c.tk, c.fam[0]), 150); // the family can open its own receipt
    assert.equal(await dec(paid[1].args.amount, c.tk, c.fam[1]), 0);
    await denied(await c.aegis.receivedOf(0), c.at, c.fam[1]); // families cannot read each other
    assert.equal(await dec(rb.covered, c.at, c.B), 2);          // B knows only how many it covers
    assert.equal(await dec(rb.left, c.at, c.auditor), 100);     // auditor sees totals, not families
    await denied(await c.aegis.receivedOf(0), c.at, c.auditor);
  });

  it("ATTACK an observer compares wallets across rounds: every family looks identical", async () => {
    const c = await setup([[true, true], [true, false], [false, true], [false, false], [true, true], [false, true]]);
    await fund(c, c.A, 0, 350); const ra = await run(c, 0); await fund(c, c.B, 1, 250); const rb = await run(c, 1);
    for (const receipts of [ra, rb]) {
      const seen = Object.fromEntries(c.fam.map((f) => [f.address, []]));
      let cur = [];
      for (const r of receipts) for (const l of r.logs) {
        cur.push(l.address + l.topics[0]);
        let p = null; try { p = c.aegis.interface.parseLog(l); } catch {}
        if (p && p.name === "Processed") { seen[c.fam[Number(p.args.household)].address] = cur; cur = []; }
      }
      const shapes = Object.values(seen).map((x) => x.join());
      assert(shapes[0].length > 0);
      // first family of a batch also carries the batch's setup log
      assert.equal(new Set(shapes.slice(1)).size, 1, "log shape differs between families");
    }
  });

  it("blocks a round that is $1 short, moves nothing, then accepts the retry", async () => {
    const c = await setup([[false, true], [false, true], [false, true]], { money: [1e6, 749] });
    assert.equal(await fund(c, c.B, 1, 250), false);
    assert.equal(await bal(c, c.B), 749);
    await assert.rejects(c.aegis.process(1, 1));
    await c.token.mint(c.B.address, 1);
    assert.equal(await fund(c, c.B, 1, 250), true);
    assert.equal(await bal(c, c.B), 0);
  });

  it("ATTACK forged funding result, replay, second round, self-enrolment, late enrolment", async () => {
    const c = await setup([[true, true], [true, true]], { money: [1e6, 10] });
    const e = await fhevm.createEncryptedInput(c.at, c.B.address).add64(250).encrypt();
    await (await c.aegis.connect(c.B).fund(e.handles[0], e.inputProof)).wait();
    const h = (await c.aegis.roundOf(1)).funded; const r = await fhevm.publicDecrypt([h]);
    assert.equal(r.clearValues[h], false);
    await assert.rejects(c.aegis.confirmFunding(1, true, r.decryptionProof));   // lie about the result
    await c.aegis.confirmFunding(1, false, r.decryptionProof);
    await fund(c, c.A, 0, 350); await run(c, 0);
    await assert.rejects(c.aegis.process(0, 1));                                // replay
    const e2 = await fhevm.createEncryptedInput(c.at, c.A.address).add64(1).encrypt();
    await assert.rejects(c.aegis.connect(c.A).fund(e2.handles[0], e2.inputProof));
    for (const who of [c.B, c.registrar]) { const x = await fhevm.createEncryptedInput(c.at, who.address).addBool(true).addBool(true).encrypt();
      await assert.rejects(c.aegis.connect(who).enrol(c.outsider.address, x.handles, x.inputProof)); }
    assert.equal(await bal(c, c.fam[0]), 350);
  });

  it("interleaves competing rounds over random families and matches a plain model", async () => {
    for (let t = 0; t < 4; t++) {
      const n = 16, cov = Array.from({ length: n }, () => [Math.random() < 0.6, Math.random() < 0.6]);
      const ra = 1 + Math.floor(Math.random() * 600), rb = 1 + Math.floor(Math.random() * 600);
      const c = await setup(cov, { minGroup: 2 });
      await fund(c, c.A, 0, ra); await fund(c, c.B, 1, rb);
      const got = Array(n).fill(0), next = [0, 0], left = [Math.min(ra, CAP) * cov.filter((x) => x[0]).length, Math.min(rb, CAP) * cov.filter((x) => x[1]).length];
      while (next[0] < n || next[1] < n) { let a = Math.random() < 0.5 ? 0 : 1; if (next[a] >= n) a = 1 - a;
        const k = 1 + Math.floor(Math.random() * 5); await (await c.aegis.process(a, k)).wait();
        for (let i = 0; i < k && next[a] < n; i++, next[a]++) { const p = cov[next[a]][a] ? Math.min(Math.min([ra, rb][a], CAP), CAP - got[next[a]]) : 0; got[next[a]] += p; left[a] -= p; } }
      for (let i = 0; i < n; i++) { const b = await bal(c, c.fam[i]); assert.equal(b, got[i]); assert(b <= CAP); }
      for (const a of [0, 1]) assert.equal(await dec((await c.aegis.roundOf(a)).left, c.at, c.auditor), left[a]);
    }
  });

  it("refunds B when the group is large enough, and that refund is its spending report", async () => {
    const cov = Array.from({ length: 12 }, (_, i) => [i % 2 === 0, true]);
    const c = await setup(cov, { minGroup: 5 });
    await fund(c, c.A, 0, 350); await run(c, 0); await fund(c, c.B, 1, 250); await run(c, 1);
    const before = await bal(c, c.B);
    await assert.rejects(c.aegis.settle(1));               // not before the programme closes
    await skip(31 * DAY); await (await c.aegis.settle(1)).wait();
    assert.equal(await bal(c, c.B) - before, 600);         // 6 reduced families x $100 unspent
    await assert.rejects(c.aegis.settle(1));
  });

  it("holds the refund for a small or lopsided group, then sweeps it once to the treasury", async () => {
    for (const cov of [[[true, true], [false, true]], Array.from({ length: 8 }, () => [true, true])]) {
      const c = await setup(cov, { minGroup: 3 });
      await fund(c, c.A, 0, 350); await run(c, 0); await fund(c, c.B, 1, 250); await run(c, 1);
      const before = await bal(c, c.B); await skip(31 * DAY);
      await (await c.aegis.settle(1)).wait(); assert.equal(await bal(c, c.B), before);
      await (await c.aegis.settle(0)).wait(); await assert.rejects(c.aegis.sweep());
      await skip(31 * DAY); await (await c.aegis.sweep()).wait(); await assert.rejects(c.aegis.sweep());
      assert.equal(await bal(c, c.treasury), 100 * cov.filter((x) => x[0] && x[1]).length);
      assert.equal(await dec(await c.token.confidentialBalanceOf(c.treasury.address), c.tk, c.treasury), await bal(c, c.treasury));
    }
  });

  it("measures compute per batch", async () => {
    const c = await setup(Array.from({ length: 16 }, () => [true, true]));
    await fund(c, c.A, 0, 350);
    for (const k of [1, 6, 9]) { const h = fhevm.computeTransactionHCU(await (await c.aegis.process(0, k)).wait());
      console.log(`      ${k} families: ${(h.globalHCU / 1e6).toFixed(2)}M of 20M, depth ${(h.maxHCUDepth / 1e6).toFixed(2)}M of 5M`); }
  });
});
