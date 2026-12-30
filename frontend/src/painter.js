// Loads the 3D scene and paints it. Runs in a worker where the browser allows it, so the page never waits for it.
import { createScene } from './scene.js';

// [part of the finished picture's pixels per side, extra samples for smooth edges, measured weight], best first
const LEVELS = [[1, 4, 37], [1, 2, 34], [1, 0, 24], [0.85, 0, 19], [0.72, 0, 15], [0.6, 0, 12], [0.5, 0, 10]]; // prettier-ignore
const FLOOR = 0.72; // softer than this only when the scene really stutters
// milliseconds the graphics card may take: a scroll must run smoothly, a resting scene should be sharp
const MOVING = 16;
const RESTING = 22;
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
  const levels = small ? LEVELS.filter(([, extra]) => !extra) : LEVELS;
  let step = levels.findIndex(([sharp, extra]) => sharp === 1 && !extra);
  const floor = levels.findIndex(([sharp]) => sharp === FLOOR);
  let unit = 1; // how fast this graphics card is: its milliseconds per weight
  let moved = 0; // when the scene last moved with the scroll
  let place = '';
  let spare = 0;
  let ceiling = 0; // sharper levels than this made the picture stutter a moment ago
  let lifted = 0; // when they may be tried again
  let wait = 15000;
  let next = null;
  let last = 0;
  let times = [];
  const fit = () =>
    view.resize(size.w, size.h, Math.min(size.dpr, small ? 2 : 3, UHD / size.w), levels[step][0], levels[step][1]);
  const choose = (resting) => {
    if (best) return 0;
    // extra samples are a luxury: only for cards that can afford them in a scroll too
    const fits = (ms) => levels.findIndex(([, extra, weight], i) => i >= ceiling && weight * unit <= (extra ? MOVING : ms)); // prettier-ignore
    let to = fits(resting ? RESTING : MOVING);
    if (to < 0 || to > floor) to = levels[floor][2] * unit < 34 ? floor : fits(34) < 0 ? levels.length - 1 : fits(34);
    return to;
  };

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
  // Loading makes this test look slower than the scene really is. The live picture corrects it.
  unit = Math.min(Math.max(cost - 6, 1) / levels[step][2], 2.2);
  step = choose(true);
  fit();
  onReady({ cost: Math.round(cost), step });

  const costs = [];
  let paid = -1; // the level the stopwatch is running for
  let changed = 0;
  const watch = (ms, now) => {
    if (ms > 250) return void (times = []); // the tab was asleep
    const took = view.took(); // the graphics card's own clock, where the browser shares it
    if (now > lifted) ceiling = 0;
    if (took && paid === step) {
      costs.push(took / levels[step][2]);
      if (costs.length > 24) costs.shift();
      if (costs.length > 4) unit = [...costs].sort((a, b) => a - b)[Math.floor(costs.length * 0.75)];
    }
    times.push(ms);
    if (times.length >= 40) {
      times.sort((a, b) => a - b);
      const typical = times[20];
      const uneven = times[36] > typical * 1.6; // one frame in ten comes late
      times = [];
      if (uneven && now - changed > 1500 && step < floor) {
        ceiling = step + 1;
        lifted = now + (wait *= 2); // try again, but less and less often
      }
      if (took !== null) return;
      if (typical > 30) [unit, spare] = [unit * 1.25, -8];
      else if (typical < 18 && ++spare > 3) [unit, spare] = [unit * 0.85, 0];
    }
    const to = choose(now - moved > 350);
    // going sharper needs a little room, so it doesn't switch back and forth
    if (to > step || (to < step && now - changed > 900 && levels[to][2] * unit < RESTING * 0.94)) {
      step = to;
      changed = now;
      paid = -1; // a time measured before the change says nothing about this level
      times = [];
      fit();
    }
  };
  const loop = (now) => {
    requestAnimationFrame(loop);
    if (!next) return void (last = 0);
    const at = `${next[0]}/${next[2]}/${next[3]}`;
    if (at !== place) moved = now;
    place = at;
    if (last) watch(now - last, now);
    last = now;
    if (view.timed(...next)) paid = step;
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
