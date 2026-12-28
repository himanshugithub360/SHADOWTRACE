// Records the opening walk and the still pictures from the live scene into public/.
// Needs the dev server running, plus: npm i --no-save playwright mp4-muxer (uses the installed Chrome).
import { chromium } from 'playwright';
import { createRequire } from 'module';
import fs from 'fs';

const WALK = 5.2; // seconds, also in src/main.js
const FPS = 60;
const muxer = createRequire(import.meta.url)
  .resolve('mp4-muxer')
  .replace(/mp4-muxer\.\w+$/, 'mp4-muxer.js');
const out = new URL('../public/', import.meta.url);
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const record = async ([name, w, h, bitrate]) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto('http://localhost:3000/?here');
  await page.waitForFunction('window.__story?.info().ready', null, { timeout: 30000 });
  await page.addScriptTag({ path: muxer });
  const { film, first } = await page.evaluate(
    async ({ w, h, bitrate, WALK, FPS }) => {
      const canvas = document.querySelector('.stage canvas');
      const text = async (blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let s = '';
        for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
        return btoa(s);
      };
      const mux = new Mp4Muxer.Muxer({
        target: new Mp4Muxer.ArrayBufferTarget(),
        video: { codec: 'avc', width: w, height: h, frameRate: FPS },
        fastStart: 'in-memory',
      });
      const encoder = new VideoEncoder({ output: (c, x) => mux.addVideoChunk(c, x), error: (e) => console.error(e) });
      encoder.configure({ codec: 'avc1.64002a', width: w, height: h, bitrate, framerate: FPS, latencyMode: 'quality' });
      const small = new OffscreenCanvas(w, h);
      const g = small.getContext('2d');
      let first;
      for (let i = 0; i < (WALK + 2.8) * FPS; i++) {
        const t = i / FPS;
        __story.still(0, t * 0.9, Math.min(t / WALK, 1), 0);
        g.drawImage(canvas, 0, 0, w, h);
        if (!i) first = await text(await small.convertToBlob({ type: 'image/webp', quality: 0.8 }));
        const frame = new VideoFrame(small, {
          timestamp: Math.round((i * 1e6) / FPS),
          duration: Math.round(1e6 / FPS),
        });
        encoder.encode(frame, { keyFrame: i % 120 === 0 });
        frame.close();
        while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 3));
      }
      await encoder.flush();
      mux.finalize();
      return { film: await text(new Blob([mux.target.buffer])), first };
    },
    { w, h, bitrate, WALK, FPS },
  );
  fs.writeFileSync(new URL(name + '.mp4', out), Buffer.from(film, 'base64'));
  fs.writeFileSync(new URL(name.replace('opening', 'poster') + '.webp', out), Buffer.from(first, 'base64'));
  console.log(name, Math.round((film.length * 0.75) / 1024), 'KB');
};
// Wider than any usual window: the page cuts the middle out, exactly like the live scene does.
await record(['opening', 1584, 720, 3.2e6]);
await record(['opening-tall', 720, 960, 2e6]);
await browser.close();
