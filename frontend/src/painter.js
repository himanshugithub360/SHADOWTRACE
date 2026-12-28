// Loads the 3D scene and paints it. Runs in a worker where the browser allows it, so the page never waits for it.
import { createScene } from './scene.js';

const SHARPNESS = [1, 0.8, 0.65, 0.5];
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

export async function startPainter(canvas, { small, size, onStarted, onReady, onPaint }) {
  const view = await createScene(canvas, { small, onStarted });
  let step = 0;
  let next = null;
  let last = 0;
  let times = [];
  const fit = () => view.resize(size.w, size.h, Math.min(size.dpr, small ? 1.5 : 1.75) * SHARPNESS[step]);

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
    // prettier-ignore
    view.draw(p, 1, wk, k);
    view.finish();
    await pause();
  }
  // choose the sharpness before anyone sees the picture, not while they watch
  fit();
  view.draw(0, 1, 0.3, 0);
  view.finish();
  let cost = Infinity;
  for (let i = 0; i < 4; i++) {
    await pause();
    const start = performance.now();
    view.draw(0, 1 + i / 60, 0.3, 0);
    view.finish();
    cost = Math.min(cost, performance.now() - start);
  }
  while (step < SHARPNESS.length - 1 && 6 + (cost - 6) * SHARPNESS[step] ** 2 > 19) step++;
  fit();
  onReady({ cost: Math.round(cost), step });

  const watch = (ms) => {
    if (ms > 250) return void (times = []); // the tab was asleep
    times.push(ms);
    if (times.length < 40) return;
    const typical = times.sort((a, b) => a - b)[20];
    times = [];
    if (typical > 24 && step < SHARPNESS.length - 1) {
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
