import '@fontsource-variable/instrument-sans';
import 'lenis/dist/lenis.css';
import './style.css';
import Lenis from 'lenis';
import { setUpCompare } from './compare.js';
import { setUpEvidence } from './evidence.js';
import { setUpFrame } from './frame.js';
import { setUpSell } from './sell.js';
import { setUpTells } from './tells.js';
import { setUpUpload } from './upload.js';

const story = document.querySelector('.story');
const stage = document.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const film = stage.querySelector('video');
const scenes = [...stage.querySelectorAll('[data-scene]')];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x) => Math.min(Math.max(x, 0), 1);
const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));

// ---- scroll to story. Each row: [screens scrolled, value]. Flat parts are where people read.
const SCENE = [[0.35, 0], [1.5, 1], [2.4, 1], [3.5, 2], [11.8, 2], [12.8, 3]]; // prettier-ignore
const DETAIL = [[3.5, 0], [5.7, 0.33], [6.3, 0.362], [7.4, 0.53], [8, 0.565], [9, 0.75], [9.4, 0.79], [9.9, 0.85], [10.3, 0.872], [10.9, 0.925], [11.8, 1]]; // prettier-ignore
const LENGTH = 13.5;
story.style.height = `${(LENGTH + 1) * 100}svh`;

// Smooth curve through the rows that never overshoots, so the camera doesn't jerk at a row.
const curve = (rows) => {
  const n = rows.length;
  const slope = rows.slice(1).map((b, i) => (b[1] - rows[i][1]) / (b[0] - rows[i][0]));
  const m = rows.map((_, i) => {
    if (i === 0 || i === n - 1 || slope[i - 1] * slope[i] <= 0) return 0;
    return (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i]);
  });
  return (x) => {
    if (x <= rows[0][0]) return rows[0][1];
    if (x >= rows[n - 1][0]) return rows[n - 1][1];
    let i = 0;
    while (x > rows[i + 1][0]) i++;
    const h = rows[i + 1][0] - rows[i][0];
    const t = (x - rows[i][0]) / h;
    return (
      (2 * t ** 3 - 3 * t * t + 1) * rows[i][1] +
      (t ** 3 - 2 * t * t + t) * h * m[i] +
      (3 * t * t - 2 * t ** 3) * rows[i + 1][1] +
      (t ** 3 - t * t) * h * m[i + 1]
    );
  };
};
const sceneAt = curve(SCENE);
const detailAt = curve(DETAIL);

const near = (p, scene) => clamp(1 - Math.abs(p - scene) * 3.2);
const TEXT = {
  street: (p) => near(p, 0),
  clues: (p) => near(p, 1),
  clock: (p, k) => near(p, 2) * (p > 2 ? 0 : 1 - smooth((k - 0.375) * 22)),
  mood: (p, k) => near(p, 2) * smooth((k - 0.43) * 22) * (1 - smooth((k - 0.61) * 22)),
  people: (p, k) => near(p, 2) * smooth((k - 0.69) * 22),
  report: (p) => near(p, 3),
};
const shade = stage.querySelector('.shade');
const showText = (p, k) => {
  let most = 0;
  for (const el of scenes) {
    const o = TEXT[el.dataset.scene](p, k);
    most = Math.max(most, o);
    if (el.shown === o) continue;
    el.shown = o;
    el.style.opacity = o;
    if (!calm.matches) el.style.transform = `translateY(${((1 - o) * 28).toFixed(1)}px)`;
    // hidden scenes must not catch clicks or keyboard focus
    el.style.visibility = o < 0.02 ? 'hidden' : 'visible';
  }
  if (shade.shown !== most) shade.style.opacity = shade.shown = most;
};

// ---- scrolling
const lenis = new Lenis({ autoRaf: false, anchors: true, stopInertiaOnNavigate: true });
const openUpload = setUpUpload({ onOpen: () => lenis.stop(), onClose: () => lenis.start() });
if (location.hash === '#upload') {
  history.replaceState(null, '', '/'); // came from the report for a new chat
  openUpload();
}
// screens scrolled at which each scene is at its best
const BEST = { clock: 5, mood: 7.4, report: 13.2 };
const jump = (scene) => lenis.scrollTo(storyTop + BEST[scene] * size.h, { duration: 1.6 });
setUpCompare();
setUpFrame({ lenis, jump });
setUpSell({ lenis, openUpload, openTell: setUpTells({ lenis }) });
setUpEvidence();
let size = { w: 1, h: 1 };
let storyTop = 0;
const goal = () => Math.min(Math.max((window.scrollY - storyTop) / size.h, 0), LENGTH);
let s = 0;
let painted = '';
let hurry = () => {}; // load at full speed
let rest = () => {}; // the walk is over: heavy loading won't disturb it now
let painter = null; // set once the 3D scene is ready
let live = false; // the 3D picture has taken over from the film
let inView = true;
new IntersectionObserver(([e]) => (inView = e.isIntersecting)).observe(stage);

const small = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const applySize = () => {
  size = { w: stage.clientWidth || 1, h: stage.clientHeight || 1, dpr: devicePixelRatio };
  storyTop = story.getBoundingClientRect().top + window.scrollY;
  painter?.resize(size);
  painted = '';
};

// ---- the app names in the headline take turns while it is on screen
const turns = [...stage.querySelectorAll('.turn span')];
let turn = 0;
if (!calm.matches)
  setInterval(() => {
    if (s > 0.4 || document.hidden) return;
    turns.forEach((el, i) => el.classList.toggle('off', i === turn));
    turn = (turn + 1) % turns.length;
    turns.forEach((el, i) => el.classList.toggle('on', i === turn));
  }, 2200);

// ---- the torch follows the mouse in the first two scenes
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  pointer.tx = e.clientX / innerWidth - 0.5;
  pointer.ty = 0.5 - e.clientY / innerHeight;
});

const WALK = 5.2; // seconds, also in tools/record-opening.mjs
let walk = 0;
let last = 0;
let seconds = 0;
let score = 0; // the report's number counts up once it is on screen
const paint = (dt) => {
  const p = sceneAt(s);
  const k = detailAt(s);
  showText(p, k);
  if (!painter && (s > 0.02 || !film.src)) hurry();
  if (!painter && film.currentTime > WALK) rest();
  if (!painter || !inView) return;
  if (!live) {
    // Wait for the walk in the film to end, unless the visitor scrolls on or the film can't play.
    const playing = !film.paused && !film.ended && film.readyState > 2;
    if (playing && film.currentTime < WALK + 0.2 && s < 0.02) return;
    live = true;
    seconds = film.currentTime;
    walk = seconds / WALK;
  }
  if (calm.matches) {
    // no travelling camera: cut between the resting picture of each scene
    const rest = [[0, 0], [1, 0], [2, 0.35], [2, 0.55], [2, 1], [3, 1]]; // prettier-ignore
    const i = scenes.reduce((best, el, n) => ((el.shown ?? 0) > (scenes[best].shown ?? 0) ? n : best), 0);
    if ((scenes[i].shown ?? 0) < 0.02 && painted) return;
    const now = `${i}/${size.w}/${size.h}`;
    if (now === painted) return;
    painted = now;
    painter.draw(rest[i][0], 2, 1, rest[i][1]);
    return;
  }
  walk = Math.min(Math.max(walk + dt / 1000 / WALK, s * 1.6), 1);
  seconds += Math.min(dt, 100) / 1000;
  const ease = 1 - Math.exp(-dt / 160);
  pointer.x += (pointer.tx - pointer.x) * ease;
  pointer.y += (pointer.ty - pointer.y) * ease;
  if (p > 2.6) score = Math.min(score + dt / 2200, 1);
  else if (p < 2.3) score = 0;
  painter.draw(p, seconds * 0.9, walk, k, pointer, score);
};

const tick = (now) => {
  requestAnimationFrame(tick);
  const dt = last ? now - last : 16;
  last = now;
  lenis.raf(now);
  const to = goal();
  s = calm.matches ? to : s + (to - s) * (1 - Math.exp(-dt / 90));
  if (Math.abs(to - s) < 0.0004) s = to;
  paint(dt);
};

new ResizeObserver(applySize).observe(stage);
applySize();
s = goal();
requestAnimationFrame(tick);

// ---- the opening film plays while the 3D scene loads behind it
let filmStarted = false;
const startFilm = () => {
  if (filmStarted || !film.src || live) return;
  filmStarted = true;
  film.play().catch(() => hurry()); // not allowed: the 3D scene starts from the first step instead
};
if (!calm.matches && !navigator.connection?.saveData && goal() < 0.3) {
  const tall = matchMedia('(max-aspect-ratio: 1/1)').matches;
  const pixels = size.w * devicePixelRatio;
  film.src = tall ? '/opening-tall.mp4' : pixels > 2200 ? '/opening-4k.mp4' : '/opening.mp4';
  setTimeout(startFilm, 2500); // never wait longer than this for the graphics card
}
const onReady = (made) => {
  painter = made;
  painter.resize(size);
};
const onPaint = () => {
  if (stage.classList.contains('ready')) return;
  stage.classList.add('ready');
  setTimeout(() => film.remove(), 1200);
};
const onError = (error) => {
  console.warn('3D scene unavailable:', error);
  startFilm(); // the film and its last picture stay
};

const here = import.meta.env.DEV && location.search === '?here'; // for tools/record-opening.mjs
if (canvas.transferControlToOffscreen && !here) {
  const worker = new Worker(new URL('./painter.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.ready) {
      onReady({
        info: data.ready,
        draw: (...moment) => worker.postMessage({ moment }),
        resize: (to) => worker.postMessage({ size: to }),
      });
    } else if (data.started) startFilm();
    else if (data.painted) onPaint();
    else if (data.error) onError(data.error);
  };
  hurry = () => {
    worker.postMessage({ hurry: true });
    hurry = () => {};
  };
  rest = () => {
    worker.postMessage({ rest: true });
    rest = () => {};
  };
  worker.onerror = (e) => onError(e.message);
  const surface = canvas.transferControlToOffscreen();
  worker.postMessage({ canvas: surface, options: { small, size } }, [surface]);
} else {
  import('./painter.js')
    .then((m) => (m.hurry(), m))
    .then((m) => m.startPainter(canvas, { small, best: here, size, onStarted: startFilm, onReady: () => {}, onPaint }))
    .then(onReady)
    .catch(onError);
}

if (import.meta.env.DEV) {
  window.__story = {
    jump: (x) => {
      lenis.scrollTo(storyTop + x * size.h, { immediate: true, force: true });
      s = x;
    },
    still: (...moment) => {
      inView = false;
      painter.view.draw(...moment);
    },
    at: (x) => [sceneAt(x), detailAt(x)],
    info: () => ({ s, walk, live, ready: !!painter, ...painter?.info }),
  };
}
