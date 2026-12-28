// Records films from the live scene in 4K, one exact frame at a time, so they are smooth on any computer.
//   node tools/record-opening.mjs          the opening walk and the still pictures, into public/
//   node tools/record-opening.mjs story    the whole story as one 4K film, ../shadowtrace-story-4k.mp4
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

// size: the picture drawn. films: [file, width, height, bits per second], all made from that same picture.
const record = async ({ size: [w, h], seconds, films, story = false, stills = [] }) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => console.error(e.message));
  await page.exposeFunction('save', (url, data, first) => {
    fs[first ? 'writeFileSync' : 'appendFileSync'](new URL(url), Buffer.from(data, 'base64'));
  });
  await page.goto('http://localhost:3000/?here');
  await page.waitForFunction('window.__story?.info().ready', null, { timeout: 60000 });
  await page.addScriptTag({ path: muxer });
  await page.evaluate(
    async ({ films, stills, seconds, story, WALK, FPS }) => {
      const canvas = document.querySelector('.stage canvas');
      const send = async (url, blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const part = 3 << 20;
        for (let at = 0; at < bytes.length; at += part) {
          let s = '';
          for (let i = at; i < Math.min(at + part, bytes.length); i += 32768)
            s += String.fromCharCode(...bytes.subarray(i, Math.min(i + 32768, at + part)));
          await save(url, btoa(s), at === 0);
        }
      };
      const makers = films.map(([url, width, height, bitrate]) => {
        const mux = new Mp4Muxer.Muxer({
          target: new Mp4Muxer.ArrayBufferTarget(),
          video: { codec: 'avc', width, height, frameRate: FPS },
          fastStart: 'in-memory',
        });
        const maker = { url, mux, picture: new OffscreenCanvas(width, height) };
        maker.encoder = new VideoEncoder({
          output: (c, x) => mux.addVideoChunk(c, x),
          error: (e) => (maker.error = e),
        });
        const codec = width * height > 2.3e6 ? 'avc1.640034' : 'avc1.64002a';
        maker.encoder.configure({ codec, width, height, bitrate, framerate: FPS, latencyMode: 'quality' });
        maker.pen = maker.picture.getContext('2d');
        maker.pen.imageSmoothingQuality = 'high';
        return maker;
      });
      const smooth = (x) => ((x = Math.min(Math.max(x, 0), 1)), x * x * (3 - 2 * x));
      const total = Math.round(seconds * FPS);
      let score = 0;
      for (let i = 0; i < total; i++) {
        const t = i / FPS;
        // the story: walk, then scroll through every scene at an even pace, then rest on the report
        const x = (t - WALK - 0.6) / (seconds - WALK - 4.6);
        const [p, k] = story ? __story.at(13.3 * (0.85 * Math.min(Math.max(x, 0), 1) + 0.15 * smooth(x))) : [0, 0];
        if (p > 2.6) score = Math.min(score + 1 / FPS / 2.2, 1);
        __story.still(p, t * 0.9, Math.min(t / WALK, 1), k, { x: 0, y: 0 }, score);
        // copy for every film first: the 3D picture is gone as soon as the page gets a pause
        for (const m of makers) m.pen.drawImage(canvas, 0, 0, m.picture.width, m.picture.height);
        for (const m of makers) {
          const time = { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) };
          const frame = new VideoFrame(m.picture, time);
          m.encoder.encode(frame, { keyFrame: i % 120 === 0 });
          frame.close();
          while (m.encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 3));
          if (m.error) throw m.error;
          if (!i && m.url.includes('/opening') && !m.url.includes('4k'))
            await send(
              m.url.replace('opening', 'poster').replace('.mp4', '.webp'),
              await m.picture.convertToBlob({ type: 'image/webp', quality: 0.85 }),
            );
        }
        if (i % 20 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      for (const m of makers) {
        await m.encoder.flush();
        m.mux.finalize();
        await send(m.url, new Blob([m.mux.target.buffer]));
      }
      for (const [url, width, height, ...moment] of stills) {
        __story.still(...moment);
        const picture = new OffscreenCanvas(width, height);
        const pen = picture.getContext('2d');
        const cut = (canvas.width - (canvas.height * width) / height) / 2;
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(canvas, cut, 0, canvas.width - cut * 2, canvas.height, 0, 0, width, height);
        await send(url, await picture.convertToBlob({ type: 'image/webp', quality: 0.85 }));
      }
    },
    { films, stills, seconds, story, WALK, FPS },
  );
  await page.close();
  for (const [url] of films) console.log(url.split('/').pop(), Math.round(fs.statSync(new URL(url)).size / 1024), 'KB');
};
const to = (name) => new URL(name, out).href;
if (process.argv[2] === 'story') {
  await record({
    size: [3840, 2160],
    seconds: 40,
    story: true,
    films: [[to('../../shadowtrace-story-4k.mp4'), 3840, 2160, 34e6]],
  });
} else {
  // Wider than any usual window: the page cuts the middle out, exactly like the live scene does.
  await record({
    size: [3840, 1746],
    seconds: WALK + 2.8,
    films: [
      [to('opening-4k.mp4'), 3840, 1746, 18e6], // for screens with more pixels than Full HD
      [to('opening.mp4'), 2112, 960, 6e6],
    ],
    stills: [[to('report.webp'), 2560, 1440, 3, 2, 1, 1]],
  });
  await record({
    size: [1440, 1920],
    seconds: WALK + 2.8,
    films: [[to('opening-tall.mp4'), 1080, 1440, 4e6]],
  });
}
await browser.close();
