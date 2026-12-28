import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const pages = ['/', '/#activity', '/#registrar', '/#agency', '/#family', '/family', '/gifts', '/gifts/check', '/shop'];

test('one typeface, no weight above 600 and no text below 14 pixels, on every page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const path of pages) {
      await page.goto('about:blank');
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const wrong = await page.evaluate(() => {
        const found = new Set<string>(), sans = getComputedStyle(document.documentElement).getPropertyValue('--sans').split(',')[0].replaceAll(/["']/g, '');
        for (const node of document.querySelectorAll<HTMLElement>('body *:not(script, style, svg, svg *, option)')) {
          const text = [...node.childNodes].filter(child => child.nodeType === 3).map(child => child.textContent).join('').trim(), style = getComputedStyle(node);
          if (!text) continue;
          const family = style.fontFamily.split(',')[0].replaceAll(/["']/g, '');
          if (Number(style.fontWeight) > 600 || parseFloat(style.fontSize) < 14 || (family !== sans && !node.closest('.spoken'))) found.add(`${text.slice(0, 30)}: ${style.fontSize}, ${style.fontWeight}, ${family}`);
        }
        return [...found];
      });
      expect(wrong, `${path} at ${width}`).toEqual([]);
    }
  }
});

test('every button and field is large enough to touch, and a button has no edge or shadow below it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const path of pages) {
    await page.goto('about:blank');
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button:not(.text), .button, select, input:not([type=radio], [type=checkbox])')].filter(node => node.offsetParent)
      .filter(node => node.getBoundingClientRect().height < (node.matches('.connect, .scope select') ? 38 : 44) || getComputedStyle(node).boxShadow.split('inset').length > 2).map(node => node.innerText || node.outerHTML.slice(0, 80)));
    expect(small, path).toEqual([]);
  }
});

test('words in drawings can be read: 12 pixels on a phone and 13 on a laptop, measured on the screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of [[390, 844], [360, 740], [1024, 768], [1470, 835]]) {
    await page.setViewportSize({ width, height });
    for (const path of [...pages, '/family?demo', 'joint']) {
      await page.goto('about:blank');
      await page.goto(path === 'joint' ? '/#activity' : path);
      if (path === 'joint') { await page.getByLabel('Programme', { exact: true }).selectOption({ label: 'Joint programme, 14 families' }); await expect(page.locator('.hidden-list')).toBeVisible(); }
      if (path === '/gifts') await expect(page.locator('.slips .blank').first()).toBeVisible();
      if (path === '/family?demo') await expect(page.locator('.pile')).toBeVisible({ timeout: 60_000 });
      const small = await page.evaluate(least => [...document.querySelectorAll<SVGTextElement>('svg text')].filter(node => node.checkVisibility()).map(node => {
        const { b, d } = node.getScreenCTM()!; return { text: node.textContent, size: parseFloat(getComputedStyle(node).fontSize) * Math.hypot(b, d) };
      }).filter(({ size }) => size < least), width < 600 ? 12 : 13);
      expect(small, `${path} at ${width}`).toEqual([]);
    }
  }
});

test('words stay readable in every moment while the mouse enters and leaves', async ({ context }) => {
  await Promise.all(pages.map(async path => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path);
    await expect(page).toHaveTitle(/AEGIS/);
    await page.waitForTimeout(2_500);
    const parts = page.locator('main, footer, header').locator('a, button, select, summary, tbody tr').filter({ visible: true }), count = Math.min(await parts.count(), 34);
    await page.evaluate(() => {
      const channel = (v: number) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
      const read = (text: string) => { const [r, g, b, a = 1] = (text.match(/[\d.]+/g) ?? []).map(Number); return { light: .2126 * channel(r) + .7152 * channel(g) + .0722 * channel(b), a }; };
      const ground = (node: Element | null): number => { for (; node; node = node.parentElement) { const { light, a } = read(getComputedStyle(node).backgroundColor); if (a > .5) return light; } return 1; };
      (window as any).contrast = (node: Element) => Math.min(...[node, ...node.querySelectorAll('*')].filter(part => !part.closest('svg') && [...part.childNodes].some(child => child.nodeType === 3 && child.textContent!.trim())).map(part => {
        const a = read(getComputedStyle(part).color).light, b = ground(part); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      }));
    });
    /** The contrast at the start, at the end, and the lowest one between them. */
    const watch = (index: number) => parts.nth(index).evaluate(node => new Promise<number[]>(done => {
      const seen: number[] = [(window as any).contrast(node)], start = performance.now();
      const look = () => { seen.push((window as any).contrast(node)); if (performance.now() - start < 260) requestAnimationFrame(look); else done(seen); };
      requestAnimationFrame(look);
    }));
    for (let i = 0; i < count; i++) {
      const part = parts.nth(i);
      // On Home the header is there only after the story.
      if (path === '/' && await part.evaluate(node => !!node.closest('header'))) await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }));
      else await part.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(part).toBeInViewport();
      for (const act of [() => part.hover({ force: true }), () => page.mouse.move(1, 1)]) {
        const [seen] = await Promise.all([watch(i), act()]), ends = Math.min(seen[0], seen.at(-1)!);
        expect(Math.min(...seen), `${path}: ${await part.innerText().catch(() => '')} between ${seen[0].toFixed(1)} and ${seen.at(-1)!.toFixed(1)}`).toBeGreaterThan(Math.min(ends, 4.5) - .15);
      }
    }
    await page.close();
  }));
});

test('the till shows every digit of a long amount', async ({ page }) => {
  for (const [width, height] of [[1470, 835], [1024, 768], [390, 844], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/shop');
    await page.getByRole('button', { name: /^View as/ }).first().click();
    await page.getByLabel('Payment number').fill('999999999999999');
    await page.getByRole('button', { name: 'Check this payment' }).click();
    await expect(page.locator('.answer')).toBeVisible({ timeout: 30_000 });
    // The same elements as in till.tsx, with amounts that the local shops never get.
    for (const amount of ['UAH 250', 'UAH 12,300', 'UAH 123,000.75']) {
      const over = await page.locator('.answer').evaluate((node, amount) => {
        node.setAttribute('class', 'answer yes'); node.innerHTML = `<span>Payment 7: </span><strong style="--letters:${amount.length}">${amount}</strong><span> for your shop.</span>`;
        const range = document.createRange(); range.selectNodeContents(node.querySelector('strong')!);
        return range.getBoundingClientRect().right - node.getBoundingClientRect().right;
      }, amount);
      expect(over, `${amount} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
  expect(readFileSync('app/shop/till.tsx', 'utf8')).toContain("'--letters': amount.length");
});
