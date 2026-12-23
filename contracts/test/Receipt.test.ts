import assert from 'node:assert/strict';
import { cleanCode, memoFor, newCode, receiptIn, receiptWallet } from '../scripts/receipt.ts';

describe('Donor receipts', function () {
  this.timeout(30_000);

  it('makes a new code each time, in four groups of four', () => {
    const codes = Array.from({ length: 500 }, newCode);
    assert.equal(new Set(codes).size, 500);
    for (const code of codes) assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    assert.equal(new Set(codes.join('').replace(/-/g, '')).size, 32);
  });

  it('gives the same key however the code is typed, and matches the website', async () => {
    // The website must reach the same address from the same code. Never use this example for a real gift.
    const { address } = await receiptWallet('K7QF-2M9D-XW4R-8TB1');
    assert.equal(address, '0x814249263C2C0463682fB436Ba1Ba29e2c2B0dB0');
    assert.equal((await receiptWallet(' k7qf 2m9d xw4r 8tbl ')).address, address);
    assert.notEqual((await receiptWallet('K7QF-2M9D-XW4R-8TB2')).address, address);
    assert.equal(cleanCode('oooo-1111-llll-iiii'), '0000111111111111');
    for (const wrong of ['', 'K7QF-2M9D-XW4R-8TB', 'K7QF-2M9D-XW4R-8TB12', 'K7QF-2M9D-XW4R-8TBU', 'K7QF_2M9D_XW4R_8TB1'])
      assert.throws(() => cleanCode(wrong), /isn't right/);
  });

  it('reads only its own memos', async () => {
    const { address } = await receiptWallet(newCode());
    const memo = memoFor(address);
    assert.ok(Buffer.byteLength(memo) <= 512);
    assert.equal(receiptIn(memo), address);
    assert.equal(receiptIn(`${memo}\0\0\0`), address);
    assert.equal(receiptIn(memo.toLowerCase().replace('aegis-gift-1', 'AEGIS-GIFT-1')), address);
    const flipped = memo.replace(/[a-fA-F]/g, (letter, at) => at < 16 ? letter : letter === letter.toLowerCase() ? letter.toUpperCase() : letter.toLowerCase());
    for (const other of [undefined, null, 7, '', 'Thank you', 'AEGIS-NOIR-919130c3', ` ${memo}`, `${memo} hi`, `${memo}0`, memo.replace('1 ', '2 '),
      'AEGIS-GIFT-1 0x0000000000000000000000000000000000000000', ...(flipped === memo ? [] : [flipped])]) assert.equal(receiptIn(other), undefined, String(other));
  });
});
