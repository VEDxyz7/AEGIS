import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const pages = ['/', '/#activity', '/#registrar', '/#agency', '/#family', '/family', '/family?demo', '/gifts', '/gifts/check', '/shop', '/nothing-here'];
const titles: Record<string, string> = { activity: 'Programme activity', registrar: 'Enrolment', agency: 'Fund a round', family: 'Your support' };

test('nothing moves while a page loads, also on a slow connection', async ({ browser }) => {
  for (const [width, height] of [[1440, 900], [390, 844]]) for (const slow of [0, 500]) {
    const context = await browser.newContext({ viewport: { width, height } });
    await Promise.all(pages.map(async path => {
      const page = await context.newPage();
      // The font is the last to arrive, as on a slow connection.
      if (slow) await page.route('**/*.woff2*', async route => { await new Promise(resolve => setTimeout(resolve, 1_500)); await route.continue().catch(() => {}); });
      if (slow) await page.route(url => !/\/_next\/|woff2/.test(url.pathname), async route => {
        if (route.request().resourceType() !== 'document') await new Promise(resolve => setTimeout(resolve, slow));
        await route.continue().catch(() => {});
      });
      await page.addInitScript(() => {
        const seen: { value: number; what: string }[] = (window as any).shifts = [];
        new PerformanceObserver(list => { for (const entry of list.getEntries() as any[]) if (!entry.hadRecentInput) seen.push({ value: entry.value, what: entry.sources.map((source: any) => { const node = source.node?.nodeType === 1 ? source.node : source.node?.parentElement; return `${node?.tagName}.${node?.getAttribute('class')} ${source.previousRect.y} to ${source.currentRect.y}`; }).join(', ') }); })
          .observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto(path);
      await page.waitForTimeout(5_000 + slow * 6);
      const shifts: { value: number; what: string }[] = await page.evaluate(() => (window as any).shifts);
      expect(shifts.reduce((sum, { value }) => sum + value, 0), `${path} at ${width}, ${slow} ms slower: ${shifts.map(({ what }) => what).join(' | ')}`).toBeLessThan(.02);
    }));
    await context.close();
  }
});

/** Writes down what can be seen in every picture, from the first one on. */
async function recordScreen(page: Page) {
  await page.addInitScript(() => {
    const seen = new Set<string>(); (window as any).screen_ = seen;
    const look = () => {
      const heading = [...document.querySelectorAll('h1, .early-heading')].filter(node => node.checkVisibility()).map(node => node.textContent!.replaceAll('\u00a0', ' '));
      const marked = [...document.querySelectorAll('.mast nav > *')].filter(node => Number(getComputedStyle(node, '::after').opacity) > 0).map(node => node.textContent);
      if (document.querySelector('main')) seen.add(`${heading.join(' and ')} | ${marked.join(' and ')}`);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  return () => page.evaluate(() => [...(window as any).screen_ as Set<string>]);
}

test('a link to a view never shows Home first, and Home still comes whole from the server', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  const seen = await recordScreen(page);
  // The scripts come late, so the page has to be right before React starts.
  await page.route('**/_next/static/**/*.js*', async route => { await new Promise(resolve => setTimeout(resolve, 700)); await route.continue().catch(() => {}); });
  for (const [view, title] of Object.entries(titles)) {
    for (const from of ['/gifts', 'about:blank']) {
      await page.goto(from);
      const name = view[0].toUpperCase() + view.slice(1);
      if (from === '/gifts') await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name, exact: true }).click(); else await page.goto(`/#${view}`);
      await expect(page).toHaveTitle(`AEGIS | ${name}`, { timeout: 30_000 });
      expect(await seen(), `${view} from ${from}`).toEqual([`${title} | ${name}`]);
      await page.reload();
      await expect(page).toHaveTitle(`AEGIS | ${name}`, { timeout: 30_000 });
      expect(await seen(), `${view} after a reload`).toEqual([`${title} | ${name}`]);
    }
  }
  expect(problems).toEqual([]);
  const html = await (await page.request.get('/')).text();
  for (const text of ['One shared limit.', 'Overlap is a proven, multi-million-dollar problem.', 'What keeps it']) expect(html).toContain(text);
  await page.goto('about:blank');
  await page.goto('/');
  await expect(page).toHaveTitle('AEGIS | One shared limit. No shared records.');
  expect(await seen()).toEqual(['One shared limit. No shared records. | Home']);
  await expect(page.locator('.first-view')).toHaveCount(0);
});

test('a wrong address gets a page of its own', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', request => hosts.add(new URL(request.url()).hostname));
  const reply = await page.goto('/nothing-here');
  expect(reply!.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1, name: 'Nothing at this address' })).toBeVisible();
  await expect(page.getByRole('banner').getByText('AEGIS')).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Test money and made-up families on BSC testnet.');
  await expect(page).toHaveTitle('AEGIS | Page not found');
  await page.getByRole('link', { name: 'Go to Home' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'One shared limit. No shared records.' })).toBeVisible();
  expect([...hosts]).toEqual(['127.0.0.1']);
});

test('the registrar of a locked list and an agency after the last round are led to something real', async ({ page }) => {
  await page.goto('/#registrar');
  await expect(page.getByText('The family list is locked, so nobody can add a family now.')).toBeVisible();
  const main = page.locator('main'), filled = main.getByRole('button').and(page.locator(':not(.outline, .text)'));
  await expect(filled).toHaveText(['Follow the rounds in Activity']);
  await expect(main.getByRole('button', { name: 'Connect the registrar’s wallet' })).toHaveClass('outline');
  await filled.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Programme activity' })).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: 'Agency' }).click();
  await expect(filled).toHaveText(['See the rounds in Activity']);
  await expect(main.getByRole('button', { name: 'Connect your agency’s wallet' })).toHaveClass('outline');
  // While a list is open, nothing has changed.
  await page.getByLabel('Programme', { exact: true }).selectOption({ label: 'Small programme' });
  await expect(filled).toHaveText(['Connect your agency’s wallet']);
  await page.getByRole('navigation').getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Enrol families' })).toBeVisible();
  await expect(filled).toHaveText(['Connect the registrar’s wallet']);
});

test('the header stays in sight on every long page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#activity');
  await page.getByRole('button', { name: 'Show all 50 families' }).click();
  for (const path of ['', '/gifts']) {
    if (path) await page.goto(path);
    await page.evaluate(() => scrollTo(0, 1200));
    await expect(page.getByRole('banner')).toBeInViewport({ ratio: 1 });
    expect(await page.getByRole('banner').evaluate(node => node.getBoundingClientRect().top)).toBe(0);
  }
  // On a phone the row with the pages stays.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#activity');
  await page.evaluate(() => scrollTo(0, 1200));
  await expect(page.getByRole('navigation', { name: 'Programme screens' })).toBeInViewport({ ratio: 1 });
});

test('a shared link has a picture, and every page has its own title and words', async ({ page }) => {
  process.env.VERCEL_PROJECT_PRODUCTION_URL = 'aegis.example';
  try {
    const { pageMetadata } = await import('../app/metadata');
    const { metadataBase, openGraph, twitter } = pageMetadata('A', 'B') as any;
    expect(String(metadataBase)).toBe('https://aegis.example/');
    expect(openGraph).toMatchObject({ title: 'A', description: 'B', images: [{ url: '/brand/share.jpg', width: 1200, height: 630 }] });
    expect(twitter).toMatchObject({ card: 'summary_large_image', images: [{ url: '/brand/share.jpg' }] });
  } finally { delete process.env.VERCEL_PROJECT_PRODUCTION_URL; }
  const found = { titles: new Set<string>(), words: new Set<string>() }, paths = ['/', '/family', '/gifts', '/gifts/check', '/shop', '/nothing-here'];
  for (const path of paths) {
    await page.goto(path);
    const words = await page.locator('meta[name="description"]').getAttribute('content');
    found.titles.add(await page.title()); found.words.add(words!);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', words!);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', /^\/brand\/apple-icon\.png/);
  }
  expect([found.titles.size, found.words.size]).toEqual([paths.length, paths.length]);
  const size = (path: string) => page.evaluate(async src => { const picture = new Image(); picture.src = src; await picture.decode(); return [picture.naturalWidth, picture.naturalHeight]; }, path);
  expect(await size('/brand/share.jpg')).toEqual([1200, 630]);
  expect(await size('/brand/apple-icon.png')).toEqual([180, 180]);
});

test('the server and every browser write a date in the same way', async () => {
  // Safari's own format differs from the server's, and React then builds the whole page again.
  const { formatDate } = await import('../app/parts');
  expect(formatDate(1_798_012_937n)).toBe('23 Dec 2026, 08:02 UTC');
  expect(formatDate(1_788_220_805n)).toBe('1 Sep 2026, 00:00 UTC');
  for (const file of ['workspace', 'parts', 'home', 'joint-panel', 'shop/till', 'family/family-page', 'gifts/gifts-page']) expect(readFileSync(`app/${file}.tsx`, 'utf8'), file).not.toMatch(/dateStyle|toLocaleDateString|toLocaleTimeString|Intl\./);
});

test('a click before React has started is done once, and never lost', async ({ page }) => {
  await page.addInitScript(() => { const asked: string[] = (window as any).asked = []; (window as any).ethereum = { request: async ({ method }: { method: string }) => { asked.push(method); return method === 'eth_chainId' ? '0x7a69' : []; }, on() {}, removeListener() {} }; });
  await page.route('**/_next/static/**/*.js*', async route => { await new Promise(resolve => setTimeout(resolve, 900)); await route.continue().catch(() => {}); });
  await page.goto('/#activity', { waitUntil: 'commit' });
  const all = page.locator('[data-for=activity]').getByRole('button', { name: 'Show all 50 families' });
  await all.click();
  expect(await page.evaluate(() => document.documentElement.dataset.view)).toBe('activity');
  await expect(page.getByRole('button', { name: 'Show fewer' })).toBeVisible({ timeout: 30_000 });
  await page.goto('about:blank');
  await page.goto('/#registrar', { waitUntil: 'commit' });
  await page.getByRole('button', { name: 'Connect wallet' }).click();
  await expect(page).toHaveTitle('AEGIS | Registrar', { timeout: 30_000 });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).asked.filter((method: string) => method === 'eth_requestAccounts').length)).toBe(1);
});
