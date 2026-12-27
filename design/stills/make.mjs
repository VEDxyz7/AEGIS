// Makes the still pictures of the home page from the same code as the moving scene. They are for less motion and for browsers without WebGL.
// Also the picture for shared links and the icon for iPhones.
//   cd web && node ../design/stills/make.mjs
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../../web/', import.meta.url)), need = createRequire(`${web}package.json`);
const ts = need('typescript'), { chromium } = need('@playwright/test');
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/three/three.module.js"}}</script><style>
@font-face{font-family:Sans;font-weight:100 900;src:url(/app/fonts/hanken-grotesk-latin-wght-normal.woff2)}</style>`;
const server = createServer((request, response) => {
  const path = request.url.split('?')[0];
  try {
    if (path === '/') { response.setHeader('content-type', 'text/html'); response.end(page); return; }
    if (path.startsWith('/three/')) { response.setHeader('content-type', 'text/javascript'); response.end(readFileSync(`${web}node_modules/three/build/${path.slice(7)}`)); return; }
    if (path.endsWith('.woff2')) { response.end(readFileSync(web + path.slice(1))); return; }
    if (path.endsWith('.svg')) { response.setHeader('content-type', 'image/svg+xml'); response.end(readFileSync(`${web}public${path}`)); return; }
    const file = ['.ts', '.tsx'].map(end => web + path.slice(1) + end).find(name => { try { readFileSync(name); return true; } catch { return false; } });
    let text = readFileSync(file, 'utf8');
    // Blocks only, on nothing, except for the picture of a shared link:
    //  the page's own paper shows behind them.
    text = text.replace('alpha: false, stencil', 'alpha: true, preserveDrawingBuffer: true, stencil');
    if (!request.url.endsWith('?room')) text = text.replace('scene.add(backdrop, mesh)', 'renderer.setClearColor(0, 0); scene.add(mesh)');
    response.setHeader('content-type', 'text/javascript');
    response.end(ts.transpileModule(text, { compilerOptions: { module: 'esnext', target: 'es2022', jsx: 'react-jsx' } }).outputText.replace(/from ["']react\/jsx-runtime["']/, 'from "data:text/javascript,export const jsx=()=>{},jsxs=jsx"'));
  } catch { response.statusCode = 404; response.end(); }
}).listen(0, '127.0.0.1');
await new Promise(ready => server.once('listening', ready));
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const tab = await browser.newPage();
  tab.on('pageerror', error => { throw error; });
  await tab.goto(`http://127.0.0.1:${server.address().port}/`);
  const made = await tab.evaluate(async () => {
    const { createSculpture } = await import('/app/home/sculpture'), { createBanknote, noteScale } = await import('/app/home/banknote'), { viewAt } = await import('/app/home/timeline');
    const pictures = {};
    /** Draws on a large screen, then keeps only the part with something on it, around the middle. */
    const keep = (name, source, width, height, x, y, quality = .9) => {
      const out = document.createElement('canvas'); out.width = width; out.height = height;
      out.getContext('2d').drawImage(source, x, y, width, height, 0, 0, width, height);
      pictures[name] = out.toDataURL('image/webp', quality);
    };
    const mark = new Image(); mark.src = '/brand/aegis-mark.svg'; await mark.decode();
    const shapes = [...new DOMParser().parseFromString(await (await fetch(mark.src)).text(), 'image/svg+xml').querySelectorAll('polygon')].map(p => ({ colour: p.getAttribute('fill'), points: p.getAttribute('points').split(/[\s,]+/).map(Number) }));
    const W = 1600, H = 1000, canvas = document.createElement('canvas'), scene = await createSculpture(canvas, shapes, 48);
    scene.resize(W, H, 1);
    scene.draw(0, 1); keep('cloud', canvas, 1440, 760, 80, viewAt(0, W, H).y - 380, .8);
    // The same picture for phones, small enough for a slow connection.
    const small = document.createElement('canvas'), brush = small.getContext('2d'); small.width = 900; small.height = 475; brush.imageSmoothingQuality = 'high';
    brush.drawImage(canvas, 80, viewAt(0, W, H).y - 380, 1440, 760, 0, 0, 900, 475); pictures['cloud-small'] = small.toDataURL('image/webp', .72);
    scene.draw(.2, 1); keep('many', canvas, 1320, 440, 140, H * .4555 - 220);
    scene.draw(.51, 1); keep('one', canvas, 1320, 440, 140, H * .4555 - 220);
    scene.dispose();
    await Promise.all([document.fonts.load('600 72px Sans'), document.fonts.load('500 16px Sans')]);
    const note = await createBanknote('Sans', mark), paper = document.createElement('canvas');
    paper.width = 2000; paper.height = 1400;
    const scale = noteScale(2000, 1400) * 1.04, w = Math.round(660 * scale), h = Math.round(320 * scale);
    for (const [name, side] of [['note-agency', 0], ['note-family', 1]]) { note.draw(paper.getContext('2d'), 2000, 1400, 1, side); keep(name, paper, w, h, 1000 - w / 2, 700 - h / 2); }
    // The first screen in small: the cloud in its room, the heading, and the logo as everywhere else.
    const { createSculpture: withRoom } = await import('/app/home/sculpture?room'), big = document.createElement('canvas'), room = await withRoom(big, shapes, 48);
    room.resize(1500, 1000, 1.6); room.draw(0, 1);
    const share = document.createElement('canvas'), pen = share.getContext('2d'); share.width = 1200; share.height = 630; pen.imageSmoothingQuality = 'high';
    pen.drawImage(big, 130 * 1.6, 228 * 1.6, 1200 * 1.6, 630 * 1.6, 0, 0, 1200, 630); room.dispose();
    await document.fonts.load('600 92px Sans');
    pen.fillStyle = '#141522'; pen.textBaseline = 'alphabetic'; pen.font = '600 92px Sans'; pen.letterSpacing = '-3.7px'; pen.fillText('One shared limit.', 48, 498); pen.fillText('No shared records.', 48, 586);
    pen.drawImage(mark, 1010, 546, 46, 46); pen.font = '600 27px Sans'; pen.letterSpacing = '-.54px'; pen.fillText('AEGIS', 1071, 579);
    pictures['share.jpg'] = share.toDataURL('image/jpeg', .92);
    const icon = document.createElement('canvas'), stamp = icon.getContext('2d'); icon.width = icon.height = 180; stamp.imageSmoothingQuality = 'high'; stamp.fillStyle = '#fef5e7'; stamp.fillRect(0, 0, 180, 180); stamp.drawImage(mark, 24, 24, 132, 132);
    pictures['apple-icon.png'] = icon.toDataURL('image/png');
    return pictures;
  });
  mkdirSync(`${web}public/home`, { recursive: true });
  for (const [name, data] of Object.entries(made)) { const bytes = Buffer.from(data.split(',')[1], 'base64'); writeFileSync(name.includes('.') ? `${web}public/brand/${name}` : `${web}public/home/${name}.webp`, bytes); console.log(name, `${Math.round(bytes.length / 1024)} KB`); }
} finally { await browser.close(); server.close(); }
