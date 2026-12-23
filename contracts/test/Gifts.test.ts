import assert from 'node:assert/strict';
import { UNIT, advance, balance, decrypt64, ethers, fhevm, fund, gas, helpers, process, round, setup, submitFunding } from './helpers/aegis.js';

const ACL = '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D'; // Zama's access list on the local network
const offer = 10_800n * UNIT;
const TAZ = 100_000_000n; // zatoshi
const RATE = 1_000n; // 1 TAZ = 100,000 test tokens
// Every refusal names its reason, so a typo in a test cannot pass as a refusal.
const refused = (action, reason: RegExp) => assert.rejects(action, reason);
const notAllowed = /NotAllowed/, wrongStage = /WrongStage/, badInput = /BadInput/;
const cannotRead = /User 0x\w+ is not authorized to decrypt/;
const notPublic = /not (allowed|authorized) for public decryption|not publicly decryptable|public decrypt/i;
const wait = async sent => (await sent).wait();

async function start(options = {}) {
  const c = await setup([[true, true], [true, true], [true, false], [true, true]], options);
  const gifts = await ethers.deployContract('Gifts', [c.at, 0], gas);
  const at = await gifts.getAddress();
  const donors = (await ethers.getSigners()).slice(60, 72);
  const acl = new ethers.Contract(ACL, ['function allow(bytes32,address)'], c.outsider);
  const share = (who, handle) => wait(acl.connect(who).allow(handle, at, gas));
  return { ...c, gifts, giftsAt: at, donors, share, agency: c.agencies[0] };
}

async function encrypt(c, amounts, who = c.auditor) {
  const { encryptedValues, inputProof } = await fhevm.client.encryptValues({ contractAddress: c.giftsAt, userAddress: who.address,
    values: amounts.map(value => ({ type: 'euint64', value })) });
  return [encryptedValues, inputProof];
}

async function give(c, amounts, from = 0) {
  const [values, proof] = await encrypt(c, amounts);
  const receipts = amounts.map((_, i) => c.donors[from + i].address);
  return wait(c.gifts.connect(c.auditor).record(receipts, values, proof, gas));
}

const five = [1n, 2n, 3n, 4n, 5n].map(n => n * TAZ / 1_000n); // 0.015 TAZ, worth 1,500 test tokens

async function answer(c) {
  const { clearValue, checkSignaturesArgs } = await helpers.decryptPublicBoolWithSignatures({ ebool: await c.gifts.answerHandle() });
  await refused(c.gifts.confirmAnswer(!clearValue, checkSignaturesArgs.decryptionProof, gas), /Invalid|reverted/);
  await wait(c.gifts.connect(c.outsider).confirmAnswer(clearValue, checkSignaturesArgs.decryptionProof, gas));
  assert.equal(await c.gifts.answer(), clearValue ? 2n : 3n);
  return clearValue;
}

/** Runs the aid round with the two notes a keeper adds, then shares both numbers. */
async function aidRound(c, rate = offer) {
  await fund(c, 0, rate);
  await wait(c.gifts.note(gas));
  await round(c, 0);
  await wait(c.gifts.note(gas));
  const [deposited, left] = await c.gifts.roundHandles();
  await c.share(c.agency, deposited);
  await c.share(c.auditor, left);
}

describe('Private gifts', function () {
  this.timeout(120_000);

  it('counts gifts once each, and only the receipt holder can read an amount', async () => {
    const c = await start();
    const receipt = await give(c, five);
    assert.ok(receipt.gasUsed < 2_500_000n);
    assert.equal(await c.gifts.count(), 5n);
    for (const [i, amount] of five.entries()) {
      const handle = await c.gifts.giftOf(c.donors[i].address);
      assert.equal(await decrypt64(handle, c.giftsAt, c.donors[i]), amount);
      for (const other of [c.donors[(i + 1) % 5], c.agency, c.auditor, c.outsider, c.registrar]) await refused(decrypt64(handle, c.giftsAt, other), cannotRead);
    }
    for (const who of [c.agency, c.auditor, c.outsider]) await refused(decrypt64(await c.gifts.totalHandle(), c.giftsAt, who), cannotRead);

    const [one, proof] = await encrypt(c, [TAZ]);
    const auditor = c.gifts.connect(c.auditor), fresh = c.donors[8].address;
    await refused(auditor.record([c.donors[0].address], one, proof, gas), badInput); // the same gift twice
    await refused(auditor.record([ethers.ZeroAddress], one, proof, gas), badInput);
    await refused(auditor.record([fresh, c.donors[9].address], one, proof, gas), badInput);
    await refused(auditor.record([], [], proof, gas), badInput);
    const [two, twoProof] = await encrypt(c, [TAZ, TAZ]);
    await refused(auditor.record([fresh, fresh], two, twoProof, gas), badInput); // twice in one batch
    for (const who of [c.agency, c.outsider, c.registrar]) {
      const [values, theirs] = await encrypt(c, [TAZ], who);
      await refused(c.gifts.connect(who).record([fresh], values, theirs, gas), notAllowed);
    }
    const [theirs, theirProof] = await encrypt(c, [TAZ], c.outsider);
    await refused(auditor.record([fresh], theirs, theirProof, gas), /InvalidSigner|InputVerifier|reverted/); // another caller's encrypted number
    assert.equal(await c.gifts.count(), 5n);
  });

  it('closes only with five gifts, and the total opens only if the agency asks', async () => {
    const c = await start();
    await give(c, five.slice(0, 4));
    const auditor = c.gifts.connect(c.auditor), agency = c.gifts.connect(c.agency);
    await refused(auditor.close(RATE, gas), wrongStage); // four gifts
    await refused(agency.openTotal(gas), wrongStage);
    await give(c, five.slice(4), 4);
    for (const who of [c.agency, c.outsider]) await refused(c.gifts.connect(who).close(RATE, gas), notAllowed);
    await refused(auditor.close(0, gas), badInput);
    await refused(auditor.close(await c.gifts.MAX_RATE() + 1n, gas), badInput);
    await wait(auditor.close(RATE, gas));
    await refused(auditor.close(RATE, gas), wrongStage);
    await refused(give(c, [TAZ], 6), wrongStage); // too late for this round

    const total = await c.gifts.totalHandle();
    await refused(helpers.decryptPublicUint64WithSignatures({ euint64: total }), notPublic);
    for (const who of [c.auditor, c.outsider]) await refused(c.gifts.connect(who).openTotal(gas), notAllowed);
    await wait(agency.openTotal(gas));
    const { clearValue, checkSignaturesArgs: { decryptionProof } } = await helpers.decryptPublicUint64WithSignatures({ euint64: total });
    assert.equal(clearValue, five.reduce((a, b) => a + b));
    await refused(c.gifts.confirmTotal(clearValue + 1n, decryptionProof, gas), /Invalid|reverted/);
    await wait(c.gifts.confirmTotal(clearValue, decryptionProof, gas));
    await refused(c.gifts.confirmTotal(clearValue, decryptionProof, gas), wrongStage);
    assert.equal(await c.gifts.openedTotal(), clearValue);
    // Opening the total opens no single gift.
    await refused(helpers.decryptPublicUint64WithSignatures({ euint64: await c.gifts.giftOf(c.donors[0].address) }), notPublic);
  });

  it('confirms an opened zero total only once', async () => {
    const c = await start();
    await give(c, [0n, 0n, 0n, 0n, 0n]);
    await wait(c.gifts.connect(c.auditor).close(RATE, gas));
    await wait(c.gifts.connect(c.agency).openTotal(gas));
    const { clearValue, checkSignaturesArgs: { decryptionProof } } = await helpers.decryptPublicUint64WithSignatures({ euint64: await c.gifts.totalHandle() });
    assert.equal(clearValue, 0n);
    await wait(c.gifts.confirmTotal(clearValue, decryptionProof, gas));
    await refused(c.gifts.confirmTotal(clearValue, decryptionProof, gas), wrongStage);
  });

  it('answers yes when families were paid at least the value of the gifts', async () => {
    const c = await start();
    await give(c, five);
    await wait(c.gifts.connect(c.auditor).close(RATE, gas));
    await refused(c.gifts.note(gas), wrongStage); // nothing funded yet
    await refused(c.gifts.prove(gas), notAllowed); // nothing noted or shared
    await aidRound(c);
    await wait(c.gifts.connect(c.outsider).prove(gas));
    await refused(c.gifts.prove(gas), wrongStage);
    assert.equal(await answer(c), true);
    await refused(c.gifts.prove(gas), wrongStage);
    // Nothing else became readable, and the programme still finishes as before.
    const [deposited, left] = await c.gifts.roundHandles();
    for (const handle of [deposited, left]) {
      await refused(decrypt64(handle, c.giftsAt, c.outsider), cannotRead);
      await refused(helpers.decryptPublicUint64WithSignatures({ euint64: handle }), notPublic);
    }
    await fund(c, 1, offer); await round(c, 1); await advance(3700);
    for (const a of [0, 1]) await wait(c.aegis.settle(a, gas));
    await refused(c.gifts.note(gas), wrongStage);
    await advance(100); await wait(c.aegis.sweep(gas));
  });

  it('compares what was spent, not what was deposited', async () => {
    // Agency B goes first and fills three families. Agency A then deposits 4 x 10,800 but can pay out only 4 x 0 or 1,500.
    const c = await start();
    await fund(c, 1, 12_300n * UNIT);
    await round(c, 1);
    const spent = 10_800n; // one family that B does not cover; the other three are already full
    for (const [worth, expected] of [[spent, true], [spent + 1n, false]]) {
      const g = { ...c, gifts: await ethers.deployContract('Gifts', [c.at, 0], gas) };
      g.giftsAt = await g.gifts.getAddress();
      const acl = new ethers.Contract(ACL, ['function allow(bytes32,address)'], c.outsider);
      g.share = (who, handle) => wait(acl.connect(who).allow(handle, g.giftsAt, gas));
      const zatoshi = worth * UNIT / RATE, each = zatoshi / 5n; // worth exactly this many tokens at the closing rate
      await give(g, [each, each, each, each, zatoshi - each * 4n]);
      await wait(g.gifts.connect(c.auditor).close(RATE, gas));
      (c.pending ??= []).push([g, expected]);
    }
    await fund(c, 0, offer);
    for (const [g] of c.pending) await wait(g.gifts.note(gas));
    await round(c, 0);
    for (const [g, expected] of c.pending) {
      await wait(g.gifts.note(gas));
      const [deposited, left] = await g.gifts.roundHandles();
      const [first, second] = expected ? [c.agency, c.auditor] : [c.auditor, c.agency];
      const handle = new Map([[c.agency, deposited], [c.auditor, left]]);
      await g.share(first, handle.get(first));
      await refused(g.gifts.prove(gas), notAllowed); // one of the two has not agreed yet
      await g.share(second, handle.get(second));
      await wait(g.gifts.prove(gas));
      assert.equal(await answer(g), expected, `spent ${spent}, gifts worth ${expected ? 'the same' : 'one more'}`);
    }
  });

  it('needs consent from the agency and the auditor, and nobody else can give it', async () => {
    const c = await start();
    await give(c, five);
    await fund(c, 0, offer);
    await wait(c.gifts.note(gas));
    const [deposited] = await c.gifts.roundHandles();
    for (const who of [c.outsider, c.agencies[1], c.families[0], c.registrar]) await refused(c.share(who, deposited), /SenderNotAllowed|0xd0d25976|reverted/);
    await round(c, 0);
    await wait(c.gifts.note(gas));
    const [, left] = await c.gifts.roundHandles();
    for (const who of [c.outsider, c.agency, c.families[0]]) await refused(c.share(who, left), /SenderNotAllowed|0xd0d25976|reverted/);
    await c.share(c.auditor, left);
    await refused(c.gifts.prove(gas), wrongStage);
    await c.share(c.agency, deposited);
    await refused(c.gifts.prove(gas), wrongStage); // gifts are still being counted
    await wait(c.gifts.connect(c.auditor).close(RATE, gas));
    await wait(c.gifts.prove(gas));
    assert.equal(await answer(c), true);
  });

  it('can only answer no from a stale deposit, and cannot be proved without one', async () => {
    const c = await start({ money: 1_000n * UNIT }); // the first deposit cannot be covered
    await give(c, five);
    await wait(c.gifts.connect(c.auditor).close(RATE, gas));
    await submitFunding(c, 0, offer);
    await wait(c.gifts.note(gas)); // notes a deposit that moved no money
    const [stale] = await c.gifts.roundHandles();
    const proof = await helpers.decryptPublicBoolWithSignatures({ ebool: (await c.aegis.roundOf(0)).funded });
    assert.equal(proof.clearValue, false);
    await wait(c.aegis.confirmFunding(0, false, proof.checkSignaturesArgs.decryptionProof, gas));
    await refused(c.gifts.note(gas), wrongStage);
    await wait(c.token.mint(c.agency.address, 1_000_000n * UNIT, gas));
    await fund(c, 0, offer);
    await process(c, 0, 1); // paid before anyone noted the real deposit
    await refused(c.gifts.note(gas), wrongStage);
    await round(c, 0);
    await wait(c.gifts.note(gas));
    const [deposited, left] = await c.gifts.roundHandles();
    assert.equal(deposited, stale);
    await c.share(c.agency, deposited); await c.share(c.auditor, left);
    await wait(c.gifts.prove(gas));
    assert.equal(await answer(c), false);

    const d = await start();
    await give(d, five);
    await wait(d.gifts.connect(d.auditor).close(RATE, gas));
    await fund(d, 0, offer); await round(d, 0); await wait(d.gifts.note(gas));
    await d.share(d.auditor, (await d.gifts.roundHandles())[1]);
    await refused(d.gifts.prove(gas), notAllowed); // no deposit was noted
  });

  it('cannot wrap around, even with the largest gifts and rate', async () => {
    const c = await start();
    const max = 2n ** 64n - 1n;
    await give(c, [max, max, max, max, max]);
    const cap = await c.gifts.MAX_GIFT(), top = await c.gifts.MAX_RATE();
    assert.equal(await decrypt64(await c.gifts.giftOf(c.donors[0].address), c.giftsAt, c.donors[0]), cap);
    await wait(c.gifts.connect(c.auditor).close(top, gas));
    await aidRound(c);
    await wait(c.gifts.prove(gas));
    assert.equal(await answer(c), false);
    // The largest possible value of the gifts plus the largest deposit two agencies can make still fits.
    assert.ok(cap * await c.gifts.MAX_GIFTS() * top + max / 2n <= max);
  });
});
