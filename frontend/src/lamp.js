// The lamp above the report: pull it and the light goes on or off. It hangs on a cord, swings when it is
// touched, and the page follows its beam while the light changes.
import './lamp.css';
import { h } from './api.js';

const KEY = 'shadowtrace-light';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const html = document.documentElement;
const dark = () => html.dataset.light === 'off';
const keep = (value) => {
  try {
    if (value) localStorage.setItem(KEY, value);
    return localStorage.getItem(KEY);
  } catch {
    return null; // storage is blocked: the light is chosen anew next time
  }
};

const DRAWING = `<svg viewBox="0 0 60 84" aria-hidden="true">
  <path class="l-cord" fill="none" stroke-width="2"/>
  <defs>
    <linearGradient id="l-air" gradientUnits="userSpaceOnUse" x1="0" y1="17" x2="0" y2="760">
      <stop offset="0" stop-color="#fff6dc" stop-opacity=".3"/>
      <stop offset="1" stop-color="#fff6dc" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <g class="l-lamp">
    <g class="l-beam" fill="url(#l-air)">
      <path d="M-6 17h12l230 743h-472z"/><path d="M-6 17h12l175 743h-362z"/><path d="M-6 17h12l110 743h-232z"/>
    </g>
    <circle class="l-halo" cy="17" r="30"/>
    <circle class="l-bulb" cy="17" r="7.5"/>
    <path class="l-shade" d="M-4-5h8v5c7 1.5 13 7 14 16h-36c1-9 7-14.5 14-16z"/>
    <path class="l-rim" d="M-18 16h36" stroke-width="2.5" stroke-linecap="round"/>
  </g>
</svg>`;

const TRACES = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2.5c2.2 0 3.4 2 3.2 4.6-.2 2.3-1 3.9-1.2 5.4H5.9C5.5 10.8 4.6 9 4.6 6.8 4.6 4.3 5.9 2.5 8 2.5zM6 14h4c.2 2-.5 3.3-2 3.3S5.8 16 6 14z" fill="currentColor"/></svg>`; // prettier-ignore

export function lamp(root) {
  const says = h('span', { class: 'l-says' });
  const button = h('button', { class: 'l-pull', type: 'button' });
  button.innerHTML = DRAWING;
  button.append(says);
  root.replaceChildren(button);
  const cord = button.querySelector('.l-cord');
  const body = button.querySelector('.l-lamp');

  const name = () => {
    const text = dark() ? 'Pull for light' : 'Pull for dark';
    says.textContent = text;
    button.setAttribute('aria-label', dark() ? 'Turn the light on' : 'Turn the light off');
    document.querySelector('meta[name=theme-color]').content = dark() ? '#0e131b' : '#dfe4eb';
  };

  // ---- the cord: a weight on a spring, soft to the sides and stiff downwards
  const TOP = 30; // where the cord comes out of the edge of the window
  const rest = () => (matchMedia('(max-width: 760px)').matches ? 26 : 36);
  let [x, y, vx, vy] = [0, rest(), 0, 0];
  let held = null;
  let running = 0;
  let last = 0;
  const angle = () => (Math.atan2(-x, y) * 180) / Math.PI;
  const draw = () => {
    const slack = Math.max(rest() - Math.hypot(x, y), 0);
    cord.setAttribute('d', `M${TOP} -4Q${TOP + x / 2 + slack} ${y / 2} ${TOP + x} ${y - 4}`);
    body.setAttribute('transform', `translate(${TOP + x} ${y}) rotate(${angle()})`);
    if (beam) aim();
  };
  const step = (dt) => {
    if (held) return;
    vx += (-46 * x - 1.7 * vx) * dt;
    vy += (-420 * (y - rest()) - 15 * vy) * dt;
    x += vx * dt;
    y += vy * dt;
  };
  const frame = (t) => {
    const dt = Math.min((t - last) / 1000, 0.05);
    last = t;
    for (let i = 0; i < 4; i++) step(dt / 4);
    beam?.(t);
    draw();
    const quiet = !held && !beam && Math.abs(x) + Math.abs(y - rest()) < 0.2 && Math.abs(vx) + Math.abs(vy) < 2;
    if (quiet) {
      [x, y, vx, vy] = [0, rest(), 0, 0];
      draw();
    }
    running = quiet ? 0 : requestAnimationFrame(frame);
  };
  const wake = () => {
    if (running || calm.matches) return;
    last = performance.now();
    running = requestAnimationFrame(frame);
  };

  // ---- the light: first a beam that swings with the lamp, then the whole room
  let beam = null; // sets the width of the beam while the light changes
  const aim = () => html.style.setProperty('--turn', `${angle().toFixed(2)}deg`);
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
  const part = (t, from, to) => Math.min(Math.max((t - from) / (to - from), 0), 1);
  const LONG = 2100;
  async function change() {
    if (beam) return;
    const off = !dark();
    const swap = () => {
      if (off) html.dataset.light = 'off';
      else delete html.dataset.light;
      keep(off ? 'off' : 'on');
      name();
    };
    if (calm.matches || !document.startViewTransition) return swap();
    const box = button.getBoundingClientRect();
    html.style.setProperty('--lx', `${box.left + TOP * (box.width / 60)}px`);
    html.style.setProperty('--ly', `${rest() + 14}px`);
    html.dataset.turning = off ? 'off' : 'on';
    let begin = 0;
    beam = (t) => {
      if (!begin) return;
      const p = Math.min((t - begin) / LONG, 1);
      // the beam opens to 180 degrees on both sides: that is the whole room
      const wide = off ? 1 - ease(part(p, 0, 0.38)) : ease(part(p, 0.55, 1));
      const narrow = off ? 1 - part(p, 0.8, 1) * 0.4 : 0.4 + 0.6 * part(p, 0, 0.2);
      const flicker = off ? p > 0.76 && [0.35, 0.9, 0.2, 0.7, 0][Math.floor(part(p, 0.76, 1) * 4.99)] : p < 0.12 && [0.5, 0, 0.8][Math.floor(p * 24.9)]; // prettier-ignore
      html.style.setProperty('--spread', `${(20 * narrow + 176 * wide).toFixed(2)}deg`);
      html.style.setProperty('--lit', flicker === false ? 1 : flicker);
      html.style.setProperty('--air', (flicker === false ? 1 : flicker) * Math.max(1 - wide * 6, 0));
    };
    html.style.setProperty('--spread', off ? '196deg' : '8deg');
    html.style.setProperty('--lit', off ? 1 : 0);
    aim();
    wake();
    const turning = document.startViewTransition(swap);
    try {
      await turning.ready;
      begin = performance.now();
      vx += (x > 0 ? -1 : 1) * 330;
      wake();
      await turning.finished;
    } catch {
      // the browser skipped the show, the light has changed all the same
    } finally {
      beam = null;
      delete html.dataset.turning;
      for (const v of ['--turn', '--spread', '--lit', '--air', '--lx', '--ly']) html.style.removeProperty(v);
    }
  }

  // ---- pulling
  let moved = false;
  button.addEventListener('pointerdown', (e) => {
    if (e.button || beam) return;
    held = [e.clientX - x, e.clientY - y];
    moved = false;
    button.classList.add('held');
    button.setPointerCapture(e.pointerId);
    wake();
  });
  button.addEventListener('pointermove', (e) => {
    if (!held) {
      if (e.pointerType === 'mouse') vx += Math.max(Math.min(e.movementX * 5, 40), -40); // brushing past
      return wake();
    }
    const [dx, dy] = [e.clientX - held[0], e.clientY - held[1] - rest()];
    if (Math.hypot(dx, dy) > 4) moved = true;
    const far = Math.hypot(dx, dy) || 1;
    const give = 95 * (1 - Math.exp(-far / 95)); // the cord gives less and less
    x = (dx / far) * give;
    y = Math.max(rest() + (dy / far) * give, 8);
    vx = vy = 0;
  });
  const letGo = (done) => () => {
    if (!held) return;
    held = null;
    button.classList.remove('held');
    if (done && moved && y - rest() > 22) change();
  };
  button.addEventListener('pointerup', letGo(true));
  button.addEventListener('pointercancel', letGo(false));
  button.addEventListener('click', () => {
    if (moved) return (moved = false);
    vy += 520; // a click or a key pulls it by itself
    wake();
    calm.matches ? change() : setTimeout(change, 90);
  });

  // ---- in the dark the pointer is a torch: it finds traces on the floor
  const floor = h('div', { class: 'l-torch', 'aria-hidden': 'true' }, h('div'));
  const ground = floor.firstChild;
  for (let i = 0; i < 46; i++) {
    const walk = Math.floor(i / 23); // two people crossed this room
    const at = (i % 23) / 22;
    const print = h('i', { style: { left: `${walk ? 96 - at * 92 : 3 + at * 92}%`, top: `${(walk ? 22 + at * 60 : 88 - at * 62) + Math.sin(at * 7) * 7 + (i % 2 ? 2.6 : 0)}%`, rotate: `${walk ? -118 : 62}deg` } }); // prettier-ignore
    print.innerHTML = TRACES;
    ground.append(print);
  }
  document.body.prepend(floor);
  let spot = 0;
  addEventListener('pointermove', (e) => {
    if (!dark() || e.pointerType !== 'mouse' || spot) return;
    spot = requestAnimationFrame(() => {
      spot = 0;
      floor.style.transform = `translate(${e.clientX - 380}px, ${e.clientY - 380}px)`;
      ground.style.transform = `translate(${380 - e.clientX}px, ${380 - e.clientY}px)`;
      floor.classList.add('on');
    });
  });
  html.addEventListener('pointerleave', () => floor.classList.remove('on'));

  // the graphics card needs a moment for its first beam: it draws a few unseen ones while the page loads
  if (document.startViewTransition && !calm.matches) {
    const first = [196, 140, 80, 20, 8].map((s) => h('div', { class: 'l-first', style: { '--spread': `${s}deg`, '--lit': s < 20 ? 0.5 : 1, '--turn': '4deg', '--lx': '200px', '--ly': '10px' } })); // prettier-ignore
    const air = h('div', { class: 'l-first l-first-air' });
    draw();
    air.append(button.querySelector('svg').cloneNode(true));
    first.push(air);
    document.body.append(...first);
    setTimeout(() => first.forEach((el) => el.remove()), 2500);
  }

  name();
  draw();
  return {
    // the first time, the lamp swings and says what it does
    greet() {
      if (keep()) return;
      vx = 150;
      wake();
      button.classList.add('hello');
      setTimeout(() => button.classList.remove('hello'), 6000);
    },
  };
}
