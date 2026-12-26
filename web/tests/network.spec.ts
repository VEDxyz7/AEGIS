import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { JsonRpcProvider } from 'ethers';

type Mode = 'accepts' | 'declines' | 'does not know it' | 'only adds it' | 'declines to add it';
/** A stand-in wallet on another network. Reads go to the local chain. It refuses to send anything. */
async function walletOn(page: Page, mode: Mode, account: number) {
  const rpc = new JsonRpcProvider(JSON.parse(readFileSync('.playwright-fixture.json', 'utf8')).rpc);
  const [address] = (await rpc.send('eth_accounts', []) as string[]).slice(account);
  await page.exposeFunction('localChain', (method: string, params: unknown[]) => {
    if (/send|sign/i.test(method)) throw new Error('This test sends nothing');
    return rpc.send(method, params);
  });
  await page.addInitScript(([mode, address]) => {
    const w = window as any, heard: Record<string, ((value: unknown) => void)[]> = {}, asked: { method: string; params: any[] }[] = w.asked = [];
    let chain = '0x1', known = !/know|add/.test(mode);
    const refuse = (code: number) => { throw Object.assign(new Error('Refused'), { code }); };
    const move = (next: string) => { chain = next; heard.chainChanged?.forEach(tell => tell(chain)); };
    w.ethereum = {
      async request({ method, params = [] }: { method: string; params?: any[] }) {
        if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [address];
        if (method === 'eth_chainId') return chain;
        if (method.startsWith('wallet_')) asked.push({ method, params });
        if (method === 'wallet_switchEthereumChain') { if (!known) refuse(4902); if (mode === 'declines') refuse(4001); move(params[0].chainId); return null; }
        if (method === 'wallet_addEthereumChain') { if (mode === 'declines to add it') refuse(4001); known = true; if (mode !== 'only adds it') move(params[0].chainId); return null; }
        return w.localChain(method, params);
      },
      on(name: string, tell: (value: unknown) => void) { (heard[name] ??= []).push(tell); },
      removeListener(name: string, tell: (value: unknown) => void) { heard[name] = (heard[name] ?? []).filter(item => item !== tell); },
    };
  }, [mode, address] as const);
  return { asked: () => page.evaluate(() => (window as any).asked as { method: string; params: any[] }[]), end: () => rpc.destroy() };
}
const move = 'wallet_switchEthereumChain', add = 'wallet_addEthereumChain';
const button = (page: Page) => page.getByRole('button', { name: 'Switch network' });

for (const [mode, methods] of [['accepts', [move]], ['does not know it', [move, add]], ['only adds it', [move, add, move]]] as [Mode, string[]][]) {
  test(`Switch network, and the wallet ${mode}`, async ({ page }) => {
    const { asked, end } = await walletOn(page, mode, 5);
    try {
      await page.goto('/#agency');
      await expect(page.getByText('Switch your wallet to the programme network to continue.')).toBeVisible();
      await button(page).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Amber Commons' })).toBeVisible({ timeout: 30_000 });
      await expect(button(page)).toHaveCount(0);
      await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
      const list = await asked();
      expect(list.map(({ method }) => method)).toEqual(methods);
      expect(list[0].params).toEqual([{ chainId: '0x7a69' }]);
      if (methods.includes(add)) expect(list[1].params[0]).toMatchObject({ chainId: '0x7a69', rpcUrls: [expect.stringMatching(/^http/)], nativeCurrency: { decimals: 18 } });
    } finally { end(); }
  });
}
for (const mode of ['declines', 'declines to add it'] as Mode[]) {
  test(`Switch network, and the wallet ${mode}`, async ({ page }) => {
    const { end } = await walletOn(page, mode, 5);
    try {
      await page.goto('/#agency');
      await button(page).click();
      await expect(page.getByText('You declined the wallet request. You can try again.')).toBeVisible();
      await expect(button(page)).toBeEnabled();
    } finally { end(); }
  });
}
test('the shop till offers the same button', async ({ page }) => {
  const { asked, end } = await walletOn(page, 'accepts', 5);
  try {
    await page.goto('/shop');
    await page.getByRole('button', { name: 'Connect the shop’s wallet' }).click();
    await expect(page.getByText('Switch your wallet to the shops’ network and try again.')).toBeVisible();
    await button(page).click();
    await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
    expect((await asked()).map(({ method }) => method)).toEqual([move]);
  } finally { end(); }
});

test('BSC testnet is described correctly when a wallet does not know it', async () => {
  const { switchNetwork } = await import('../app/network');
  const asked: any[] = [];
  let chain = '0x1';
  await switchNetwork({ request: async ({ method, params }: any) => {
    if (method === 'eth_chainId') return chain;
    asked.push([method, params[0]]);
    // MetaMask on a phone hides the code one level down.
    if (method === move) throw Object.assign(new Error('Unrecognized chain'), { code: -32603, data: { originalError: { code: 4902 } } });
    chain = params[0].chainId; return null;
  } } as any, 97, 'https://bsc-testnet.bnbchain.org');
  expect(asked).toEqual([[move, { chainId: '0x61' }], [add, { chainId: '0x61', chainName: 'BNB Smart Chain Testnet', rpcUrls: ['https://bsc-testnet.bnbchain.org'],
    nativeCurrency: { name: 'Test BNB', symbol: 'tBNB', decimals: 18 }, blockExplorerUrls: ['https://testnet.bscscan.com'] }]]);
});
