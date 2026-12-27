import { expect, test, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const heading = 'One shared limit. No shared records.';
const words = ['Many agencies.', 'One shared limit.', 'Private payments.', 'One payment. Two views.', 'What the agency sees', 'What the family sees', 'Example with made-up numbers'];
const width = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const scene = (page: Page) => page.locator('.room .stage[data-ready]');
const frames = (page: Page, count = 4) => page.evaluate(async n => { for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame); }, count);
/** The small movements lie on top of the scroll. Without them the same position gives the same picture. */
const holdStill = (page: Page, still = true) => page.evaluate(off => { document.documentElement.dataset.idle = off ? 'off' : 'on'; }, still);
/** The scroll length of the sculpture and the banknote. */
const storyEnd = (page: Page) => page.evaluate(() => { const note = document.querySelector<HTMLElement>('.note')!; return note.offsetTop + note.offsetHeight - innerHeight; });
async function goTo(page: Page, y: number) { await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), y); await frames(page); }
/** The scene has started, its one opening turn is over, and the banknote is printed. */
async function settled(page: Page) {
  await expect(scene(page)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3_800);
}
/** Compares pictures in a second tab: the share of pixels, in percent, that are clearly different. */
async function comparer(page: Page) {
  const tab = await page.context().newPage();
  await page.bringToFront();
  return (a: Buffer, b: Buffer) => tab.evaluate(async pictures => {
    const [one, two] = await Promise.all(pictures.map(async text => {
      const picture = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${text}`)).blob()), pen = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!;
      pen.drawImage(picture, 0, 0);
      return pen.getImageData(0, 0, picture.width, picture.height).data;
    }));
    let changed = 0;
    for (let i = 0; i < one.length; i += 4) if (Math.max(Math.abs(one[i] - two[i]), Math.abs(one[i + 1] - two[i + 1]), Math.abs(one[i + 2] - two[i + 2])) > 12) changed++;
    return changed / (one.length / 4) * 100;
  }, [a.toString('base64'), b.toString('base64')]);
}
const picture = (page: Page) => page.screenshot({ type: 'jpeg', quality: 95 });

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
  for (const image of await page.locator('.story img:visible').all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  }
}

test('the first screen has the cloud, the heading and a sign to scroll, and nothing else', async ({ page }) => {
  for (const [w, h] of [[1440, 900], [1024, 768], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: 'View as a demo family' })).not.toBeInViewport();
    await expect(page.getByRole('button', { name: 'See live activity' })).not.toBeInViewport();
    await expect(page.getByRole('banner')).not.toBeInViewport();
    await expect(page.getByText('Test money and made-up families on BSC testnet.')).not.toBeInViewport();
  }
});

test('the last section opens the four parts of the product', async ({ page }) => {
  await page.goto('/');
  const doors = page.getByRole('region', { name: 'Try it' });
  await expect(doors.getByRole('link', { name: 'View as a demo family' })).toHaveAttribute('href', '/family?demo');
  await expect(doors.getByRole('link', { name: 'Private gifts' })).toHaveAttribute('href', '/gifts');
  await expect(doors.getByRole('link', { name: 'A shop’s till' })).toHaveAttribute('href', '/shop');
  await doors.getByRole('button', { name: 'See live activity' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Programme activity' })).toBeVisible();
  await expect(page.getByRole('contentinfo').getByText('Test money and made-up families on BSC testnet.')).toBeVisible();
});

test('no header during the story, a header after it, and the keyboard always reaches it', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await settled(page);
  const header = page.getByRole('banner'), end = await storyEnd(page);
  for (const part of [0, .3, .6, .85, 1]) { await goTo(page, end * part); await expect(header).not.toBeInViewport(); }
  await goTo(page, end + 760);
  await expect(header).toBeInViewport({ ratio: 1 });
  await goTo(page, end - 100);
  await expect(header).not.toBeInViewport();
  await goTo(page, 0);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(header).toBeInViewport({ ratio: 1 });
  // On every other page it is simply there.
  await page.goto('/#activity');
  await expect(header).toBeInViewport({ ratio: 1 });
});

test('the same scroll position gives the same picture, down and up', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await holdStill(page);
  await settled(page);
  const end = await storyEnd(page), parts = [0, .06, .13, .3, .45, .6, .85, 1], down: Buffer[] = [];
  for (const part of parts) { await goTo(page, Math.round(end * part)); down.push(await page.screenshot()); }
  for (let i = 1; i < down.length; i++) expect(down[i].equals(down[i - 1]), `${parts[i]} shows something new`).toBe(false);
  for (const [i, part] of [...parts.entries()].reverse()) { await goTo(page, Math.round(end * part)); expect((await page.screenshot()).equals(down[i]), `the picture at ${part}`).toBe(true); }
});

test('the scroll never stops having an effect', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const compare = await comparer(page);
  await page.goto('/');
  await holdStill(page);
  await settled(page);
  const end = await storyEnd(page);
  let before: Buffer | undefined, lowest = { share: 100, at: 0 };
  for (let y = 0; y <= end; y += 24) {
    await goTo(page, y);
    const now = await picture(page);
    if (before) { const share = await compare(before, now); if (share < lowest.share) lowest = { share, at: y }; }
    before = now;
  }
  console.log(`Every 24 px of scroll: the smallest change is ${lowest.share.toFixed(2)}% of the picture, at ${lowest.at} px of ${end}.`);
  expect(lowest.share).toBeGreaterThan(1);
});

test('the blocks move without scrolling, a word stays whole, and less motion means none', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const compare = await comparer(page);
  await page.goto('/');
  await settled(page);
  const wait = async () => { const a = await picture(page); await page.waitForTimeout(700); return compare(a, await picture(page)); };
  expect(await wait()).toBeGreaterThan(1);
  await holdStill(page);
  await frames(page);
  expect(await wait()).toBe(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await holdStill(page, false);
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await wait()).toBe(0);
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
  const open = async (view: string) => { const tab = page.getByRole('navigation').getByRole('button', { name: view, exact: true }); await tab.focus(); await tab.click(); };
  await open('Activity');
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect.poll(alive).toBe(0);
  expect(await page.evaluate(() => 'pastStory' in document.documentElement.dataset)).toBe(false);
  await open('Home');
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
  const end = await storyEnd(page);
  for (const part of [.3, .6, 1]) await goTo(page, end * part);
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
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

test('there is one logo, and it is the file from docs/brand', async ({ page }) => {
  const original = readFileSync('../docs/brand/aegis-mark.svg', 'utf8');
  expect(readFileSync('public/brand/aegis-mark.svg', 'utf8')).toBe(original);
  // No other file of the site holds the logo's shapes. The first corner of its blue part would give a copy away.
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name)) : /\.(tsx?|css|svg|json)$/.test(entry.name) ? [join(dir, entry.name)] : []);
  expect([...files('app'), ...files('public/brand'), ...files('public/home')].filter(file => /540[ ,]+312/.test(readFileSync(file, 'utf8')))).toEqual(['public/brand/aegis-mark.svg']);
  for (const path of ['/', '/#activity', '/#registrar', '/#agency', '/#family', '/family', '/gifts', '/gifts/check', '/shop']) {
    await page.goto('about:blank');
    await page.goto(path);
    for (const place of [page.getByRole('banner'), page.getByRole('contentinfo')]) {
      const logo = place.locator('.logo');
      await expect(logo).toHaveText('AEGIS');
      await expect(logo.locator('img')).toHaveAttribute('src', '/brand/aegis-mark.svg');
      expect(await logo.evaluate(node => { const mark = node.querySelector('img')!.getBoundingClientRect(); return [mark.width, mark.height, getComputedStyle(node).gap, getComputedStyle(node).fontSize, getComputedStyle(node).color]; })).toEqual([34, 34, '11px', '20px', 'rgb(20, 21, 34)']);
    }
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /^\/brand\/aegis-mark\.svg/);
  }
  expect(await page.request.get('/brand/aegis-mark.svg').then(reply => reply.text())).toBe(original);
});

test('nothing is wider than the screen, on every page and size', async ({ page }) => {
  for (const [w, h] of [[390, 844], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const path of ['/#activity', '/#registrar', '/#agency', '/#family', '/family', '/gifts', '/gifts/check', '/shop']) {
      await page.goto('about:blank');
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await width(page), `${path} at ${w}`).toBeLessThanOrEqual(0);
    }
    await page.goto('/');
    await settled(page);
    for (const y of [0, 1200, 4000, 7000, 11_000, 1e6]) { await goTo(page, y); expect(await width(page), `Home at ${w}, ${y} px`).toBeLessThanOrEqual(0); }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(await width(page)).toBeLessThanOrEqual(0);
});

test('no block ever touches the heading, at rest and while it leaves', async ({ browser }) => {
  await Promise.all([[1470, 835], [1440, 900], [1920, 1080], [1024, 768], [390, 844]].map(async ([w, h]) => {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto('/');
    await settled(page);
    /** Counts the pixels of blocks behind the letters. A block is blue, red or nearly black, and the room is always light. */
    const blocks = (picture: Buffer) => page.evaluate(async text => {
      const shot = await createImageBitmap(await (await fetch(`data:image/png;base64,${text}`)).blob()), pen = new OffscreenCanvas(shot.width, shot.height).getContext('2d')!;
      pen.drawImage(shot, 0, 0);
      const { data } = pen.getImageData(0, 0, shot.width, shot.height); let found = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.min(data[i], data[i + 1], data[i + 2]) < 110) found++;
      return found;
    }, picture.toString('base64'));
    const heading = page.locator('h1');
    // The first three pictures are taken at rest, with the small movement running.
    for (const y of [0, 0, 0, 20, 40, 60, 80, 100, 120, 160, 200]) {
      if (y) await goTo(page, y); else await page.waitForTimeout(900);
      const seen = await heading.evaluate(node => Number(getComputedStyle(node.parentElement!).opacity));
      if (seen < .02) continue;
      const { x, y: top, width: wide, height: tall } = (await heading.boundingBox())!;
      await heading.evaluate(node => { (node as HTMLElement).style.visibility = 'hidden'; });
      const letters = await heading.evaluate(node => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect().width; });
      const picture = await page.screenshot({ clip: { x, y: top, width: Math.min(wide, letters), height: tall } });
      await heading.evaluate(node => { (node as HTMLElement).style.visibility = ''; });
      expect(await blocks(picture), `${w} x ${h} at ${y} px`).toBe(0);
    }
    await goTo(page, h * .13);
    expect(await heading.evaluate(node => Number(getComputedStyle(node.parentElement!).opacity))).toBe(0);
    await page.close();
  }));
});

test('the whole logo stays on the screen for most of a screen of scrolling', async ({ page }) => {
  for (const [w, h] of [[1470, 835], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('about:blank');
    await page.goto('/');
    await holdStill(page);
    await settled(page);
    const end = await storyEnd(page), sizes: number[] = [];
    for (let y = Math.round(end * .4); y <= end; y += 20) {
      await goTo(page, y);
      const size = await page.locator('.final-logo').evaluate(node => { const { top, bottom, height } = node.getBoundingClientRect(); return Number(getComputedStyle(node).opacity) > .99 && top >= 0 && bottom <= innerHeight ? height : 0; });
      if (size) sizes.push(size);
    }
    expect(sizes.length * 20, `${w} x ${h}`).toBeGreaterThan(h * .7);
    // It never stands still.
    expect(new Set(sizes.map(size => size.toFixed(1))).size).toBeGreaterThan(sizes.length * .6);
  }
});

test('the sharpness only goes down, and stops where it does not help', async () => {
  const { createSharpness } = await import('../app/home/sharpness');
  const feed = (state: ReturnType<typeof createSharpness>, gap: (share: number) => number, pictures: number) => { const seen = [state.share]; for (let i = 0; i < pictures; i++) if (state.watch(gap(state.share))) seen.push(state.share); return seen; };
  // A fast computer keeps every pixel, also after single late pictures.
  const fast = createSharpness();
  expect(feed(fast, () => 16.7, 400)).toEqual([1]);
  expect([...Array(60)].map((_, i) => fast.watch(i % 9 ? 16.7 : 60)).some(Boolean)).toBe(false);
  // Where fewer pixels help, it goes down until the pictures are in time, and never up again.
  const slow = createSharpness();
  expect(feed(slow, share => 60 * share * share, 900)).toEqual([1, .8, .64, .5]);
  expect(feed(slow, () => 16.7, 900)).toEqual([.5]);
  // A screen with 30 pictures a second gets no faster, so it stops after two steps.
  expect(feed(createSharpness(), () => 33.3, 900)).toEqual([1, .8, .64]);
  // A computer that is far too slow also gets no movement at rest.
  const tired = createSharpness();
  expect(feed(tired, share => 40 + 200 * share, 900)).toEqual([1, .8, .64, .5, .4]);
  expect(tired.tired).toBe(true);
});

test('every door in the last section has its drawing, with and without the demo family', async ({ page }) => {
  await page.goto('/');
  const doors = page.getByRole('region', { name: 'Try it' }).locator('.door');
  await expect(doors).toHaveCount(4);
  for (const demo of [true, false]) {
    if (!demo) await page.locator('.door-main').evaluate(node => node.remove());
    for (const door of await doors.all()) { const box = await door.locator('svg').boundingBox(); expect(box!.width * box!.height).toBeGreaterThan(9_000); }
  }
  // Without the demo family the three doors fill the band.
  const [band, first, last] = await Promise.all([page.locator('.doors').boundingBox(), doors.first().boundingBox(), doors.last().boundingBox()]);
  expect(first!.x).toBeCloseTo(band!.x, 0);
  expect(last!.x + last!.width).toBeCloseTo(band!.x + band!.width, 0);
});

test('on a phone the simulation table gives every number a line with its name', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    const row = page.getByRole('row', { name: 'Shared records' });
    await expect(row.getByRole('cell')).toHaveText(['UAH 0', 'UAH 156,510', '79']);
    const boxes = await Promise.all((await row.getByRole('cell').all()).map(cell => cell.boundingBox()));
    for (let i = 0; i < 3; i++) { expect(boxes[i]!.height).toBeLessThan(44); if (i) expect(boxes[i]!.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.height); }
    expect(await row.getByRole('cell').last().evaluate(node => getComputedStyle(node, '::before').content)).toBe('"Records shown to other agencies"');
  }
});

test('hryvnia is explained once, with quiet dollars beside it, and only on Home', async ({ page }) => {
  await page.setViewportSize({ width: 1470, height: 835 });
  await page.goto('/');
  await settled(page);
  const section = page.locator('.two-agencies');
  await expect(section).toContainText('Amounts are in Ukrainian hryvnia (UAH).');
  await expect(section).toContainText('UAH 12,300 for three months is UNHCR’s 2026 rate for one person in Ukraine.');
  await expect(section.locator('.usd')).toHaveText(['about $273', 'about $240', 'about $33']);
  await expect(page.locator('.at-scale')).toContainText('WFP’s report counted about $35 million of double payments prevented by WFP’s own system in Ukraine in four months of 2022.');
  // The whole of Home holds four dollar amounts, and each one says "about".
  expect((await page.locator('.home').innerText()).replaceAll('\u00a0', ' ').match(/(\w+ )?\$[\d,]+/g)).toEqual(['about $273', 'about $240', 'about $33', 'about $35']);
  for (const [width, height] of [[1470, 835], [1440, 900], [1024, 768], [1920, 1080], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await section.evaluate(node => scrollTo({ top: (node as HTMLElement).offsetTop + (node as HTMLElement).offsetHeight - innerHeight, behavior: 'instant' }));
    await page.waitForTimeout(400);
    const seen = await section.evaluate(node => {
      const box = (part: Element) => part.getBoundingClientRect();
      return { top: box(node.querySelector('h2')!).top - box(document.querySelector('.mast')!).bottom, bottom: innerHeight - Math.max(...[...node.querySelectorAll('.case-words')].map(part => box(part).bottom)),
        words: box(node.querySelectorAll('.stack')[1].querySelector('.ring')!).top - box(node.querySelector('.top-words')!).bottom, amount: parseFloat(getComputedStyle(node.querySelector('.lead')!).fontSize) - parseFloat(getComputedStyle(node.querySelector('.usd')!).fontSize) };
    });
    // The section fits on one screen, and no line runs into a stack.
    for (const [what, room] of Object.entries(seen)) expect(room, `${what} at ${width} x ${height}`).toBeGreaterThan(what === 'amount' ? 2 : 0);
  }
  for (const path of ['/#activity', '/#registrar', '/#agency', '/#family', '/family', '/family?demo', '/gifts', '/gifts/check', '/shop']) {
    await page.goto('about:blank');
    await page.goto(path);
    await expect(page.locator('.first-view')).toHaveCount(0);
    if (path === '/family?demo') await expect(page.locator('.family-story')).toBeVisible({ timeout: 60_000 });
    expect(await page.locator('body').innerText(), path).not.toContain('$');
  }
});

test('Home has its full length from the first picture, so a reload or an early scroll keeps its place', async ({ page }) => {
  await page.setViewportSize({ width: 1470, height: 835 });
  await page.route('**/_next/static/**/*.js*', async route => { await new Promise(resolve => setTimeout(resolve, 500)); await route.continue().catch(() => {}); });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('.try')).toBeAttached();
  const height = () => page.evaluate(() => document.documentElement.scrollHeight), early = await height();
  await settled(page);
  expect(Math.abs(await height() - early)).toBeLessThan(40);
  const top = () => page.locator('.at-scale').evaluate(node => node.getBoundingClientRect().top);
  await page.locator('.at-scale').evaluate(node => scrollTo({ top: node.getBoundingClientRect().top + scrollY, behavior: 'instant' }));
  await frames(page);
  const before = await top();
  await page.reload();
  await expect(page.locator('[data-live]')).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(async () => Math.abs(await top() - before)).toBeLessThan(40);
});
