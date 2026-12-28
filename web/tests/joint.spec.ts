import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Contract, JsonRpcProvider, type TypedDataField } from 'ethers';
import { bscTestnet } from '@zama-fhe/sdk/chains';
import { fixtures, onChain, wallet } from './watch';

test.use({ actionTimeout: 15_000 });
const saved = () => JSON.parse(readFileSync('public/test-events/joint-small.json', 'utf8'));
const [AMBER, BIRCH, CEDAR] = ['Amber Commons', 'Birch Relief', 'Cedar Table'];
const card = (index: number) => 100 + index; // The cards are wallets 100 and up of the public development phrase.
const reports = (page: Page) => page.getByRole('region', { name: 'Agency reports' });
const list = (page: Page) => page.getByRole('region', { name: 'One hidden list' });
const check = (page: Page) => reports(page).getByRole('button', { name: 'Check with Zama' });
const unchecked = 'Numbers above come from this site’s saved file. They have not been checked.';
const open = async (page: Page, view: string, programme = 'Joint programme, 14 families') => {
  await page.goto(`/#${view}`);
  await page.getByLabel('Programme', { exact: true }).selectOption({ label: programme });
};
/** Serves a changed copy of the saved file. */
const change = (page: Page, edit: (file: any) => void) => page.route('**/test-events/joint-small.json', route => { const file = saved(); edit(file); return route.fulfill({ json: file }); });

/** A wallet extension that signs with keys of the public development phrase, on this local chain only. */
async function extension(page: Page) {
  const rpc = new JsonRpcProvider(fixtures().rpc, 31337, { staticNetwork: true }), sent: string[] = [], permits: string[][] = [];
  await page.exposeFunction('extensionRequest', async (index: number, method: string, params: any[]) => {
    if (method === 'eth_signTypedData_v4') {
      const { domain, types: { EIP712Domain: _, ...types }, message } = JSON.parse(params[1]) as { domain: object; types: Record<string, TypedDataField[]>; message: any };
      permits.push(message.contractAddresses.map((address: string) => address.toLowerCase()));
      return wallet(index).signTypedData(domain, types, message);
    }
    if (method === 'eth_sendTransaction') sent.push(params[0].data.slice(0, 10));
    return rpc.send(method, params);
  });
  await page.addInitScript(addresses => {
    const w = window as any, heard: Record<string, ((...args: unknown[]) => void)[]> = {};
    let index = -1;
    w.useWallet = (next: number) => { index = next; heard.accountsChanged?.forEach(tell => tell([addresses[index]])); };
    w.ethereum = { on: (name: string, tell: () => void) => (heard[name] ??= []).push(tell), removeListener() {},
      request: async ({ method, params = [] }: { method: string; params?: unknown[] }) => method === 'eth_accounts' || method === 'eth_requestAccounts' ? index < 0 ? [] : [addresses[index]]
        : method === 'eth_chainId' ? '0x7a69' : w.extensionRequest(index, method, params) };
  }, Object.fromEntries([5, 6, 7, ...Array.from({ length: 20 }, (_, i) => card(i))].map(index => [index, wallet(index).address])));
  return { sent, permits, use: (index: number) => page.evaluate(next => (window as any).useWallet(next), index), end: () => rpc.destroy() };
}

test('each joint programme is listed only when its file exists, and only on the main page', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aegis-joint-')), events = join(dir, 'public/events');
  const listed = () => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `const { registerHooks } = await import('node:module');
    registerHooks({ resolve: (name, context, next) => next(name === './gifts/receipt' ? './gifts/receipt.ts' : name, context) });
    const { jointProgrammes, siteSettings } = await import(${JSON.stringify(resolve('app/config.ts'))});
    console.log(JSON.stringify([jointProgrammes(), siteSettings().programmes.map(one => one.label)]));`],
    { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { NODE_ENV: 'test', PATH: process.env.PATH, NEXT_PUBLIC_CHAIN_ID: '97' } }).trim());
  const put = (name: string, file: object) => writeFileSync(join(events, `${name}.json`), JSON.stringify(file));
  const main = ['Main programme', 'Small programme'];
  try {
    mkdirSync(events, { recursive: true });
    expect(listed()).toEqual([[], main]);
    const small = JSON.parse(readFileSync('public/events/joint-small.json', 'utf8'));
    put('joint-small', small);
    const first = { label: 'Joint programme, 14 families', address: small.address, block: small.startBlock, exported: '/events/joint-small.json', joint: true };
    expect(listed()).toEqual([[first], main]);
    put('joint', { ...small, chainId: 31337 }); // Another network's file is not this site's programme.
    expect(listed()).toEqual([[first], main]);
    put('joint', small);
    expect(listed()).toEqual([[first, { ...first, label: 'Joint programme, 200 families', exported: '/events/joint.json' }], main]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // The address that a hosted build asks. This file runs with no chain setting, like a hosted build.
  expect(readFileSync('app/joint.ts', 'utf8')).toContain(`!== '31337' ? '${bscTestnet.aclContractAddress}'`);
});

test('the activity page says cards, and shows the hidden list and the three kinds of report', async ({ page }) => {
  await open(page, 'activity');
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(21);
  await expect(page.getByRole('columnheader', { name: 'Card', exact: true })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: 'Card 01' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: 'Card 20' })).toBeVisible();
  await expect(page.getByText('Each enrolled card gets the same step in every round', { exact: false })).toBeVisible();
  await expect(page.locator('.summary').first()).toContainText('Cards20Card listLocked');
  expect(await page.locator('main').innerText()).not.toMatch(/famil(y|ies) \d|enrolled famil|family list/i);

  await expect(list(page).locator('dl > div')).toHaveText(['Desks3', 'Cards20', 'Comparisons132']);
  await expect(list(page).getByText('All comparisons were done on encrypted data.')).toBeVisible();
  await expect(list(page).getByText('Repeated cards: Not opened by the auditor', { exact: true })).toBeVisible();
  await expect(list(page).getByText('No desk or agency is told which cards repeat.', { exact: true })).toBeVisible();
  await expect(reports(page).getByRole('listitem')).toHaveText([`${AMBER}: Spent UAH 107,700 and helped 18 people`, `${BIRCH}: Not opened by the agency`, `${CEDAR}: Held back for privacy`]);
  await expect(reports(page).getByText('When the programme closes, agencies that helped the same person share that cost in equal parts. Each agency sees only its own refund.', { exact: true })).toBeVisible();
});

test('a saved number is called checked only after Zama gave the same answer', async ({ page }) => {
  await open(page, 'activity');
  await expect(reports(page).getByText(unchecked)).toBeVisible();
  await expect(reports(page).getByText(/^Checked|same answer/)).toHaveCount(0);
  // The first try cannot reach the chain.
  await page.route(url => url.href.startsWith(fixtures().rpc), route => route.abort());
  await check(page).click();
  await expect(reports(page).getByRole('alert')).toHaveText('The check did not finish, so the saved numbers are still not checked. Try again.');
  await expect(reports(page).getByText(unchecked)).toBeVisible();
  await page.unroute(url => url.href.startsWith(fixtures().rpc)).catch(() => {});
  await page.unrouteAll();
  await check(page).click();
  await expect(reports(page).getByText('Checked. Zama’s answers match the saved file.')).toBeVisible({ timeout: 30_000 });
  await expect(reports(page).getByText(unchecked)).toHaveCount(0);
  await expect(reports(page).getByRole('listitem')).toHaveText([`${AMBER}: Spent UAH 107,700 and helped 18 people · Zama gave the same answer.`,
    `${BIRCH}: Not opened by the agency`, `${CEDAR}: Held back for privacy · Zama gave the same answer.`]);
});

for (const [what, edit, agency, line] of [
  ['amount', (file: any) => { file.reports[0].spent = '107700000001'; }, 0, `${AMBER}: The saved file says “Spent UAH 107,700.000001 and helped 18 people”. Zama says “Spent UAH 107,700 and helped 18 people”.`],
  ['number of people', (file: any) => { file.reports[0].people = '19'; }, 0, `${AMBER}: The saved file says “Spent UAH 107,700 and helped 19 people”. Zama says “Spent UAH 107,700 and helped 18 people”.`],
  ['report that was held back', (file: any) => { file.reports[2].spent = '5000000'; file.reports[2].people = '2'; }, 2, `${CEDAR}: The saved file says “Spent UAH 5 and helped 2 people”. Zama says “Held back for privacy”.`],
  ['report that nobody opened', (file: any) => { file.reports[1] = { ...file.reports[0], agency: 1 }; }, 1, `${BIRCH}: The saved file says “Spent UAH 107,700 and helped 18 people”. The contract has not opened this number.`],
] as const) {
  test(`a wrong saved number is caught: ${what}`, async ({ page }) => {
    await change(page, edit);
    await open(page, 'activity');
    await expect(reports(page).getByText(unchecked)).toBeVisible();
    await check(page).click();
    await expect(reports(page).getByRole('alert')).toHaveText('At least one saved number does not match Zama’s answer. Do not rely on the saved file.', { timeout: 30_000 });
    await expect(reports(page).getByRole('listitem').nth(agency)).toHaveText(line);
    await expect(reports(page).getByText('Checked. Zama’s answers match', { exact: false })).toHaveCount(0);
  });
}

test('repeated cards show once the auditor opens them', async ({ page }) => {
  await onChain(async chain => {
    const enrolment = new Contract(fixtures().joint.enrolment, ['function openRepeats()'], await chain.getSigner(3));
    await (await enrolment.openRepeats({ gasLimit: 16_777_216 })).wait();
    // The saved file is older than this opening, and the page says so.
    await open(page, 'activity');
    await expect(list(page).getByText('Repeated cards: Opened after the saved file. Press “Check with Zama” to read it.')).toBeVisible({ timeout: 30_000 });
    await check(page).click();
    await expect(list(page).getByText('Repeated cards: 6 · This is Zama’s answer. The saved file is older.')).toBeVisible({ timeout: 30_000 });
    for (const [repeats, before, after] of [[6, '6', '6 · Zama gave the same answer.'], [7, '7', 'The saved file says “7”. Zama says “6”.'], [0, 'Fewer than 5', 'The saved file says “Fewer than 5”. Zama says “6”.']] as const) {
      await change(page, file => { file.enrolment.repeats = repeats; });
      await page.goto('about:blank');
      await open(page, 'activity');
      await expect(list(page).getByText(`Repeated cards: ${before}`, { exact: true })).toBeVisible();
      await check(page).click();
      await expect(list(page).getByText(`Repeated cards: ${after}`)).toBeVisible({ timeout: 30_000 });
      await page.unrouteAll();
    }
  });
});

test('an agency reads its report in private, then publishes it once it confirms', async ({ page }) => {
  await onChain(async () => {
    const { use, sent, permits, end } = await extension(page);
    const logs: string[] = [];
    page.on('console', message => logs.push(message.text()));
    try {
      await open(page, 'agency');
      await use(6);
      await expect(page.getByRole('heading', { level: 1, name: BIRCH })).toBeVisible();
      const publish = page.getByRole('button', { name: 'Publish my report' }), reveal = page.getByRole('button', { name: 'Open my report in private' });
      await expect(reveal).toBeVisible();
      await expect(publish).toHaveCount(0);
      await reveal.click();
      await expect(page.getByText('Spent UAH 246,000 and helped 34 people', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText('Only your agency can see this now.')).toBeVisible();
      expect(permits).toEqual([[fixtures().joint.address.toLowerCase()]]);
      await publish.click();
      const warning = page.getByText('Everyone will see what you spent and how many people you helped. No family is shown. You cannot take it back.', { exact: true });
      await expect(warning).toBeVisible();
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(warning).toHaveCount(0);
      expect(sent).toEqual([]);
      // Another tab clears the private numbers.
      await page.getByRole('navigation').getByRole('button', { name: 'Activity', exact: true }).click();
      await expect(reports(page).getByRole('listitem').nth(1)).toHaveText(`${BIRCH}: Not opened by the agency`);
      expect(await page.locator('body').innerText()).not.toContain('246,000');
      await page.getByRole('navigation').getByRole('button', { name: 'Agency', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'My report' })).toBeVisible();
      await expect(page.getByText('246,000', { exact: false })).toHaveCount(0);
      await reveal.click();
      await publish.click({ timeout: 30_000 });
      expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href]))).not.toMatch(/246,?000/);
      expect(logs.join('\n')).not.toMatch(/246,?000/);
      await page.getByRole('button', { name: 'Yes, publish it' }).dblclick();
      await expect(page.getByText('Your report is public now.', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText('This report is public.', { exact: true })).toBeVisible();
      await expect(publish).toHaveCount(0);
      expect(sent).toHaveLength(1);
      // Anyone can now read it, although the saved file is older.
      await page.getByRole('navigation').getByRole('button', { name: 'Activity', exact: true }).click();
      const birch = reports(page).getByRole('listitem').nth(1);
      await expect(birch).toHaveText(`${BIRCH}: Opened after the saved file. Press “Check with Zama” to read it.`, { timeout: 30_000 });
      await check(page).click();
      await expect(birch).toHaveText(`${BIRCH}: Spent UAH 246,000 and helped 34 people · This is Zama’s answer. The saved file is older.`, { timeout: 30_000 });
      await expect(reports(page).getByText('Checked. Zama’s answers match the saved file.')).toBeVisible();
    } finally { end(); }
  });
});

test('an agency sees when its report is public already or held back, and nobody else is offered one', async ({ page }) => {
  const { use, sent, end } = await extension(page);
  try {
    await open(page, 'agency');
    await expect(page.getByText('You never see which cards they are.', { exact: false })).toBeVisible();
    for (const [index, name, text] of [[5, AMBER, 'Spent UAH 107,700 and helped 18 people'], [7, CEDAR, 'Held back for privacy']] as const) {
      await use(index);
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
      await page.getByRole('button', { name: 'Open my report in private' }).click();
      await expect(page.getByText(text, { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText('This report is public.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Publish my report' })).toHaveCount(0);
    }
    await use(card(0));
    await expect(page.getByText('This wallet is not an agency in the selected programme.')).toBeVisible();
    await expect(page.getByRole('button', { name: /report/ })).toHaveCount(0);
    // The older contract has no report, so a settled agency there gets only its refund.
    await page.getByLabel('Programme', { exact: true }).selectOption({ label: 'Main programme' });
    await use(5);
    await expect(page.getByRole('button', { name: 'Reveal my refund' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My report' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /report/ })).toHaveCount(0);
    expect(sent).toEqual([]);
  } finally { end(); }
});

test('the registrar page has no form in a joint programme', async ({ page }) => {
  const { use, end } = await extension(page);
  try {
    await open(page, 'registrar');
    for (const index of [undefined, 5]) {
      if (index) await use(index);
      await expect(page.getByText('Three desks registered the cards in this programme. A contract then compared the cards on encrypted data and locked the list.')).toBeVisible();
      await expect(page.locator('form')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /Enrol|Lock/ })).toHaveCount(0);
      await expect(page.getByText('Connect the registrar wallet.')).toHaveCount(0);
    }
  } finally { end(); }
});

test('a second card explains itself, and a first card shows its money', async ({ page }) => {
  const { use, sent, end } = await extension(page);
  const empty = page.getByText('This card has no limit of its own. If you registered at another desk, your money is on your first card. If not, ask the desk to check it.', { exact: true });
  try {
    await open(page, 'family');
    await use(card(5)); // Card 06 belongs to a person whose first card is card 04.
    await page.getByRole('button', { name: 'View my payments' }).click();
    await expect(empty).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.family-story')).toHaveCount(0);
    await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
    expect(await page.locator('main').innerText()).not.toContain('UAH 0');
    await use(card(3));
    await expect(empty).toHaveCount(0);
    await page.getByRole('button', { name: 'View my payments' }).click();
    await expect(page.locator('.family-story .total')).toContainText('UAH 49,200', { timeout: 30_000 });
    await expect(empty).toHaveCount(0);
    expect(sent).toEqual([]);
  } finally { end(); }
});

test('the other two programmes keep their words and get nothing new', async ({ page }) => {
  for (const [programme, families] of [['Main programme', 50], ['Small programme', 0]] as const) {
    await open(page, 'activity', programme);
    await expect(page.locator('.summary')).toContainText(`Enrolled families${families}Family list`);
    await expect(page.getByText('Each enrolled family gets the same step in every round', { exact: false })).toBeVisible();
    if (families) await expect(page.getByRole('rowheader', { name: 'Family 01' })).toBeVisible();
    else await expect(page.getByText('No families are enrolled yet.')).toBeVisible();
    await expect(page.getByRole('heading', { name: /One hidden list|Agency reports/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Check with Zama' })).toHaveCount(0);
    expect(await page.locator('main section').innerText()).not.toMatch(/\bcards?\b/i);
    await open(page, 'registrar', programme);
    await expect(page.getByText('Connect the registrar wallet.')).toBeVisible();
    await open(page, 'agency', programme);
    await expect(page.getByText('You never see which families they are.', { exact: false })).toBeVisible();
  }
});
