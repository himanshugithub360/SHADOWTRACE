// Draws every phone screen in tools/screens.html into public/screens.
// Needs: npm i --no-save playwright (uses the installed Chrome) and an internet connection for the fonts.
import { chromium } from 'playwright';
import fs from 'fs';

const source = new URL('./screens.html', import.meta.url).href;
const out = new URL('../public/screens/', import.meta.url);
const SCALE = { k1: 3, k2: 3, k3: 3, inbox: 2, call: 2, voice: 2, typing: 2, secret: 2, who: 2 }; // the rest: 3
const browser = await chromium.launch({ channel: 'chrome' });
const start = await browser.newPage();
await start.goto(source + '#chat');
const names = await start.evaluate('names');
for (const name of names) {
  const card = name.startsWith('k');
  const page = await browser.newPage({
    viewport: card ? { width: 680, height: 330 } : { width: 390, height: 806 },
    deviceScaleFactor: SCALE[name] ?? 3,
  });
  await page.goto(source + '#' + name);
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ omitBackground: card });
  const webp = await start.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
    const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
    canvas.getContext('2d').drawImage(picture, 0, 0);
    return canvas.toDataURL('image/webp', 0.9).split(',')[1];
  }, png.toString('base64'));
  fs.writeFileSync(new URL(name + '.webp', out), Buffer.from(webp, 'base64'));
  await page.close();
}
await browser.close();
