import { expect, test } from '@playwright/test';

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
