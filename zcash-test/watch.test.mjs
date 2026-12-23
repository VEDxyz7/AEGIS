import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readGifts } from './watch.mjs';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts(account_kind, has_spend_key);
    INSERT INTO accounts VALUES(1,0);
    CREATE TABLE blocks(height); INSERT INTO blocks VALUES(110);
    CREATE TABLE tx(account_uuid, txid, mined_height);
    CREATE VIEW v_transactions AS SELECT * FROM tx;
    CREATE TABLE outputs(txid, output_pool INTEGER, output_index INTEGER, value INTEGER, memo,
      to_account_uuid, from_account_uuid, is_change, recipient_key_scope);
    CREATE VIEW v_tx_outputs AS SELECT * FROM outputs;`);
  const tx = Buffer.from(Array.from({length:32}, (_,i)=>i));
  db.prepare('INSERT INTO tx VALUES(?,?,?)').run('watcher', tx, 101);
  const add = (index, value, change = 0, from = null, scope = 0, pool = 3, memo = Buffer.from('AEGIS-test')) =>
    db.prepare('INSERT INTO outputs VALUES(?,?,?,?,?,?,?,?,?)').run(tx, pool, index, value, memo, 'watcher', from, change, scope);
  return { db, add };
}

test('stable snapshot deduplicates outputs and excludes change, self-sends and transparent receipts', () => {
  const {db, add} = fixture();
  try {
    add(0, 1_000_000); add(0, 1_000_000); add(1, 2_000_000);
    add(2, 9_000_000, 1); add(3, 9_000_000, 0, 'watcher');
    add(4, 9_000_000, 0, null, 1); add(5, 9_000_000, 0, null, 0, 0);
    const first = readGifts(db, 110), second = readGifts(db, 110);
    assert.deepEqual(first, second); assert.equal(first.length, 2);
    assert.equal(first.reduce((sum,g)=>sum+BigInt(g.amountZatoshis),0n), 3_000_000n);
    assert.equal(first[0].confirmations, 10); assert.equal(first[0].memo, 'AEGIS-test');
    assert.equal(first[0].txid, Buffer.from(Array.from({length:32}, (_,i)=>31-i)).toString('hex'));
    assert.throws(()=>db.prepare('INSERT INTO blocks VALUES(111)').run(), /readonly/);
  } finally {db.close();}
});
test('rejects spending wallets, incomplete scans, unfetched memos and conflicting duplicate outputs', () => {
  for (const mutation of ['spending','scan','memo','duplicate']) {
    const {db,add} = fixture();
    try {
      add(0, 1_000_000);
      if (mutation === 'spending') db.exec('UPDATE accounts SET has_spend_key=1');
      if (mutation === 'scan') db.exec('DELETE FROM blocks');
      if (mutation === 'memo') db.exec('UPDATE outputs SET memo=NULL');
      if (mutation === 'duplicate') add(0,2_000_000);
      assert.throws(()=>readGifts(db,110));
    } finally {db.close();}
  }
});
test('unmined and reorganised receipts do not remain credited', () => {
  const {db,add}=fixture();
  try {
    add(0,1_000_000); assert.equal(readGifts(db,110).length,1);
    db.exec('PRAGMA query_only=OFF; UPDATE tx SET mined_height=NULL');
    assert.equal(readGifts(db,110).length,0);
  } finally {db.close();}
});
