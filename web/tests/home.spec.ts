import { expect, test, type Page } from '@playwright/test';

const heading = 'One shared limit. No shared records.';
const words = ['Many agencies.', 'One shared limit.', 'Private payments.', 'One payment. Two views.', 'What the agency sees', 'What the family sees', 'Example with made-up numbers'];
const width = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const scene = (page: Page) => page.locator('.room .stage[data-ready]');
/** Scrolls to a part of the story and waits until it is drawn and the header has its new colour, which takes 160 ms. */
const goTo = (page: Page, part: number) => page.evaluate(async at => {
  const note = document.querySelector<HTMLElement>('.note')!;
  scrollTo({ top: Math.round((note.offsetTop + note.offsetHeight - innerHeight) * at), behavior: 'instant' });
  for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  await new Promise(done => setTimeout(done, 250));
}, part);
/** The scene has started, its one opening turn is over, and the banknote is printed. */
async function settled(page: Page) {
  await expect(scene(page)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3_500);
}
async function stillPictures(page: Page) {
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  for (const text of words) {
    const line = page.locator('.story').getByText(text, { exact: true });
    await line.scrollIntoViewIfNeeded();
    await expect(line).toBeVisible();
    // Playwright also calls a see-through line visible.
    expect(await line.evaluate(node => { let seen = 1; for (let e: Element | null = node; e; e = e.parentElement) seen *= Number(getComputedStyle(e).opacity); return seen; })).toBe(1);
  }
  for (const picture of await page.locator('.story img').all()) {
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => picture.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  }
}

test('the heading and both buttons are on the first screen, on every size', async ({ page }) => {
  for (const [w, h] of [[1440, 900], [1024, 768], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: 'View as a demo family' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'See live activity' })).toBeInViewport({ ratio: 1 });
  }
});

test('the same scroll position gives the same picture, down and up', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await settled(page);
  const parts = [0, .06, .13, .3, .45, .6, .85, 1], down: Buffer[] = [];
  for (const part of parts) { await goTo(page, part); down.push(await page.screenshot()); }
  for (let i = 1; i < down.length; i++) expect(down[i].equals(down[i - 1]), `${parts[i]} shows something new`).toBe(false);
  for (const [i, part] of [...parts.entries()].reverse()) { await goTo(page, part); expect((await page.screenshot()).equals(down[i]), `the picture at ${part}`).toBe(true); }
});

test('with less motion, every word and still pictures', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await stillPictures(page);
});

test('without WebGL, the page is whole', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: any[]) { return /webgl/.test(kind) ? null : (original as any).call(this, kind, ...rest); } as any;
  });
  await page.goto('/');
  await stillPictures(page);
  await page.getByRole('button', { name: 'See live activity' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Programme activity' })).toBeVisible();
});

test('the scene is gone after opening Activity, and starts again on Home', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext, contexts: WebGL2RenderingContext[] = (window as any).contexts = [];
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: any[]) {
      const made = (original as any).call(this, kind, ...rest);
      if (/webgl/.test(kind) && made && !contexts.includes(made)) contexts.push(made);
      return made;
    } as any;
  });
  const alive = () => page.evaluate(() => (window as any).contexts.filter((gl: WebGL2RenderingContext) => !gl.isContextLost()).length);
  await page.goto('/');
  await settled(page);
  expect(await alive()).toBe(1);
  await page.getByRole('navigation').getByRole('button', { name: 'Activity', exact: true }).click();
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect.poll(alive).toBe(0);
  expect(await page.evaluate(() => document.documentElement.dataset.tone)).toBeUndefined();
  await page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true }).click();
  await expect(scene(page)).toBeVisible({ timeout: 30_000 });
  expect(await alive()).toBe(1);
});

test('if the graphics card gives up while running, still pictures take over', async ({ page }) => {
  await page.goto('/');
  await settled(page);
  await page.evaluate(() => (document.querySelector('.room canvas') as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await stillPictures(page);
});

test('nothing loads from another website, and only Home loads the 3D code', async ({ page }) => {
  const hosts = new Set<string>(), scripts: Promise<boolean>[] = [];
  page.on('request', request => { const { protocol, hostname } = new URL(request.url()); if (!/^(data|blob):$/.test(protocol)) hosts.add(hostname); });
  page.on('response', response => { if (response.request().resourceType() === 'script') scripts.push(response.text().then(text => text.includes('WebGLRenderer'), () => false)); });
  await page.goto('/');
  await settled(page);
  for (const part of [.3, .6, 1]) await goTo(page, part);
  await page.locator('.last').scrollIntoViewIfNeeded();
  expect((await Promise.all(scripts)).some(Boolean)).toBe(true);
  for (const path of ['/family', '/gifts', '/gifts/check', '/shop']) {
    scripts.length = 0;
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(scripts.length).toBeGreaterThan(0);
    expect((await Promise.all(scripts)).some(Boolean), `${path} loads Three.js`).toBe(false);
  }
  expect([...hosts]).toEqual(['127.0.0.1']);
});

test('nothing is wider than the screen at 390 pixels, moving or still', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await settled(page);
  expect(await width(page)).toBeLessThanOrEqual(0);
  for (const part of [.13, .45, .7, 1]) { await goTo(page, part); expect(await width(page)).toBeLessThanOrEqual(0); }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(await width(page)).toBeLessThanOrEqual(0);
});
