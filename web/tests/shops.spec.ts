import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Contract, Interface, JsonRpcProvider, Wallet, ZeroHash, parseUnits, toQuantity, type TypedDataField } from 'ethers';
import { preparePayment } from '../app/family/cash';
import { caughtUp } from '../app/family/payments';
import { hiddenPayment } from '../app/shopcode';
import { shopsAbi } from '../app/shops';
import { saveShops } from '../scripts/sync-shops.mjs';
import files from '../app/family/encryption-files.json' with { type: 'json' };
import { isNotReady } from '../app/family';
import { PIN, fixtures, notReady, onChain, openCard, traces, wallet, wanted, watch } from './watch';

test.use({ actionTimeout: 15_000 });
const FAMILY = 17; // It holds UAH 12,300.
const section = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Pay a shop' }) });
const button = (page: Page, name: string) => section(page).getByRole('button', { name, exact: true });
/** Shop payments go straight to the chain's own server. Cash collections still go to the fee sponsor. */
const toChain = () => ({ host: new URL(fixtures().rpc).host, method: 'eth_sendRawTransaction' });
const cash = (page: Page) => page.getByRole('button', { name: 'Get my cash' });
const canSpend = (page: Page, amount: string) => expect(section(page).getByText(`You can spend UAH ${amount}. The small network fee comes from the fee money on this card.`)).toBeVisible({ timeout: 60_000 });
async function fill(page: Page, shop: string, amount: string) {
  if (shop) await page.getByRole('combobox', { name: 'Shop' }).selectOption({ label: `${shop} (demo)` });
  await page.getByLabel('Amount in UAH').fill(amount);
  await button(page, 'Pay').click();
}
async function pay(page: Page, shop: string, amount: string) { await fill(page, shop, amount); await button(page, 'Yes, pay').click(); }
const paid = (page: Page, number: number) => expect(section(page).getByText(`Paid. Tell the shop this number: ${number}.`)).toBeVisible({ timeout: 60_000 });
const receipt = (page: Page, text: string) => expect(section(page).getByText(`Your receipt: ${text}.`)).toBeVisible({ timeout: 60_000 });
const rows = (page: Page) => section(page).locator('tbody tr');
const shops = (chain: JsonRpcProvider) => new Contract(fixtures().shops.contract, ['function payments() view returns(uint64)', 'function lastPaymentOf(address) view returns(uint64)'], chain);

async function demoTill(page: Page, shop: string) {
  await page.goto('/shop');
  await page.getByRole('button', { name: `View as ${shop} (demo)` }).click();
}
async function lookUp(page: Page, number: string) {
  await page.getByLabel('Payment number').fill(number);
  await page.getByRole('button', { name: 'Check this payment' }).click();
}

/** Pays without the page, for tests that need many payments. Shops are numbered from 1. */
async function payDirectly(chain: JsonRpcProvider, payments: [amount: string, shop: number][]) {
  const { withLocalCleartext } = await import('../app/local-cleartext');
  const { contract, token } = fixtures().shops, family = new Wallet(wallet(FAMILY).privateKey, chain);
  const pays = new Contract(token, ['function confidentialTransferAndCall(address,bytes32,bytes,bytes)'], family);
  let nonce = await chain.getTransactionCount(family.address);
  await withLocalCleartext(fixtures().rpc, family, family.address, async () => {}, async session => {
    for (const [amount, shop] of payments) {
      const { encryptedValues, inputProof } = await session.encrypt([{ type: 'euint64', value: hiddenPayment(parseUnits(amount, 6), shop) }], token);
      await (await pays.confidentialTransferAndCall(contract, encryptedValues[0], inputProof, '0x', { nonce: nonce++, gasLimit: 16_000_000 })).wait();
    }
  });
}
const shopFacts = new Interface(shopsAbi);
/** The payments whose hidden part a request asks for, and the shop that asks. */
const partsIn = (body: string | null) => [JSON.parse(body ?? '[]')].flat().filter(call => call?.method === 'eth_call')
  .map(call => shopFacts.parseTransaction({ data: call.params[0].data })).filter(call => call?.name === 'partOf').map(call => call!.args.map(Number) as [number, number]);

test('the website uses exactly the shop code of the contracts, and copies only public facts', async () => {
  expect(readFileSync('app/shopcode.ts', 'utf8')).toBe(readFileSync('../contracts/scripts/shopcode.ts', 'utf8'));
  const dir = mkdtempSync(join(tmpdir(), 'aegis-shops-')), target = join(dir, 'shops.json');
  try {
    const record = fixtures().shops;
    expect(saveShops({ ...record, contract: undefined }, target)).toBe(false);
    expect(existsSync(target)).toBe(false);
    expect(saveShops({ ...record, transactions: ['0x1'], shops: record.shops.map((shop: object) => ({ ...shop, key: 'private' })) }, target)).toBe(true);
    expect(JSON.parse(readFileSync(target, 'utf8'))).toEqual(record);
    for (const wrong of [{ token: '0x1234' }, { shops: record.shops.slice(0, 4) }, { shops: undefined }, { startBlock: '5' }]) expect(() => saveShops({ ...record, ...wrong }, target)).toThrow(/not valid/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a build refuses demo keys that are not two different shops, without printing them', async () => {
  const build = (keys: string) => {
    const program = `const { registerHooks } = await import('node:module');
      registerHooks({ resolve: (name, context, next) => next(name === './gifts/receipt' ? './gifts/receipt.ts' : name, context) });
      console.log((await import('./app/config.ts')).shopSettings().demoShops.map(shop => shop.number).join());`;
    try { return execFileSync(process.execPath, ['--input-type=module', '-e', program], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, NEXT_PUBLIC_CHAIN_ID: '31337', NEXT_PUBLIC_EVENTS_BASE: '/test-events', NEXT_PUBLIC_DEMO_SHOP_KEYS: keys } }).trim(); }
    catch (error) { return String((error as { stderr: string }).stderr); }
  };
  const [one, three, family] = [80, 82, FAMILY].map(index => wallet(index).privateKey);
  expect(build(`${one},${three}`)).toBe('1,3');
  expect(build('')).toBe('');
  for (const wrong of [`${one},${family}`, one, `${one},${one}`, `${one},0x1234`, `${one},${three},${wallet(83).privateKey}`]) {
    const refused = build(wrong);
    expect(refused).toContain('NEXT_PUBLIC_DEMO_SHOP_KEYS must hold the keys of two different shops');
    for (const key of [one, three, family]) expect(refused).not.toContain(key.slice(2));
  }
});

test('answers from a server that is a block behind are asked again', async () => {
  let head = 7, asked = 0;
  const provider = { send: async () => `0x${(head++).toString(16)}` };
  expect(await caughtUp(provider, 9, async () => ++asked, 1)).toBe(3);
  await expect(caughtUp({ send: async () => '0x1' }, 9, async () => 0, 1)).rejects.toThrow('behind');
});

test('a payment always gets a fifth more gas than its estimate', async () => {
  // The live estimate with eight shops was once 2,778,186, just below a fixed limit of 2,800,000. A payment that runs out of gas fails.
  const chain = { estimateGas: async () => 2_778_186n } as unknown as JsonRpcProvider, { contract: to, token: asset } = fixtures().shops;
  const { gasLimit, data } = await preparePayment({ chain, asset, to, family: wallet(FAMILY).address }, { handle: ZeroHash, proof: '0x01' });
  expect(gasLimit).toBe(3_333_823n);
  expect(data.startsWith('0xde642119')).toBe(true);
});

test('a family pays one shop, and only that shop sees it', async ({ page, context }) => {
  await onChain(async chain => {
    // The card holds only a little fee money.
    await chain.send('hardhat_setBalance', [wallet(FAMILY).address, toQuantity(parseUnits('0.02', 18))]);
    const { calls, direct, sent } = await watch(page);
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    await expect(section(page).getByText('No payments yet.')).toBeVisible();
    await fill(page, 'City Pharmacy', '250');
    await expect(section(page).getByText('Pay UAH 250 to City Pharmacy (demo)? Only you and this shop will know. Other people can see that this wallet paid one of eight shops.')).toBeVisible();
    expect(sent()).toEqual([]);
    await button(page, 'Yes, pay').dblclick();
    await paid(page, 1);
    await receipt(page, 'UAH 250 to City Pharmacy (demo)');
    await expect(rows(page)).toHaveText(['1City Pharmacy (demo)UAH 250']);
    // The wallet keeps a few millionths, which the page never shows.
    await expect(page.locator('.family-story dd').last()).toHaveText('UAH 12,050');
    expect(sent()).toEqual([toChain()]);
    expect(calls.filter(call => call.host === 'sponsor.test')).toEqual([]);
    expect(direct).toEqual([]);
    const block = await chain.getBlock('latest', true), [transaction] = block!.prefetchedTransactions;
    expect([transaction.from, transaction.to]).toEqual([wallet(FAMILY).address, fixtures().shops.token]);
    expect(transaction.gasPrice).toBeGreaterThan(0n);
    expect(await chain.getBalance(wallet(FAMILY).address)).toBeLessThan(parseUnits('0.02', 18));
    // The public last argument is empty: its length is the last word that is not padding.
    expect(transaction.data.startsWith('0xde642119')).toBe(true);
    expect(BigInt(`0x${transaction.data.slice(-64)}`)).toBe(0n);

    const till = await context.newPage();
    await demoTill(till, 'City Pharmacy');
    await expect(till.getByText('Normal connection', { exact: true })).toBeVisible();
    await lookUp(till, '1');
    await expect(till.getByText('Payment 1: UAH 250 for your shop.')).toBeVisible({ timeout: 30_000 });
    await till.getByRole('button', { name: 'Show my payments' }).click();
    await expect(till.locator('tbody tr')).toHaveText([/^1UAH 250.* UTC$/], { timeout: 30_000 });
    await expect(till.getByText('Waiting for the next pay-out: UAH 250')).toBeVisible();
    expect((await till.content()).toLowerCase()).not.toContain(wallet(FAMILY).address.slice(2).toLowerCase());
    await till.getByRole('button', { name: 'Leave this till' }).click();
    await expect(till.getByText('UAH 250', { exact: false })).toHaveCount(0);
    await till.getByRole('button', { name: 'View as Green Grocer (demo)' }).click();
    await lookUp(till, '1');
    await expect(till.getByText('This payment was not for your shop.')).toBeVisible({ timeout: 30_000 });
    await till.getByRole('button', { name: 'Show my payments' }).click();
    await expect(till.getByText('None of these payments was for your shop.')).toBeVisible({ timeout: 30_000 });
    await expect(till.getByText('Waiting for the next pay-out: UAH 0')).toBeVisible();
    for (const number of ['2', '99']) {
      await lookUp(till, number);
      await expect(till.getByText('There is no payment with this number yet.')).toBeVisible({ timeout: 30_000 });
    }
  });
});

test('a family pays twice, down to its last money, and a new visit shows both payments', async ({ page }) => {
  await onChain(async () => {
    const { sent } = await watch(page);
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    await pay(page, 'Corner Bakery', '99.99');
    // Until the wallet has been read again, the page never shows the old amount.
    const meanwhile = await page.waitForFunction(() => document.body.innerText.includes('Opening your receipt.') && document.querySelector('.family-story .total dd')!.textContent, undefined, { timeout: 60_000 });
    expect(await meanwhile.jsonValue()).toBe('Checking');
    await receipt(page, 'UAH 99.99 to Corner Bakery (demo)');
    await button(page, 'Make another payment').click();
    await canSpend(page, '12,200.01');
    await pay(page, 'Phone and Post', '12200.01');
    await paid(page, 2);
    await receipt(page, 'UAH 12,200.01 to Phone and Post (demo)');
    await button(page, 'Make another payment').click();
    await canSpend(page, '0');
    await fill(page, 'Corner Bakery', '0.01');
    await expect(section(page).getByText('That is more than you can spend.')).toBeVisible();
    expect(sent()).toHaveLength(2);
    await page.goto('about:blank');
    await openCard(page, FAMILY);
    await expect(rows(page)).toHaveText(['2Phone and Post (demo)UAH 12,200.01', '1Corner Bakery (demo)UAH 99.99'], { timeout: 60_000 });
  });
});

test('only the last five payments are listed, all opened in one request', async ({ page }) => {
  await onChain(async () => {
    await watch(page);
    await openCard(page, FAMILY);
    for (let i = 1; i <= 6; i++) {
      await canSpend(page, `12,${300 - (i - 1) * i / 2}`);
      await pay(page, 'Baby Supplies', String(i));
      await receipt(page, `UAH ${i} to Baby Supplies (demo)`);
      await button(page, 'Make another payment').click();
    }
    await expect(rows(page)).toHaveText([6, 5, 4, 3, 2].map(i => `${i}Baby Supplies (demo)UAH ${i}`));
  });
});

test('a wrong amount is refused before anything is encrypted or sent', async ({ page }) => {
  const { calls, sent } = await watch(page);
  await openCard(page, FAMILY);
  await canSpend(page, '12,300');
  const before = calls.length, amount = 'Type an amount such as 250 or 19.99.';
  await fill(page, '', '5');
  await expect(section(page).getByText('Choose a shop.')).toBeVisible();
  for (const [typed, answer] of [['12300.01', 'That is more than you can spend.'], ['999999999999999999999999', 'That is more than you can spend.'], ['0', 'Type an amount above zero.'], ['0.00', 'Type an amount above zero.'],
    ['1.234', amount], ['ten', amount], ['-5', amount], ['1e3', amount], ['1,250', amount], ['', amount]]) {
    await fill(page, 'City Pharmacy', typed);
    await expect(section(page).getByRole('alert')).toHaveText(answer);
    await expect(button(page, 'Yes, pay')).toHaveCount(0);
  }
  await page.waitForTimeout(500);
  expect(calls).toHaveLength(before);
  expect(sent()).toEqual([]);
});

test('a payment above the balance pays nobody, and the receipt says so', async ({ page, context }) => {
  await onChain(async () => {
    // Two pages show the same balance. The second one spends almost all of it first.
    await watch(page);
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    const other = await context.newPage();
    await watch(other);
    await openCard(other, FAMILY);
    await canSpend(other, '12,300');
    await pay(other, 'Green Grocer', '12000');
    await receipt(other, 'UAH 12,000 to Green Grocer (demo)');
    await pay(page, 'City Pharmacy', '1000');
    await expect(section(page).getByText('Nobody was paid, because the wallet did not hold enough money.')).toBeVisible({ timeout: 60_000 });
    await expect(section(page).getByText('Paid. Tell the shop', { exact: false })).toHaveCount(0);
    await expect(rows(page)).toHaveText(['2Nobody was paidUAH 0', '1Green Grocer (demo)UAH 12,000']);
    await button(page, 'Make another payment').click();
    await canSpend(page, '300');
  });
});

test('after a payment, the cash agent sees the same small rest, whichever shop it was', async ({ page }) => {
  const { withLocalCleartext } = await import('../app/local-cleartext');
  const { shops: { token }, agent, rpc } = fixtures(), transfer = new Interface(['event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)']);
  for (const shop of ['Green Grocer', 'Phone and Post']) await onChain(async chain => {
    await watch(page);
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    await pay(page, shop, '250');
    await receipt(page, `UAH 250 to ${shop} (demo)`);
    await cash(page).click();
    await expect(page.getByText('Give all the money in your wallet (UAH 12,050)', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Yes, give it to Corner Shop (demo)' }).click();
    const sent = await chain.getTransactionReceipt(await page.locator('.hash').innerText({ timeout: 30_000 }));
    const amount = sent!.logs.filter(log => log.address === token).map(log => transfer.parseLog(log)).find(event => event?.args.to === agent)!.args.amount;
    const reader = new Wallet(wallet(70).privateKey, chain);
    expect(reader.address).toBe(agent);
    const opened = await withLocalCleartext(rpc, reader, agent, async () => {}, session => session.reveal([{ encryptedValue: amount, contractAddress: token }]));
    // 16 millionths for one payment. The number of payments is public anyway.
    expect(opened[amount as `0x${string}`]).toBe(12_050_000_016n);
    await page.goto('about:blank');
  });
});

for (const fate of ['reply lost', 'reply silent', 'tunnel lost'] as const) {
  test(`a payment is sent only once: ${fate}`, async ({ page }) => {
    await onChain(async chain => {
      const { sent, tunnel, direct } = await watch(page, ({ method }) => {
        if (method !== 'eth_sendRawTransaction') return undefined;
        if (fate !== 'tunnel lost') return fate;
        setTimeout(() => void tunnel.socket!.close(), 500);
        return 'reply silent';
      });
      await openCard(page, FAMILY);
      await canSpend(page, '12,300');
      await pay(page, 'City Pharmacy', '250');
      if (fate === 'tunnel lost') {
        await expect(page.getByText('The private connection failed after your payment was sent. It may have gone through. Open the link on your card again. “Your payments” then shows whether the money arrived.')).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
        await page.waitForTimeout(3_000);
      } else await receipt(page, 'UAH 250 to City Pharmacy (demo)');
      expect(tunnel.attempts).toBe(1);
      expect(sent()).toEqual([toChain()]);
      expect(await shops(chain).payments()).toBe(1n);
      expect(direct).toEqual([]);
      if (fate !== 'tunnel lost') return;
      // The next visit shows what happened.
      await page.goto('about:blank');
      await openCard(page, FAMILY);
      await expect(rows(page)).toHaveText(['1City Pharmacy (demo)UAH 250'], { timeout: 60_000 });
    });
  });
}

test('while the result is unknown, only "Check again" is offered, for payments and for cash', async ({ page }) => {
  await onChain(async chain => {
    let lost = false;
    const { sent } = await watch(page, ({ method }) => lost && method === 'eth_getTransactionReceipt' ? { error: { code: -32000, message: 'no answer' } } : undefined);
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    lost = true;
    await pay(page, 'City Pharmacy', '250');
    await expect(cash(page)).toBeDisabled();
    await expect(button(page, 'Check again')).toBeVisible({ timeout: 40_000 });
    await expect(section(page).getByRole('button')).toHaveText(['Check again']);
    await expect(cash(page)).toBeDisabled();
    // The first check is lost too, and still nothing new is signed.
    await button(page, 'Check again').click();
    await expect(button(page, 'Check again')).toBeDisabled();
    await expect(button(page, 'Check again')).toBeEnabled({ timeout: 40_000 });
    expect(sent()).toHaveLength(1);
    lost = false;
    await button(page, 'Check again').click();
    await paid(page, 1);
    await receipt(page, 'UAH 250 to City Pharmacy (demo)');
    expect(sent()).toHaveLength(1);

    lost = true;
    await button(page, 'Make another payment').click();
    await cash(page).click();
    await expect(page.getByText('Give all the money in your wallet (UAH 12,050)', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Yes, give it to Corner Shop (demo)' }).click();
    await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible({ timeout: 40_000 });
    await expect(button(page, 'Pay')).toBeDisabled();
    lost = false;
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.getByText('Show this code to Corner Shop (demo)')).toBeVisible({ timeout: 30_000 });
    await canSpend(page, '0');
    expect(sent()).toHaveLength(2);
    expect(await shops(chain).payments()).toBe(1n);
  });
});

test('a card without enough fee money pays nobody, and an empty one stops before the long wait', async ({ page }) => {
  await onChain(async chain => {
    const { calls, sent } = await watch(page);
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    const price = BigInt(await chain.send('eth_gasPrice', [])), message = section(page).getByText('There is not enough fee money on this card. Nothing was sent. Ask the agency that gave you the card.');
    // First nothing at all, then enough for the first check but not for the whole payment.
    for (const [gas, prepared] of [[0n, 0], [2_500_000n, 1]] as const) {
      await chain.send('hardhat_setBalance', [wallet(FAMILY).address, toQuantity(gas * price)]);
      await pay(page, 'City Pharmacy', '250');
      await expect(message).toBeVisible({ timeout: 60_000 });
      expect(calls.filter(call => call.method === 'eth_estimateGas')).toHaveLength(prepared);
      await page.waitForTimeout(300); // The page keeps a balance for a quarter of a second.
    }
    expect(sent()).toEqual([]);
    expect(await shops(chain).payments()).toBe(0n);
    await expect(button(page, 'Pay')).toBeEnabled();
    await expect(cash(page)).toBeEnabled();
  });
});

test('a network that refuses a payment is quoted, and the family can try again', async ({ page }) => {
  await onChain(async chain => {
    let refuse = true;
    const { sent } = await watch(page, ({ method }) => refuse && method === 'eth_sendRawTransaction' ? { error: { code: -32000, message: 'transaction underpriced' } } : undefined);
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    await pay(page, 'City Pharmacy', '250');
    await expect(section(page).getByText('The network’s answer: transaction underpriced')).toBeVisible({ timeout: 30_000 });
    await expect(section(page).getByText('The network did not accept this payment. Nothing was sent.')).toBeVisible();
    expect(sent()).toHaveLength(1);
    expect(await shops(chain).payments()).toBe(0n);
    refuse = false;
    await pay(page, 'City Pharmacy', '250');
    await expect(section(page).getByText('Paid. Tell the shop this number: 1.')).toBeVisible({ timeout: 60_000 });
    await expect(section(page).getByText('The network’s answer')).toHaveCount(0);
    expect(sent()).toHaveLength(2);
    expect(await shops(chain).payments()).toBe(1n);
  });
});

test('the shop, the amount, the number and the key are written nowhere', async ({ page }) => {
  await onChain(async () => {
    const logs: string[] = [], addresses: string[] = [], notes: string[] = [];
    page.on('console', message => logs.push(message.text()));
    page.on('pageerror', error => logs.push(String(error)));
    page.on('request', request => addresses.push(`${request.url()} ${request.postData() ?? ''}`));
    await page.exposeFunction('seenNote', (note: unknown) => notes.push(JSON.stringify(note)));
    await page.addInitScript(() => window.addEventListener('aegis-note', event => (window as any).seenNote((event as CustomEvent).detail)));
    let refuse = true;
    const { direct } = await watch(page, ({ method }) => refuse && method === 'eth_estimateGas' ? { error: { code: -32000, message: 'no answer' } } : undefined);
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    await page.getByRole('combobox', { name: 'Shop' }).selectOption({ label: 'City Pharmacy (demo)' });
    await page.getByLabel('Amount in UAH').fill('4321.09');
    // Typed but not sent: it is in the field and nowhere in the page's HTML.
    expect(await page.content()).not.toContain('4321');
    expect(await page.content()).not.toMatch(/<option[^>]*value="\d+"[^>]*selected/);
    await button(page, 'Pay').click();
    await button(page, 'Yes, pay').click();
    const error = section(page).getByRole('alert');
    await expect(error).toHaveText('The request did not finish. Nothing was sent. Try again.', { timeout: 30_000 });
    refuse = false;
    await pay(page, 'City Pharmacy', '4321.09');
    await receipt(page, 'UAH 4,321.09 to City Pharmacy (demo)');
    // Everything outside the visible text: address bar, cookies, storage, history entry and databases.
    const [kept] = (await traces(page)).split('\n');
    const source = await (await page.request.get('/family')).text();
    const everything = [kept, source, ...logs, ...addresses, ...notes].join('\n').toLowerCase();
    // 4,321,089,987 is the hidden number, amount and shop together.
    for (const secret of ['4321.09', '4,321.09', '4321090000', '4321089987', 'pharmacy', wallet(FAMILY).privateKey.slice(2), wallet(FAMILY).address.slice(2), PIN]) {
      expect(everything.includes(secret.toLowerCase()), `${secret} was found`).toBe(false);
    }
    expect(page.url()).toMatch(/\/family$/);
    expect(direct).toEqual([]);
  });
});

test('every visit loads both encryption files, before the PIN and without a payment', async ({ page }) => {
  const loaded: string[] = [];
  page.on('response', response => { const { pathname } = new URL(response.url()); if (pathname.startsWith('/encryption/')) loaded.push(`${response.status()} ${pathname}`); });
  await watch(page);
  const both = [files.publicKey, files.crs].map(({ sha256 }) => `200 /encryption/${sha256}.bin`).sort();
  await openCard(page, 75).catch(() => {}); // A wallet that no programme enrolled.
  await expect(page.getByText('This family is not enrolled in these programmes.')).toBeVisible({ timeout: 60_000 });
  expect(loaded.sort()).toEqual(both);
  loaded.length = 0;
  await page.goto('/family?demo');
  await canSpend(page, '12,300');
  expect(loaded.sort()).toEqual(both);
});

test('the demo family prepares a payment and sends nothing', async ({ page }) => {
  const { calls, sent, direct } = await watch(page);
  await page.goto('/family?demo');
  await canSpend(page, '12,300');
  await pay(page, 'City Pharmacy', '250');
  await expect(section(page).getByText('This is a public demo family, so nothing was paid.', { exact: false })).toBeVisible({ timeout: 60_000 });
  expect(calls.filter(call => call.method === 'eth_estimateGas')).toHaveLength(1);
  expect(calls.filter(call => call.host === 'sponsor.test')).toEqual([]);
  expect(sent()).toEqual([]);
  expect(direct).toEqual([]);
});

test('without a shops file nobody can pay, and the rest of the page works', async ({ page }) => {
  const { tunnel } = await watch(page);
  const real = JSON.parse(readFileSync('public/test-events/shops.json', 'utf8'));
  for (const answer of [{ status: 404 }, { json: { ...real, chainId: 97 } }, { json: { ...real, token: real.contract } }]) {
    await page.route('**/test-events/shops.json', route => route.fulfill(answer));
    await page.goto('about:blank');
    await openCard(page, FAMILY);
    await expect(section(page).getByText('Paying a shop is not set up yet.')).toBeVisible({ timeout: 60_000 });
    await expect(cash(page)).toBeEnabled();
  }
  expect(tunnel.attempts).toBe(3);
  await page.route('**/test-events/shops.json', route => route.fulfill({ status: 404 }));
  await page.goto('/shop');
  await expect(page.getByText('No shops are set up yet.')).toBeVisible();
});

test('a till asks about 20 payments at a time, so no server learns which one was for the shop', async ({ page }) => {
  await onChain(async chain => {
    // Shop 3 gets payments 2 and 22. Shop 5 gets the others.
    await payDirectly(chain, Array.from({ length: 22 }, (_, i) => [String(i + 1), i === 1 || i === 21 ? 3 : 5]));
    const asked: [number, number][] = [], methods = new Set<string>();
    page.on('request', request => { if (request.url().startsWith(fixtures().rpc)) { asked.push(...partsIn(request.postData())); for (const { method } of [JSON.parse(request.postData() ?? '[]')].flat()) methods.add(method); } });
    const group = (first: number) => Array.from({ length: 20 }, (_, i) => first + 19 - i);
    const questions = () => asked.splice(0);
    await demoTill(page, 'City Pharmacy');
    for (const [number, answer, first] of [['22', 'Payment 22: UAH 22 for your shop.', 3], ['21', 'This payment was not for your shop.', 3], ['2', 'Payment 2: UAH 2 for your shop.', 1]] as const) {
      await lookUp(page, number);
      await expect(page.getByText(answer)).toBeVisible({ timeout: 30_000 });
      expect(questions()).toEqual(group(first).map(payment => [payment, 3]));
    }
    await page.getByRole('button', { name: 'Show my payments' }).click();
    await expect(page.locator('tbody tr')).toHaveText([/^22UAH 22\d{1,2} \w{3} 20\d\d, \d\d:\d\d UTC$/], { timeout: 30_000 });
    expect(questions()).toEqual(group(3).map(payment => [payment, 3]));
    // Another shop asks for exactly the same payments.
    await page.getByRole('button', { name: 'Leave this till' }).click();
    await page.getByRole('button', { name: 'View as Green Grocer (demo)' }).click();
    await page.getByRole('button', { name: 'Show my payments' }).click();
    await expect(page.getByText('None of these payments was for your shop.')).toBeVisible({ timeout: 30_000 });
    expect(questions()).toEqual(group(3).map(payment => [payment, 1]));
    expect(methods.has('eth_getLogs')).toBe(false);
  });
});

test('a till waits for a server that does not know the newest payment yet', async ({ page }) => {
  await onChain(async chain => {
    await payDirectly(chain, [['250', 3]]);
    let behind = 2;
    await page.route(`${fixtures().rpc}/**`, async route => {
      const calls = JSON.parse(route.request().postData() ?? 'null'), late = partsIn(route.request().postData()).length > 0 && behind-- > 0;
      if (!late) return route.fallback();
      const answers = await (await route.fetch()).json();
      const asks = (id: number) => partsIn(JSON.stringify(calls.find((call: { id: number }) => call.id === id))).length > 0;
      await route.fulfill({ json: answers.map((answer: { id: number }) => asks(answer.id) ? { ...answer, result: ZeroHash } : answer) });
    });
    await demoTill(page, 'City Pharmacy');
    await lookUp(page, '1');
    await expect(page.getByText('Payment 1: UAH 250 for your shop.')).toBeVisible({ timeout: 30_000 });
    expect(behind).toBeLessThan(1);
  });
});

test('a shopkeeper opens the till with the shop’s own wallet', async ({ page }) => {
  const rpc = new JsonRpcProvider(fixtures().rpc, 31337, { staticNetwork: true });
  // Plays a wallet extension. The shops' keys come from the public development phrase.
  await page.exposeFunction('shopWalletSign', (index: number, text: string) => {
    const { domain, types: { EIP712Domain: _, ...types }, message } = JSON.parse(text) as { domain: object; types: Record<string, TypedDataField[]>; message: Record<string, unknown> };
    return wallet(index).signTypedData(domain, types, message);
  });
  await page.exposeFunction('chainRequest', (method: string, params: unknown[]) => rpc.send(method, params));
  await page.addInitScript(addresses => {
    const w = window as any, heard: Record<string, ((...args: unknown[]) => void)[]> = {};
    let index = 17, chain = '0x7a69';
    w.useWallet = (next: number) => { index = next; heard.accountsChanged?.forEach(tell => tell([addresses[index]])); };
    w.useChain = (next: string) => { chain = next; heard.chainChanged?.forEach(tell => tell(next)); };
    w.ethereum = { on: (name: string, tell: () => void) => (heard[name] ??= []).push(tell), removeListener() {},
      request: async ({ method, params = [] }: { method: string; params?: string[] }) => method === 'eth_accounts' || method === 'eth_requestAccounts' ? [addresses[index]]
        : method === 'eth_chainId' ? chain : method === 'eth_signTypedData_v4' ? w.shopWalletSign(index, params[1]) : w.chainRequest(method, params) };
  }, Object.fromEntries([17, 80, 82].map(index => [index, wallet(index).address])));
  const connect = page.getByRole('button', { name: 'Connect the shop’s wallet' });
  try {
    await onChain(async () => {
      const family = await page.context().newPage();
      await watch(family);
      await openCard(family, FAMILY);
      await canSpend(family, '12,300');
      await pay(family, 'City Pharmacy', '19.99');
      await receipt(family, 'UAH 19.99 to City Pharmacy (demo)');

      await page.goto('/#activity');
      await page.getByRole('link', { name: 'Open a shop’s till' }).click();
      await connect.click();
      await expect(page.getByText('This wallet is not one of the shops. Connect the shop’s own wallet.')).toBeVisible({ timeout: 30_000 });
      await page.evaluate(() => { (window as any).useWallet(82); (window as any).useChain('0x61'); });
      await connect.click();
      await expect(page.getByText('Switch your wallet to the shops’ network and try again.')).toBeVisible();
      await page.evaluate(() => (window as any).useChain('0x7a69'));
      await connect.click();
      await expect(page.getByRole('heading', { name: 'City Pharmacy (demo)' })).toBeVisible();
      for (const wrong of ['', '0', 'abc', '-1']) {
        await lookUp(page, wrong);
        await expect(page.getByText('Type the payment number that the customer tells you.')).toBeVisible();
      }
      await lookUp(page, '1');
      await expect(page.getByText('Payment 1: UAH 19.99 for your shop.')).toBeVisible({ timeout: 30_000 });
      // Another shop's wallet starts with an empty till.
      await page.evaluate(() => (window as any).useWallet(80));
      await expect(page.getByText('19.99', { exact: false })).toHaveCount(0);
      await connect.click();
      await expect(page.getByRole('heading', { name: 'Green Grocer (demo)' })).toBeVisible();
      await lookUp(page, '1');
      await expect(page.getByText('This payment was not for your shop.')).toBeVisible({ timeout: 30_000 });
    });
  } finally { rpc.destroy(); }
});

const working = 'Zama is still working on the newest amounts. Your money is safe. Try again in a few minutes.';
const story = (page: Page) => page.locator('.family-story dd');
const again = (page: Page) => page.getByRole('button', { name: 'Try again' });
/** The references of the family's balance and of its receipt for each payment. */
async function newestOf(chain: JsonRpcProvider, payments: number[]) {
  const { contract, token } = fixtures().shops, pays = new Contract(contract, shopsAbi, chain);
  return [await new Contract(token, ['function confidentialBalanceOf(address) view returns(bytes32)'], chain).confidentialBalanceOf(wallet(FAMILY).address),
    ...await Promise.all(payments.map(async number => (await pays.paymentOf(number)).paid))] as string[];
}

test('a record opens while Zama still works on the newest amounts, and no money can move before they open', async ({ page }) => {
  await onChain(async chain => {
    await payDirectly(chain, [['250', 3]]);
    const newest = await newestOf(chain, [1]), asked: string[] = [];
    let late = true;
    const { sent, direct } = await watch(page, (_, question) => {
      const values = wanted(question);
      asked.push(...values);
      return late && values.some(value => newest.includes(value)) ? notReady : undefined;
    });
    await openCard(page, FAMILY);
    await expect(page.getByText(working)).toBeVisible({ timeout: 60_000 });
    await expect(story(page)).toHaveText(['UAH 12,300', 'UAH 10,800', 'UAH 1,500', 'UAH 0', 'Not ready yet']);
    await expect(page.getByText('You had already received UAH 10,800, so this payment was UAH 1,500.', { exact: false })).toBeVisible();
    // The first request held the wallet too. The second one left out the wallet and the payment.
    expect(asked.filter(value => value === newest[0])).toHaveLength(1);
    expect(asked.filter(value => value === newest[1]).length).toBeLessThan(2);
    const closed = async () => {
      await expect(again(page)).toHaveCount(1);
      await expect(cash(page)).toBeDisabled();
      await expect(button(page, 'Pay')).toBeDisabled();
      await expect(section(page).getByText('You can pay as soon as the money in your wallet is shown.')).toBeVisible();
      for (const hidden of ['No payments yet.', 'UAH 12,050', 'UAH 250']) await expect(page.getByText(hidden, { exact: false })).toHaveCount(0);
    };
    await closed();
    // Zama still needs time. The page asks only for the newest amounts and stays closed.
    asked.length = 0;
    await again(page).click();
    await expect.poll(() => asked.length, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(page.getByText(working)).toBeVisible({ timeout: 30_000 });
    expect(asked.filter(value => !newest.includes(value))).toEqual([]);
    await closed();
    late = false;
    await again(page).click();
    await canSpend(page, '12,050');
    await expect(story(page).last()).toHaveText('UAH 12,050');
    await expect(rows(page)).toHaveText(['1City Pharmacy (demo)UAH 250']);
    await expect(page.getByText(working)).toHaveCount(0);
    await expect(again(page)).toHaveCount(0);
    await expect(cash(page)).toBeEnabled();
    await expect(button(page, 'Pay')).toBeEnabled();
    expect(sent()).toEqual([]);
    expect(direct).toEqual([]);
  });
});

test('a payment is complete although its receipt is not ready, and the same button opens it later', async ({ page }) => {
  await onChain(async chain => {
    const opened = new Set<string>();
    let late = false;
    // From the payment on, only values that were opened before can be opened.
    const { sent } = await watch(page, (_, question) => {
      const values = wanted(question);
      if (!late) values.forEach(value => opened.add(value));
      return values.every(value => opened.has(value)) ? undefined : notReady;
    });
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    late = true;
    await pay(page, 'City Pharmacy', '250');
    const message = section(page).getByText('The payment is complete. Your receipt is not ready yet, because Zama is still working on it. Try again in a few minutes.');
    await expect(message).toBeVisible({ timeout: 60_000 });
    await paid(page, 1);
    // One message with one button, and neither the old amount nor an empty list.
    await expect(again(page)).toHaveCount(1);
    await expect(page.getByText(working)).toHaveCount(0);
    await expect(story(page).last()).toHaveText('Not ready yet');
    await expect(section(page).getByText('No payments yet.')).toHaveCount(0);
    await expect(cash(page)).toBeDisabled();
    await expect(section(page).getByRole('button')).toHaveText(['Try again']);
    await again(page).click();
    await expect(message).toHaveCount(0);
    await expect(message).toBeVisible({ timeout: 30_000 });
    late = false;
    await again(page).click();
    await receipt(page, 'UAH 250 to City Pharmacy (demo)');
    await expect(rows(page)).toHaveText(['1City Pharmacy (demo)UAH 250']);
    await expect(cash(page)).toBeEnabled();
    expect(sent()).toHaveLength(1);
    expect(await shops(chain).payments()).toBe(1n);
  });
});

test('after a cash collection, a wallet that is not ready can be opened again', async ({ page }) => {
  await onChain(async () => {
    const opened = new Set<string>();
    let late = false;
    const { sent } = await watch(page, (_, question) => {
      const values = wanted(question);
      if (!late) values.forEach(value => opened.add(value));
      return values.every(value => opened.has(value)) ? undefined : notReady;
    });
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    late = true;
    // The question about a shop stays open meanwhile, and must not be answered with the old amount.
    await fill(page, 'City Pharmacy', '250');
    await cash(page).click();
    await page.getByRole('button', { name: 'Yes, give it to Corner Shop (demo)' }).click();
    await expect(page.getByText('Show this code to Corner Shop (demo)')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(working)).toBeVisible({ timeout: 30_000 });
    await expect(button(page, 'Yes, pay')).toBeDisabled();
    late = false;
    await again(page).click();
    await expect(story(page).last()).toHaveText('UAH 0', { timeout: 30_000 });
    await expect(page.getByText('Show this code to Corner Shop (demo)')).toBeVisible();
    expect(sent()).toHaveLength(1);
  });
});

test('an open question about cash disappears while the money in the wallet is not known', async ({ page }) => {
  await onChain(async () => {
    const opened = new Set<string>();
    let late = false;
    const { sent } = await watch(page, (_, question) => {
      const values = wanted(question);
      if (!late) values.forEach(value => opened.add(value));
      return values.every(value => opened.has(value)) ? undefined : notReady;
    });
    const give = page.getByRole('button', { name: 'Yes, give it to Corner Shop (demo)' });
    await openCard(page, FAMILY);
    await canSpend(page, '12,300');
    await cash(page).click();
    await expect(give).toBeEnabled();
    late = true;
    await pay(page, 'City Pharmacy', '250');
    await expect(section(page).getByText('Your receipt is not ready yet', { exact: false })).toBeVisible({ timeout: 60_000 });
    await expect(give).toHaveCount(0);
    await expect(cash(page)).toBeDisabled();
    late = false;
    await again(page).click();
    // The question comes back with the new amount, never with the old one.
    await expect(give).toBeEnabled({ timeout: 30_000 });
    await expect(page.getByText('Give all the money in your wallet (UAH 12,050) to', { exact: false })).toBeVisible();
    expect(sent()).toHaveLength(1);
  });
});

test('a record that Zama refuses for another reason stays closed', async ({ page }) => {
  await onChain(async chain => {
    const [balance] = await newestOf(chain, []);
    const denied = { error: { ...notReady.error, data: new Interface(['function Error(string)']).encodeFunctionData('Error', ['not authorized']) } };
    await watch(page, (_, question) => wanted(question).includes(balance) ? denied : undefined);
    await openCard(page, FAMILY);
    await expect(page.getByText('Your record could not be opened. Try again.')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(working)).toHaveCount(0);
    await expect(story(page)).toHaveCount(0);
  });
});

test('a till says when Zama still works on the newest amounts, and opens them later', async ({ page }) => {
  await onChain(async chain => {
    await payDirectly(chain, [['250', 3], ['40', 5]]);
    const pays = new Contract(fixtures().shops.contract, shopsAbi, chain), newest = [await pays.partOf(2, 3), await pays.totalOf(3)];
    let late = true;
    await page.route(`${fixtures().rpc}/**`, async route => {
      const body = JSON.parse(route.request().postData() ?? 'null'), refused = [body].flat().filter(question => question && late && wanted(question).some(value => newest.includes(value)));
      if (!refused.length) return route.fallback();
      await route.fulfill({ json: { jsonrpc: '2.0', id: body.id, ...notReady } });
    });
    await demoTill(page, 'City Pharmacy');
    const message = page.getByText('Zama is still working on the newest amounts. The payments are safe. Try again in a few minutes.');
    await lookUp(page, '1');
    await expect(message).toBeVisible({ timeout: 30_000 });
    // A value that is not ready is never shown as zero or as another shop's payment.
    for (const wrong of ['This payment was not for your shop.', 'UAH 0', 'UAH 250']) await expect(page.getByText(wrong, { exact: false })).toHaveCount(0);
    await page.getByRole('button', { name: 'Show my payments' }).click();
    await expect(message).toHaveCount(0);
    await expect(message).toBeVisible({ timeout: 30_000 });
    late = false;
    await page.getByRole('button', { name: 'Show my payments' }).click();
    await expect(page.getByText('Waiting for the next pay-out: UAH 250')).toBeVisible({ timeout: 30_000 });
    await expect(message).toHaveCount(0);
    await lookUp(page, '1');
    await expect(page.getByText('Payment 1: UAH 250 for your shop.')).toBeVisible({ timeout: 30_000 });
  });
});

test('only an unfinished value counts as not ready', async () => {
  const wrapped = (message: string, name = 'Error') => new Error('Failed to decrypt encrypted values', { cause: Object.assign(new Error(message), { name }) });
  for (const label of ['not_ready_for_decryption', 'readiness_check_timed_out', 'response_timed_out']) expect(isNotReady(wrapped(`Relayer API error [${label}]: wait`))).toBe(true);
  expect(isNotReady(wrapped('Request timed out after 90000ms', 'RelayerTimeoutError'))).toBe(true);
  for (const other of ['User is not authorized', 'Relayer API error [protocol_paused]: paused', 'Failed to fetch', 'network']) expect(isNotReady(wrapped(other))).toBe(false);
  expect(isNotReady(undefined)).toBe(false);
});
