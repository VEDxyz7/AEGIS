import assert from 'node:assert/strict';
import { UNIT, balance, decrypt64, ethers, fhevm, fund, gas, helpers, round, seeded, setup } from './helpers/aegis.js';
import { hiddenPayment, readPayment } from '../scripts/shopcode.ts';

const cannotRead = /User 0x\w+ is not authorized to decrypt/;
const notPublic = /not (allowed|authorized) for public decryption|not publicly decryptable|public decrypt/i;
const refused = (action, reason: RegExp) => assert.rejects(action, reason);
const wait = async sent => (await sent).wait();
const uah = (amount: number) => BigInt(Math.round(amount * 100)) * 10_000n;
/** What a shop gets. The family pays 16 millionths less than the amount, and gets the shop number back as change. */
const price = (amount: number) => uah(amount) - 16n;

async function open(count = 8, families = 3) {
  const all = await ethers.getSigners();
  const shops = all.slice(20, 20 + count), wallets = all.slice(40, 40 + families);
  const token = await ethers.deployContract('MockCUSD', [], gas), tk = await token.getAddress();
  const contract = await ethers.deployContract('Shops', [tk, shops.map(s => s.address)], gas), at = await contract.getAddress();
  for (const family of wallets) await wait(token.mint(family.address, 12_300n * UNIT, gas));
  return { contract, at, token, tk, shops, wallets, stranger: all[70] };
}
/** The page sends exactly this: one encrypted number, one proof and one transaction. */
async function send(c, family, value: bigint, data = '0x') {
  const { externalEuint64, inputProof } = await helpers.encryptUint64({ value, contractAddress: c.tk, userAddress: family.address });
  return wait(c.token.connect(family)['confidentialTransferAndCall(address,bytes32,bytes,bytes)'](c.at, externalEuint64, inputProof, data, gas));
}
const pay = (c, family, amount: number, shop: number) => send(c, family, hiddenPayment(uah(amount), shop));
const holds = (c, who) => balance({ token: c.token, tk: c.tk }, who);
const part = async (c, payment, n, who = c.shops[n - 1]) => decrypt64(await c.contract.partOf(payment, n), c.at, who);
const total = async (c, n) => decrypt64(await c.contract.totalOf(n), c.at, c.shops[n - 1]);
const seen = (c, payment) => Promise.all(c.shops.map((_, i) => part(c, payment, i + 1)));
const steps = receipt => receipt.logs.map(log => `${log.address} ${log.topics[0]}`).join();
const transfers = (c, receipt) => receipt.logs.filter(log => log.address === c.tk).map(log => c.token.interface.parseLog(log)).filter(e => e?.name === 'ConfidentialTransfer').map(e => e.args);

const acl = new ethers.Interface(['event Allowed(address indexed caller, address indexed account, bytes32 handle)', 'event AllowedForDecryption(address indexed caller, bytes32[] handlesList)']);

describe('Private spending', function () {
  this.timeout(240_000);

  it('carries the amount and the shop in one number', () => {
    for (const amount of [0.01, 0.16, 250, 12_299.99]) for (let shop = 1; shop <= 10; shop++) {
      assert.deepEqual(readPayment(hiddenPayment(uah(amount), shop)), { amount: uah(amount), shop });
    }
    assert.equal(hiddenPayment(uah(250), 3), 249_999_987n);
    assert.deepEqual(readPayment(0n), { amount: 0n, shop: 0 });
    for (const [amount, shop] of [[0n, 1], [-10_000n, 1], [1n, 1], [10_001n, 1], [10_000n, 0], [10_000n, 11], [10_000n, 1.5], [1n << 64n, 1]] as const) {
      assert.throws(() => hiddenPayment(amount, shop));
    }
  });

  it('pays one shop, and only that shop and the family can see it', async () => {
    const c = await open(), [family, other] = c.wallets;
    const receipt = await pay(c, family, 250, 3);
    assert.equal(await c.contract.payments(), 1n);
    assert.deepEqual(await seen(c, 1), c.shops.map((_, i) => i === 2 ? price(250) : 0n));
    assert.deepEqual(readPayment(await part(c, 1, 3)), { amount: uah(250), shop: 0 });
    assert.equal(await total(c, 3), price(250));
    assert.equal(await holds(c, family), uah(12_300) - price(250));
    // The family opens the token's own record of the payment, with the amount and the shop.
    const [payment, change, sentBack] = transfers(c, receipt);
    assert.deepEqual([payment, change, sentBack].map(({ from, to }) => [from, to]), [[family.address, c.at], [c.at, family.address], [c.at, family.address]]);
    assert.deepEqual(readPayment(await decrypt64(payment.amount, c.tk, family)), { amount: 250n * UNIT, shop: 3 });
    assert.deepEqual([await decrypt64(change.amount, c.tk, family), await decrypt64(sentBack.amount, c.tk, family)], [3n, 0n]);
    // The contract keeps the same record, so the family finds its receipts without searching old blocks.
    const kept = await c.contract.paymentOf(1);
    const { timestamp } = await ethers.provider.getBlock(receipt.blockNumber);
    assert.deepEqual([kept.from, kept.previous, kept.time, await c.contract.lastPaymentOf(family.address)], [family.address, 0n, BigInt(timestamp), 1n]);
    assert.deepEqual(readPayment(await decrypt64(kept.paid, c.at, family)), { amount: 250n * UNIT, shop: 3 });
    for (const who of [...c.shops, other, c.stranger]) await refused(decrypt64(kept.paid, c.at, who), cannotRead);
    // Nobody else can open that record, any shop's number for this payment, or any shop's total.
    for (const { amount } of [payment, change, sentBack]) for (const who of [...c.shops, other, c.stranger]) await refused(decrypt64(amount, c.tk, who), cannotRead);
    for (let n = 1; n <= 8; n++) {
      for (const who of [...c.shops.filter((_, i) => i !== n - 1), family, other, c.stranger]) {
        await refused(part(c, 1, n, who), cannotRead);
        await refused(decrypt64(await c.contract.totalOf(n), c.at, who), cannotRead);
      }
      for (const handle of [kept.paid, await c.contract.partOf(1, n), await c.contract.totalOf(n)]) {
        await refused(helpers.decryptPublicUint64({ euint64: handle }), notPublic);
      }
    }
    for (const { amount } of [payment, change, sentBack]) await refused(helpers.decryptPublicUint64({ euint64: amount }), notPublic);
  });

  it('gives access to the family and the shops, to nobody else, and opens nothing to the public', async () => {
    const c = await open(), [family] = c.wallets;
    const receipt = await pay(c, family, 250, 3);
    const grants = receipt.logs.map(log => acl.parseLog(log)).filter(Boolean);
    assert.deepEqual([...new Set(grants.map(e => e.name))], ['Allowed']);
    const given = new Map();
    for (const { args: { account, handle } } of grants) given.set(account, [...given.get(account) ?? [], handle]);
    // Both contracts work with every number. Each shop gets its part of this payment and its new total.
    given.delete(c.at); given.delete(c.tk);
    for (const [i, shop] of c.shops.entries()) {
      assert.deepEqual(given.get(shop.address), [await c.contract.partOf(1, i + 1), await c.contract.totalOf(i + 1)]);
      given.delete(shop.address);
    }
    // The family gets its receipt, and for each of the three transfers the amount and its new balance.
    assert.deepEqual([...given.keys()], [family.address]);
    const own = new Set(given.get(family.address));
    assert.equal(own.size, 7);
    for (const handle of [(await c.contract.paymentOf(1)).paid, await c.token.confidentialBalanceOf(family.address), ...transfers(c, receipt).map(({ amount }) => amount)]) assert.ok(own.has(handle));
  });

  it('takes the same public steps for every shop, for too little money and for a wrong number', async () => {
    const c = await open(), [family] = c.wallets;
    await pay(c, family, 1, 1); // the first payment ever also creates this contract's balance
    const receipts = [];
    for (let shop = 1; shop <= 8; shop++) receipts.push(await pay(c, family, 10 + shop, shop));
    receipts.push(await pay(c, family, 50_000, 2)); // more than it has
    receipts.push(await send(c, family, uah(5) + 9n)); // a shop that does not exist
    const costs = await Promise.all(receipts.map(r => fhevm.computeTransactionHCU(r.hash)));
    for (const [i, receipt] of receipts.entries()) {
      assert.equal(steps(receipt), steps(receipts[0]));
      assert.deepEqual([costs[i].globalHCU, costs[i].maxHCUDepth], [costs[0].globalHCU, costs[0].maxHCUDepth]);
      const paid = receipt.logs.filter(log => log.address === c.at).map(log => c.contract.interface.parseLog(log)).filter(e => e?.name === 'Paid');
      assert.deepEqual(paid.map(e => [...e.args]), [[BigInt(i + 2), family.address]]);
    }
  });

  it('leaves the same small rest for every shop, so the next receiver of the money learns nothing', async () => {
    const c = await open(), [family] = c.wallets, agent = c.stranger;
    let spent = 0n;
    for (let shop = 1; shop <= 8; shop++) {
      await pay(c, family, 250, shop);
      spent += price(250);
      assert.equal(await holds(c, family), uah(12_300) - spent);
    }
    // "Get my cash" hands over everything that is left. The rest is 16 millionths for each payment, and the number of payments is public.
    const receipt = await wait(c.token.connect(family)['confidentialTransfer(address,bytes32)'](agent.address, await c.token.confidentialBalanceOf(family.address), gas));
    assert.equal(await decrypt64(transfers(c, receipt)[0].amount, c.tk, agent), uah(12_300 - 8 * 250) + 8n * 16n);
  });

  it('pays nobody when the family has too little money, and sends the money back for a wrong number', async () => {
    const c = await open(), [family] = c.wallets;
    await pay(c, family, 100, 5);
    const left = await holds(c, family);
    await pay(c, family, 12_250, 5);
    assert.deepEqual(await seen(c, 2), c.shops.map(() => 0n));
    // No number, a number just above the last shop, and the highest one that fits.
    for (const [i, wrong] of [0n, 9n, 15n].entries()) {
      await send(c, family, uah(40) + wrong);
      assert.deepEqual(await seen(c, 3 + i), c.shops.map(() => 0n));
      assert.equal(await decrypt64((await c.contract.paymentOf(3 + i)).paid, c.at, family), 0n); // the receipt says so too
    }
    assert.equal(await holds(c, family), left);
    assert.equal(await total(c, 5), price(100));
    // A family can spend everything it has left, at the last shop too.
    await pay(c, family, 12_200, 8);
    assert.equal(await total(c, 8), price(12_200));
    assert.equal(await holds(c, family), 32n);
  });

  it('pays every shop at once, exactly what it earned, and starts again from zero', async () => {
    const c = await open(), [a, b] = c.wallets;
    await pay(c, a, 250, 3); await pay(c, b, 19.99, 3); await pay(c, a, 5, 8);
    const receipt = await wait(c.contract.connect(c.stranger).payOut(gas)); // anyone can
    const expected = c.shops.map((_, i) => i === 2 ? price(250) + price(19.99) : i === 7 ? price(5) : 0n);
    assert.deepEqual(await Promise.all(c.shops.map(s => holds(c, s))), expected);
    for (let n = 1; n <= 8; n++) assert.equal(await total(c, n), 0n);
    // Every shop is in the record, with or without customers.
    assert.deepEqual(transfers(c, receipt).map(({ to }) => to), c.shops.map(s => s.address));
    await wait(c.contract.payOut(gas));
    assert.deepEqual(await Promise.all(c.shops.map(s => holds(c, s))), expected);
    await pay(c, b, 7, 3);
    assert.equal(await total(c, 3), price(7));
  });

  it('gives each family a chain of its own receipts', async () => {
    const c = await open(), [a, b] = c.wallets;
    for (const [family, amount, shop] of [[a, 10, 1], [b, 20, 2], [a, 30, 3], [a, 99_999, 4], [b, 40, 5]] as const) await pay(c, family, amount, shop);
    const receipts = async family => {
      const found = [];
      for (let n = await c.contract.lastPaymentOf(family.address); n > 0n;) {
        const { from, previous, paid: handle } = await c.contract.paymentOf(n);
        assert.equal(from, family.address);
        const { amount: paid, shop } = readPayment(await decrypt64(handle, c.at, family));
        found.push([Number(n), paid / UNIT, shop]);
        n = previous;
      }
      return found;
    };
    assert.deepEqual(await receipts(a), [[4, 0n, 0], [3, 30n, 3], [1, 10n, 1]]); // payment 4 was too much, so nobody was paid
    assert.deepEqual(await receipts(b), [[5, 40n, 5], [2, 20n, 2]]);
    assert.equal(await c.contract.lastPaymentOf(c.stranger.address), 0n);
  });

  it('listens only to the token, and to no public note', async () => {
    const c = await open(), [family] = c.wallets;
    const fake = await ethers.deployContract('MockCUSD', [], gas), fk = await fake.getAddress();
    await wait(fake.mint(family.address, 500n * UNIT, gas));
    const e = await helpers.encryptUint64({ value: 100n * UNIT + 1n, contractAddress: fk, userAddress: family.address });
    await refused(fake.connect(family)['confidentialTransferAndCall(address,bytes32,bytes,bytes)'](c.at, e.externalEuint64, e.inputProof, '0x', gas), /NotAllowed|reverted/);
    await refused(c.contract.connect(family).onConfidentialTransferReceived(family.address, family.address, ethers.ZeroHash, '0x', gas), /NotAllowed/);
    await refused(send(c, family, uah(10) + 1n, '0x03'), /BadInput|reverted/);
    assert.equal(await c.contract.payments(), 0n);
    assert.equal(await holds(c, family), 12_300n * UNIT);
  });

  it('needs five to ten different shops and a real token', async () => {
    const c = await open(), list = (await ethers.getSigners()).slice(20, 32).map(s => s.address);
    const create = (token, shops) => ethers.deployContract('Shops', [token, shops], gas);
    for (const shops of [list.slice(0, 4), list.slice(0, 11), [], [...list.slice(0, 5), list[0]], [...list.slice(0, 5), ethers.ZeroAddress], [...list.slice(0, 5), c.tk]]) {
      await refused(create(c.tk, shops), /BadInput/);
    }
    await refused(create(list[11], list.slice(0, 5)), /BadInput/); // a wallet is not a token
    for (const n of [5, 10]) {
      const made = await create(c.tk, list.slice(0, n));
      assert.deepEqual([...await made.shopList()], list.slice(0, n));
      assert.deepEqual([await made.shopNumber(list[n - 1]), await made.shopNumber(list[n])], [BigInt(n), 0n]);
    }
  });

  it('matches plain arithmetic over a long random run, and never holds more or less than it owes', async () => {
    const c = await open(6, 4), random = seeded(20261223), pick = n => Math.floor(random() * n);
    const wallets = c.wallets.map(() => 12_300n * UNIT), owed = c.shops.map(() => 0n), earned = c.shops.map(() => 0n);
    let number = 0;
    for (let step = 0; step < 60; step++) {
      if (pick(8) === 0) {
        await wait(c.contract.payOut(gas));
        owed.forEach((value, i) => { earned[i] += value; owed[i] = 0n; });
        continue;
      }
      const family = pick(4), shop = pick(9), value = BigInt(1 + pick(400_000)) * 10_000n + BigInt(shop); // up to 4,000, to shops 0 to 8
      await send(c, c.wallets[family], value);
      const works = value <= wallets[family] && shop >= 1 && shop <= 6, cost = value - BigInt(shop);
      if (works) { wallets[family] -= cost; owed[shop - 1] += cost; }
      assert.deepEqual(await seen(c, ++number), c.shops.map((_, i) => works && i === shop - 1 ? cost : 0n));
    }
    assert.deepEqual(await Promise.all(c.wallets.map(w => holds(c, w))), wallets);
    assert.deepEqual(await Promise.all(owed.map((_, i) => total(c, i + 1))), owed);
    assert.deepEqual(await Promise.all(c.shops.map(s => holds(c, s))), earned);
    await wait(c.contract.payOut(gas));
    assert.deepEqual(await Promise.all(c.shops.map(s => holds(c, s))), earned.map((value, i) => value + owed[i]));
    assert.ok(number > 40 && wallets.some(value => value < 4_000n * UNIT), 'the run must reach empty wallets');
  });

  it('spends money that a family received from AEGIS', async () => {
    const c = await setup([[true, true], [true, true], [true, false], [true, true]]);
    await fund(c, 0, 10_800n * UNIT); await round(c, 0);
    const shops = (await ethers.getSigners()).slice(20, 25);
    const contract = await ethers.deployContract('Shops', [c.tk, shops.map(s => s.address)], gas), at = await contract.getAddress();
    await pay({ token: c.token, tk: c.tk, at }, c.families[0], 1_250.5, 4);
    assert.equal(await decrypt64(await contract.partOf(1, 4), at, shops[3]), price(1_250.5));
    assert.equal(await balance(c, c.families[0]), 10_800n * UNIT - price(1_250.5));
    // Spending changes nothing in the programme's own record.
    assert.equal(await decrypt64(await c.aegis.receivedOf(0), c.at, c.families[0]), 10_800n * UNIT);
  });

  it('measures the cost with five and ten shops', async () => {
    for (const n of [5, 10]) {
      const c = await open(n, 1);
      await pay(c, c.wallets[0], 1, 1);
      for (const [label, receipt] of [['one payment', await pay(c, c.wallets[0], 2, 2)], ['one pay-out', await wait(c.contract.payOut(gas))]] as const) {
        const { globalHCU, maxHCUDepth } = await fhevm.computeTransactionHCU(receipt.hash);
        console.log(`      ${n} shops, ${label}: ${globalHCU} HCU, depth ${maxHCUDepth}, ${receipt.gasUsed} gas`);
        assert.ok(globalHCU < 20_000_000 && maxHCUDepth < 5_000_000 && receipt.gasUsed < 16_777_216n);
      }
    }
  });
});
