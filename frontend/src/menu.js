// The menu of the report: a drop of glass flows to the part you choose. It can also be dragged there.
import { h } from './api.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const STEP = 1 / 240;

export function menu(nav) {
  const links = [...nav.querySelectorAll('a')];
  const drop = h('i', { class: 'm-drop', 'aria-hidden': 'true' });
  nav.append(drop);
  // the two ends of the drop: where they are, how fast they go, where they want to be
  const ends = [0, 0].map((at) => ({ at, speed: 0, to: 0 }));
  let on = null; // the chosen link
  let frame = 0;
  let before = 0;
  let held = null; // a finger or the mouse on the menu

  function draw() {
    const [a, b] = ends;
    const width = Math.max(b.at - a.at, 0);
    const extra = Math.min(Math.abs(a.speed + b.speed) / 6000, 0.16); // a fast drop is a flat drop
    drop.style.width = `${width}px`;
    drop.style.transform = `translateX(${a.at}px) scaleY(${1 - extra})`;
    for (const el of links) {
      const covered = Math.min(b.at, el.offsetLeft + el.offsetWidth) - Math.max(a.at, el.offsetLeft);
      const near = on ? Math.max(covered / el.offsetWidth, 0).toFixed(2) : '0.00';
      if (el.dataset.near === near) continue;
      el.dataset.near = near;
      el.style.setProperty('--near', near);
    }
  }
  function flow(now) {
    let left = Math.min((now - before) / 1000, 0.05);
    before = now;
    const right = ends[0].to + ends[1].to > ends[0].at + ends[1].at;
    for (; left > 0; left -= STEP)
      ends.forEach((end, i) => {
        const strong = held || (i === 1) === right ? 420 : 210; // the front pulls, the back follows
        end.speed += ((end.to - end.at) * strong - end.speed * Math.sqrt(strong) * 1.5) * STEP;
        end.at += end.speed * STEP;
      });
    const still = ends.every((end) => Math.abs(end.to - end.at) < 0.2 && Math.abs(end.speed) < 4);
    if (still) return settle();
    draw();
    frame = requestAnimationFrame(flow);
  }
  function settle() {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const end of ends) [end.at, end.speed] = [end.to, 0];
    draw();
  }
  function aim(from, to) {
    [ends[0].to, ends[1].to] = [from, to];
    if (calm.matches) return settle();
    if (frame) return;
    before = performance.now();
    frame = requestAnimationFrame(flow);
  }
  const home = () => on && aim(on.offsetLeft, on.offsetLeft + on.offsetWidth);

  // ---- dragging
  nav.addEventListener('pointerdown', (e) => {
    if (e.button || !on || !e.isPrimary) return;
    held = { x: e.clientX, id: e.pointerId, moved: false };
  });
  nav.addEventListener('pointermove', (e) => {
    nav.style.setProperty('--shine-x', `${e.clientX - nav.getBoundingClientRect().left}px`);
    if (!held || e.pointerId !== held.id) return;
    if (!held.moved && Math.abs(e.clientX - held.x) < 8) return;
    if (!held.moved) nav.setPointerCapture(e.pointerId);
    held.moved = true;
    const half = on.offsetWidth / 2;
    const edge = links[0].offsetLeft;
    const x = e.clientX - nav.getBoundingClientRect().left - nav.clientLeft;
    const middle = Math.min(Math.max(x, edge + half), nav.clientWidth - edge - half);
    aim(middle - half, middle + half);
  });
  const release = (e) => {
    if (!held || e.pointerId !== held.id) return;
    const { moved } = held;
    held = null;
    if (!moved) return;
    const middle = (ends[0].to + ends[1].to) / 2;
    const off = (el) => Math.abs(el.offsetLeft + el.offsetWidth / 2 - middle);
    const near = links.reduce((a, b) => (off(b) < off(a) ? b : a));
    // the click that ends a drag must not open what happens to lie under the pointer
    const stop = (click) => (click.preventDefault(), click.stopPropagation());
    nav.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => {
      nav.removeEventListener('click', stop, { capture: true });
      if (e.type === 'pointerup' && near !== on) near.click();
      else home();
    });
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  nav.addEventListener('dragstart', (e) => e.preventDefault());

  new ResizeObserver(() => {
    if (!on || held) return;
    [ends[0].to, ends[1].to] = [on.offsetLeft, on.offsetLeft + on.offsetWidth];
    settle();
  }).observe(nav);

  // goes to the link that is marked as the current one
  return () => {
    const next = links.find((a) => a.hasAttribute('aria-current')) ?? null;
    const first = !on;
    if (next !== on) {
      for (const a of links) a.classList.toggle('m-go', a === next && !first);
      on = next;
    }
    drop.classList.toggle('m-off', !on);
    if (!on) return draw();
    home();
    if (first) settle();
  };
}
