// Loads the 3D scene and paints it. Runs in a worker where the browser allows it, so the page never waits for it.
import { createScene } from './scene.js';

const SHARPNESS = [1, 0.85, 0.72, 0.6, 0.5, 0.38];
const UHD = 3840; // the finished picture goes up to 4K wide
// two film frames of rest between pieces of work, so the opening film keeps moving
let hurried = false;
let rest;
const walkOver = new Promise((r) => (rest = r));
export { rest }; // the walk in the film has ended: heavy work won't show now
export const hurry = () => {
  hurried = true; // the visitor is already scrolling
  rest();
};
const pause = () => new Promise((r) => setTimeout(r, hurried ? 0 : 34));

export async function startPainter(canvas, { small, best = false, size, onStarted, onReady, onPaint }) {
  const view = await createScene(canvas, { small, onStarted });
  let step = 0;
  let next = null;
  let last = 0;
  let times = [];
  const fit = () => view.resize(size.w, size.h, Math.min(size.dpr, small ? 2 : 3, UHD / size.w), SHARPNESS[step]);

  // draw every scene once now, so nothing stalls while scrolling later
  view.resize(size.w, size.h, 0.25);
  await view.prepare(pause, walkOver);
  await walkOver;
  for (const [p, wk, k] of [
    [0, 0.3, 0],
    [1, 1, 0],
    [2, 1, 0.2],
    [2, 1, 0.5],
    [2, 1, 0.9],
    [3, 1, 1],
  ]) {
    view.draw(p, 1, wk, k);
    view.finish();
    await pause();
  }
  // choose the sharpness before anyone sees the picture, not while they watch
  fit();
  let cost = 0;
  // the start and the heaviest scenes: the slowest of them decides
  for (const [p, wk, k] of [
    [0, 0.3, 0],
    [1, 1, 0],
    [2, 1, 0.9],
    [3, 1, 1],
  ]) {
    let quickest = Infinity;
    for (let i = 0; i < 3; i++) {
      await pause();
      const start = performance.now();
      view.draw(p, 1 + i / 60, wk, k);
      view.finish();
      if (i) quickest = Math.min(quickest, performance.now() - start);
    }
    cost = Math.max(cost, quickest);
  }
  while (!best && step < SHARPNESS.length - 1 && 6 + (cost - 6) * SHARPNESS[step] ** 2 > 19) step++;
  fit();
  onReady({ cost: Math.round(cost), step });

  const watch = (ms) => {
    if (ms > 250) return void (times = []); // the tab was asleep
    times.push(ms);
    if (times.length < 40) return;
    const typical = times.sort((a, b) => a - b)[20];
    times = [];
    if (!best && typical > 24 && step < SHARPNESS.length - 1) {
      step++;
      fit();
    }
  };
  const loop = (now) => {
    requestAnimationFrame(loop);
    if (!next) return void (last = 0);
    if (last) watch(now - last);
    last = now;
    view.draw(...next);
    next = null;
    onPaint();
  };
  requestAnimationFrame(loop);

  return {
    view,
    draw: (...moment) => (next = moment),
    resize: (to) => {
      if (to.w === size.w && to.h === size.h && to.dpr === size.dpr) return; // rebuilding the picture takes a moment
      size = to;
      fit();
    },
  };
}
