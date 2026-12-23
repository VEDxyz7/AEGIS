import { NoirZcashWalletAdapter } from '@rhea-finance/zcash-wallet-adapter';
import { newCode, receiptWallet, memoFor } from '../../contracts/scripts/receipt.ts';
export { receiptWallet }; // The browser vector test exercises this same derivation.

const { agency } = await (await fetch('/config.json', { cache: 'no-store' })).json();
const adapter = new NoirZcashWalletAdapter({ network: 'testnet' });
const node = (id) => document.getElementById(id);
const amount = '0.005';
let connected = false,
  busy = false,
  stopped = false,
  generation = 0;
let plan,
  receipt,
  paymentState = 'unused';

function render() {
  node('connect').disabled = busy || stopped;
  node('read').disabled = busy || stopped || !connected || !receipt || !node('written').checked;
  node('pay').disabled =
    busy || stopped || !connected || !receipt || !node('written').checked || !plan || paymentState !== 'unused';
}
function clearPrivate() {
  generation++;
  plan = undefined;
  receipt = undefined;
  node('written').checked = false;
  for (const id of [
    'balance',
    'address',
    'receipt',
    'prepared',
    'connect-error',
    'read-error',
    'pay-error',
    'code',
    'receipt-address',
  ])
    node(id).textContent = '';
}
function invalidate() {
  clearPrivate();
  connected = false;
  render();
}
function validate(connection) {
  const accounts = [connection, ...connection.accounts.map((account) => account.addresses)];
  if (
    adapter.chainId !== 'zcash:testnet' ||
    accounts.some(
      (account) =>
        !account.shielded.startsWith('utest1') || (account.transparent && !account.transparent.startsWith('tm'))
    )
  ) {
    stopped = true;
    invalidate();
    throw Error('STOP. An address or network is outside the allowed test network.');
  }
}
function errorChain(error) {
  const chain = [],
    seen = new Set();
  for (let value = error; value !== undefined && value !== null && !seen.has(value); value = value.cause) {
    seen.add(value);
    chain.push(value);
  }
  return chain;
}
function exactError(error) {
  const original = errorChain(error).at(-1);
  const text = typeof original?.message === 'string' ? original.message : String(original);
  return original?.code === undefined ? text : `${original.code} ${text}`;
}
function refused(error) {
  return errorChain(error).some((value) => [4001, 5000, 'USER_REJECTED'].includes(value?.code));
}
function units(decimal) {
  if (typeof decimal !== 'string' || !/^\d+(\.\d{1,8})?$/.test(decimal))
    throw Error('Noir returned an invalid maximum amount.');
  const [whole, fraction = ''] = decimal.split('.');
  return BigInt(whole) * 100_000_000n + BigInt(fraction.padEnd(8, '0'));
}
async function prepareReceipt() {
  const current = generation;
  const code = newCode();
  node('status').textContent = 'Making your private receipt code…';
  const wallet = await receiptWallet(code);
  if (current !== generation) return;
  receipt = { code, address: wallet.address, memo: memoFor(wallet.address) };
  node('code').textContent = receipt.code;
  node('receipt-address').textContent = receipt.address;
  node('written').checked = false;
}
function newPlan() {
  if (!receipt || !node('written').checked) throw Error('Write down the receipt code and tick the box first.');
  return { to: agency, memo: receipt.memo, fundingSource: 'shielded' };
}
async function checkMaximum(candidate) {
  const result = await adapter.getMaxTransfer(candidate);
  if (units(result.maxAmount) < 500_000n) throw Error(`Noir can send at most ${result.maxAmount} TAZ right now.`);
  return result;
}
async function step(id, work) {
  if (busy || stopped) return;
  busy = true;
  render();
  node(`${id}-error`).textContent = '';
  const current = generation;
  try {
    await work();
  } catch (error) {
    if (current === generation) node(`${id}-error`).textContent = exactError(error);
  } finally {
    busy = false;
    render();
  }
}

node('recipient').textContent = agency;
if (location.origin !== 'http://localhost:4010' || !agency.startsWith('utest1')) {
  stopped = true;
  node('status').textContent = 'STOP. Use http://localhost:4010 with the test agency.';
}
adapter.on('accountChanged', () => {
  invalidate();
  node('status').textContent = 'Account changed. Connect again.';
});
adapter.on('disconnect', () => {
  invalidate();
  node('status').textContent = 'Wallet disconnected.';
});
adapter.on('chainChanged', ({ network }) => {
  invalidate();
  if (network !== 'testnet') stopped = true;
  node('status').textContent = stopped ? 'STOP. Wallet switched away from testnet.' : 'Network changed. Connect again.';
  render();
});
node('connect').onclick = () => {
  if (busy || stopped) return;
  invalidate();
  return step('connect', async () => {
    const current = generation;
    if (!(await adapter.detect())) throw Error('Noir Wallet is not installed on this localhost page.');
    const connection = await adapter.connect();
    validate(connection);
    if (current !== generation) return;
    connected = true;
    node('address').textContent = connection.shielded;
    if (paymentState === 'unused') await prepareReceipt();
    if (current !== generation) return;
    node('status').textContent = 'Connected. Write down your receipt code and tick the box, then read balance.';
  });
};
node('read').onclick = () =>
  step('read', async () => {
    if (!connected || !receipt || !node('written').checked) return;
    plan = undefined;
    node('balance').textContent = '';
    node('prepared').textContent = '';
    const current = generation;
    const connection = await adapter.getAccounts();
    if (!connection) throw Error('Wallet disconnected.');
    validate(connection);
    const balance = await adapter.getBalance();
    if (current !== generation) return;
    node('balance').textContent = `Shielded balance ${balance.shielded} TAZ`;
    if (paymentState !== 'unused') return;
    const candidate = newPlan();
    const maximum = await checkMaximum(candidate);
    if (current !== generation) return;
    plan = candidate;
    node(
      'prepared'
    ).textContent = `Noir can send up to ${maximum.maxAmount} TAZ. Fee ${maximum.fee} TAZ. Prepared memo ${plan.memo}. Nothing sent.`;
  });
node('pay').onclick = () =>
  step('pay', async () => {
    if (!connected || !receipt || !node('written').checked || !plan || paymentState !== 'unused') return;
    const candidate = plan,
      current = generation;
    plan = undefined;
    try {
      const connection = await adapter.getAccounts();
      if (!connection) throw Error('Wallet disconnected.');
      validate(connection);
      await checkMaximum(candidate);
      if (current !== generation) return;
      paymentState = 'uncertain';
      node('status').textContent = 'Approve one 0.005 TAZ shielded gift in Noir.';
      const txid = await adapter.signAndSendTransaction({ ...candidate, amount });
      paymentState = 'submitted';
      if (current !== generation) return;
      if (typeof txid !== 'string' || !/^[0-9a-f]{64}$/i.test(txid))
        throw Error('Unexpected receipt. Check Noir Activity before doing anything else.');
      node('receipt').textContent = `Transaction ${txid} · Memo ${candidate.memo}`;
      node('status').textContent =
        'Submitted. Do not send again. Give the transaction ID and memo to the test operator.';
      node('balance').textContent = '';
    } catch (error) {
      paymentState = refused(error) ? 'unused' : 'uncertain';
      if (paymentState === 'unused' && current === generation) await prepareReceipt();
      if (current === generation)
        node('status').textContent =
          paymentState === 'unused'
            ? 'You refused the payment. Write down the new code and tick the box before preparing again.'
            : 'Payment outcome uncertain. Pay is locked. Check Noir Activity before reloading or trying another page.';
      throw error;
    }
  });
node('written').onchange = () => {
  plan = undefined;
  node('prepared').textContent = '';
  render();
};
window.addEventListener('pagehide', invalidate);
render();
