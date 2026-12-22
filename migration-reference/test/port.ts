import assert from 'node:assert/strict';
import { network } from 'hardhat';
const { ethers, fhevm } = await network.connect();
const DAY = 86400, H = fhevm.helpers as any;
async function setup(cov: boolean[][], moneyB = 1_000_000) {
  const [reg, aud, tre, A, B, out] = await ethers.getSigners();
  const token: any = await ethers.deployContract('MockCUSD');
  const now = (await ethers.provider.getBlock('latest'))!.timestamp;
  const ae: any = await ethers.deployContract('Aegis', [await token.getAddress(), reg.address, aud.address, tre.address, 500, 2, now + 30 * DAY, [A.address, B.address]]);
  const at = await ae.getAddress(), tk = await token.getAddress(); const all = await ethers.getSigners(); const fam = all.slice(6, 6 + cov.length);
  for (let i = 0; i < cov.length; i++) {
    const r: any = await fhevm.client.encryptValues({ values: cov[i].map((v) => ({ type: 'ebool', value: v })) as any, contractAddress: at as any, userAddress: reg.address as any });
    await (await ae.connect(reg).enrol(fam[i].address, r.encryptedValues, r.inputProof)).wait();
  }
  await (await ae.connect(reg).lock()).wait();
  for (const [x, m] of [[A, 1_000_000], [B, moneyB]] as any) { await token.mint(x.address, m); await token.connect(x).setOperator(at, 2 ** 47); }
  return { reg, aud, A, B, out, token, ae, at, tk, fam };
}
async function submit(c: any, who: any, rate: number) { const e = await H.encryptUint64({ value: rate, contractAddress: c.at, userAddress: who.address }); await (await c.ae.connect(who).fund(e.externalEuint64, e.inputProof)).wait(); }
async function confirm(c: any, id: number, lie = false) {
  const { clearValue, checkSignaturesArgs: s } = await H.decryptPublicBoolWithSignatures({ ebool: (await c.ae.roundOf(id)).funded });
  await (await c.ae.confirmFunding(id, lie ? !clearValue : clearValue, s.decryptionProof)).wait(); return clearValue; }
const bal = async (c: any, w: any) => Number(await H.decryptUint64({ euint64: await c.token.confidentialBalanceOf(w.address), contractAddress: c.tk, userAddress: w.address }));
describe('AEGIS on 0.14.9', () => {
  it('pays the exact gap and denies agency B', async () => {
    const c = await setup([[true, true], [true, false], [false, true], [false, false]]);
    await submit(c, c.A, 350); assert.equal(await confirm(c, 0), true); await (await c.ae.process(0, 9)).wait();
    await submit(c, c.B, 250); assert.equal(await confirm(c, 1), true); await (await c.ae.process(1, 9)).wait();
    assert.deepEqual([await bal(c, c.fam[0]), await bal(c, c.fam[1]), await bal(c, c.fam[2]), await bal(c, c.fam[3])], [500, 350, 250, 0]);
    for (let i = 0; i < 4; i++) for (const w of [c.A, c.B, c.reg, c.aud, c.out]) await assert.rejects(H.decryptUint64({ euint64: await c.ae.receivedOf(i), contractAddress: c.at, userAddress: w.address }));
    assert.equal(Number(await H.decryptUint64({ euint64: await c.ae.receivedOf(0), contractAddress: c.at, userAddress: c.fam[0].address })), 500);
  });
  it('$1 short moves nothing; forged result rejected; retry works', async () => {
    const c = await setup([[false, true], [false, true], [false, true]], 749);
    await submit(c, c.B, 250); await assert.rejects(confirm(c, 1, true)); assert.equal(await confirm(c, 1), false); assert.equal(await bal(c, c.B), 749);
    await c.token.mint(c.B.address, 1); await submit(c, c.B, 250); assert.equal(await confirm(c, 1), true); assert.equal(await bal(c, c.B), 0);
  });
  it('HCU', async () => {
    const c = await setup(Array.from({ length: 13 }, () => [true, true])); await submit(c, c.A, 350); await confirm(c, 0);
    let done = 0;
    for (const k of [1, 3, 6, 7, 8, 9]) { const c = await setup(Array.from({ length: 13 }, () => [true, true])); await submit(c, c.A, 350); await confirm(c, 0);
      try { const r = await (await c.ae.process(0, k, { gasLimit: 16_777_216 })).wait(); const h: any = await fhevm.computeTransactionHCU(r.hash); console.log(k, 'families HCU', (h.globalHCU / 1e6).toFixed(2), 'gas', (Number(r.gasUsed) / 1e6).toFixed(2) + 'M'); } catch (e: any) { console.log(k, 'FAILED', String(e.message).slice(0, 90)); } }
  });
});
