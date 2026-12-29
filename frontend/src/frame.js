// The top bar, the phone menu and the footer, where a torch throws the shadow of the name across the ground.
import { logo } from './logos.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function setUpFrame({ lenis, jump }) {
  // ---- top bar
  const bar = document.querySelector('.nav');
  for (const a of document.querySelectorAll('.nav [data-pick], .foot [data-pick]')) a.prepend(logo(a.dataset.pick));
  const tabs = [...bar.querySelectorAll('.tabs > li')];
  const onScroll = () => bar.classList.toggle('moved', window.scrollY > 40);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  // footprints stay under the part of the page you are in
  const here = new IntersectionObserver(
    (seen) => {
      for (const { target, isIntersecting } of seen)
        tabs.find((li) => target.matches(li.dataset.part)).classList.toggle('here', isIntersecting);
    },
    { rootMargin: '-45% 0px -54%' },
  );
  for (const li of tabs) for (const part of document.querySelectorAll(li.dataset.part)) here.observe(part);

  // ---- lists under the bar: they open on a click, or when a mouse points at them
  let open = null;
  let wait = 0;
  const show = (li) => {
    clearTimeout(wait);
    if (li === open) return;
    for (const x of [open, li]) {
      x?.classList.toggle('open', x === li);
      x?.querySelector('button').setAttribute('aria-expanded', x === li);
    }
    open = li;
  };
  for (const li of tabs) {
    const button = li.querySelector(':scope > button');
    let pointed = 0; // when the mouse opened it, so that the click that follows doesn't close it again
    li.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (button && open !== li) pointed = performance.now();
      show(button ? li : null);
    });
    li.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') wait = setTimeout(() => show(null), 180);
    });
    button?.addEventListener('click', () => show(open === li && performance.now() - pointed > 500 ? null : li));
  }
  bar.addEventListener('focusout', (e) => open && e.relatedTarget && !open.contains(e.relatedTarget) && show(null));
  addEventListener('pointerdown', (e) => open && !open.contains(e.target) && show(null));
  addEventListener('keydown', (e) => {
    if (!open || !['Escape', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const button = open.querySelector('button');
    if (e.key === 'Escape') {
      if (open.contains(document.activeElement)) button.focus();
      return show(null);
    }
    if (!open.contains(document.activeElement)) return;
    e.preventDefault();
    const rows = [...open.querySelectorAll('.drop-list a, .drop-list button')];
    const at = rows.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    (rows[at] ?? (at < 0 ? button : rows[0])).focus();
  });

  // ---- phone menu: the same links, with the lists folded
  const menu = document.querySelector('.menu');
  menu.querySelector('.menu-top').prepend(bar.querySelector('.brand').cloneNode(true));
  menu.querySelector('nav').append(
    ...tabs.map((li) => {
      const list = li.querySelector('.drop-list');
      if (!list) return li.querySelector('a').cloneNode(true);
      const fold = document.createElement('details');
      fold.name = 'menu'; // only one open at a time
      const name = document.createElement('summary');
      name.textContent = li.querySelector('button').textContent;
      const rows = list.cloneNode(true);
      rows.removeAttribute('id');
      fold.append(name, rows);
      return fold;
    }),
  );
  document.querySelector('.open-menu').addEventListener('click', () => {
    menu.showModal();
    lenis.stop();
  });
  menu.addEventListener('close', () => lenis.start());
  // close before the link scrolls or the upload window opens; a tap beside the menu closes it too
  menu.addEventListener('click', (e) => {
    if (e.target !== menu && !e.target.closest('a, button')) return;
    menu.close();
    lenis.start();
  });

  // ---- links that do more than scroll: a scene of the story, or one chat app in the guide
  for (const el of [bar, menu, document.querySelector('.foot')])
    el.addEventListener('click', (e) => {
      const link = e.target.closest('a, [data-sample], [data-upload]');
      if (!link) return;
      show(null);
      if (el === menu && 'sample' in link.dataset) bar.querySelector('[data-sample]').click(); // a copy has no action of its own
      if (link.dataset.pick) document.querySelector(`.how [data-app="${link.dataset.pick}"]`).click();
      if (!link.dataset.jump) return;
      e.preventDefault();
      e.stopPropagation(); // Lenis would follow the link to the top
      jump(link.dataset.jump);
    });
  matchMedia('(min-width: 1001px)').addEventListener('change', () => menu.open && menu.close());

  setUpGround();
}

// text, time, place from left and from top (0 to 1), written by the other one, also on small screens
const MESSAGES = [
  ['How was your day?', '22:31', 0.18, 0, true, true],
  ['fine', '23:34', 0.86, 0.13, false, true],
  ['Did something happen?', '20:33', 0.98, 0.4, true],
  ['busy', '21:31', 0.3, 0.36, false, true],
  ['Shall we call tonight?', '22:16', 0, 0.64, true],
  ['maybe another time', '23:30', 0.84, 0.72, false, true],
  ['Did I do something wrong?', '21:17', 0.24, 1, true, true],
  ['whatever', '23:03', 0.97, 1, false],
];

function setUpGround() {
  const foot = document.querySelector('.foot');
  const space = foot.querySelector('.name');
  const canvas = foot.querySelector('canvas');
  const traces = foot.querySelector('.traces'); // the ground where the messages stand
  const pen = canvas.getContext('2d');
  const sheet = () => document.createElement('canvas');
  const dark = sheet(); // the name in the dark
  const black = sheet(); // its shadow
  const lit = sheet(); // the name in the torch light, with the fingerprint on it
  const beam = sheet(); // the part of the lit name the torch reaches
  const cast = sheet(); // the shadow on the ground, soft: a third of the detail looks the same
  let w = 0;
  let h = 0;
  let detail = 1; // drawn pixels in one pixel of the page
  let box;
  let field;
  let seen = false;
  let moved = -9999;
  const light = { x: 0, y: 0 };
  const aim = { x: 0, y: 0 };

  const build = () => {
    detail = Math.min(devicePixelRatio, 2);
    const area = foot.getBoundingClientRect();
    const name = space.getBoundingClientRect();
    if (!area.width) return;
    w = area.width;
    h = Math.floor(
      Math.min(foot.querySelector('.foot-links').getBoundingClientRect().top - area.top + 200, area.height),
    );
    canvas.style.height = `${h}px`;
    box = {
      x: name.left - area.left,
      y: name.top - area.top,
      w: name.width,
      h: name.height,
    };
    const ground = traces.getBoundingClientRect();
    field = { x: ground.left - area.left, y: ground.top - area.top, w: ground.width, h: ground.height };
    for (const c of [canvas, dark, black, lit, beam, cast]) {
      const d = c === black || c === cast ? detail / 3 : detail;
      c.width = Math.round(w * d);
      c.height = Math.round(h * d);
      c.getContext('2d').setTransform(d, 0, 0, d, 0, 0);
    }
    const lines =
      getComputedStyle(space).getPropertyValue('--lines').trim() === '2' ? ['SHADOW', 'TRACE'] : ['SHADOWTRACE'];
    const write = (c, fill) => {
      const g = c.getContext('2d');
      g.fillStyle = fill;
      lines.forEach((line, i) => {
        g.font = "700 100px 'Instrument Sans Variable', sans-serif";
        g.letterSpacing = '-4px';
        const m = g.measureText(line);
        const wide = m.actualBoundingBoxRight + m.actualBoundingBoxLeft;
        const size = (box.w / wide) * 100;
        g.font = `700 ${size}px 'Instrument Sans Variable', sans-serif`;
        g.letterSpacing = `${-size * 0.04}px`;
        const n = g.measureText(line);
        const bottom = i === lines.length - 1 ? box.h : box.h * 0.45;
        g.fillText(line, box.x + n.actualBoundingBoxLeft, box.y + bottom);
      });
    };
    const g = lit.getContext('2d');
    write(dark, '#1c232e');
    write(black, '#010204');
    write(lit, '#e8dfca');
    // a fingerprint pressed over the whole name
    g.globalCompositeOperation = 'source-atop';
    g.strokeStyle = '#7d8ba0';
    const gap = Math.max(box.h / lines.length / 13, 5);
    g.lineWidth = gap * 0.42;
    g.lineCap = 'round';
    const cx = box.x + box.w * 0.56;
    const cy = box.y + box.h * 0.6;
    for (let r = gap, i = 0; r < box.w; r += gap, i++) {
      g.setLineDash([r * 0.9 + 40, gap * 1.6, r * 0.35 + 24, gap * 1.6]);
      g.lineDashOffset = i * 37;
      g.beginPath();
      for (let a = 0; a <= 6.3; a += 0.05) {
        const bend = 1 + 0.07 * Math.sin(a * 3 + r / (gap * 9)) + 0.04 * Math.sin(a * 5 - r / (gap * 6));
        const x = cx + Math.cos(a) * r * bend;
        const y = cy + Math.sin(a) * r * bend * 0.86;
        if (a) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    }
    // messages stand on the ground: hardly there in the dark, readable in the light
    const small = field.w < 480;
    const size = small ? 16 : Math.min(Math.max(field.w / 34, 17), 25);
    for (const [text, time, x, y, mine] of small ? MESSAGES.filter((m) => m[5]) : MESSAGES) {
      const font = `500 ${size}px 'Instrument Sans Variable', sans-serif`;
      const late = `500 ${size * 0.76}px 'Instrument Sans Variable', sans-serif`;
      g.font = font;
      g.letterSpacing = '0px';
      const wide = g.measureText(text).width;
      g.font = late;
      const long = wide + g.measureText(time).width + size * 2.5;
      const left = field.x + (field.w - long) * x;
      const top = field.y + (field.h - size * 2.3) * y;
      for (const [c, fill] of [[dark, '#171d27'], [black, '#010204'], [lit, mine ? '#a9b8cf' : '#e8dfca']]) {
        const p = c.getContext('2d');
        p.globalCompositeOperation = 'source-over';
        p.fillStyle = fill;
        p.beginPath();
        p.roundRect(left, top, long, size * 2.3, mine ? [size, 5, size, size] : [5, size, size, size]);
        p.fill();
      } // prettier-ignore
      g.fillStyle = '#141a24';
      g.font = font;
      g.fillText(text, left + size, top + size * 1.49);
      g.font = late;
      g.fillText(time, left + size * 1.5 + wide, top + size * 1.49);
    }
    light.x ||= box.x + box.w * 0.3;
    light.y ||= box.y + box.h * 0.3;
    draw();
  };

  const draw = () => {
    if (!w) return;
    const reach = Math.max(Math.min(w * 0.3, 460), 210);
    const glow = (g, stops, wide = 1) => {
      const f = g.createRadialGradient(light.x, light.y, 0, light.x, light.y, reach * wide);
      for (const [at, colour] of stops) f.addColorStop(at, colour);
      return f;
    };
    pen.clearRect(0, 0, w, h);
    pen.fillStyle = glow(pen, [[0, '#f3ecdc4d'], [0.35, '#dfe0e026'], [1, '#a3b0c200']]); // prettier-ignore
    pen.fillRect(light.x - reach, light.y - reach, reach * 2, reach * 2);
    // each copy is a little larger, seen from the torch: together they make a shadow that points away from it
    const c = cast.getContext('2d');
    c.clearRect(0, 0, w, h);
    c.globalAlpha = 0.24;
    for (let i = 14; i > 0; i--) {
      const big = 1 + i * 0.023;
      c.drawImage(black, light.x * (1 - big), light.y * (1 - big), w * big, h * big);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'destination-in'; // no light, no shadow
    c.fillStyle = glow(c, [[0, '#000'], [0.4, '#000c'], [1, '#0000']], 1.3); // prettier-ignore
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'source-over';
    pen.drawImage(cast, 0, 0, w, h);
    pen.drawImage(dark, 0, 0, w, h);
    // the lit copy: only the square the torch reaches, cut on whole pixels, or its edges stay behind as thin lines
    const snap = (v, max) => Math.round(Math.min(Math.max(v, 0), max) * detail) / detail;
    const x = snap(light.x - reach, w);
    const y = snap(light.y - reach, h);
    const wide = snap(light.x + reach, w) - x;
    const tall = snap(light.y + reach, h) - y;
    if (wide <= 0 || tall <= 0) return;
    const g = beam.getContext('2d');
    const part = (to, from) =>
      to.drawImage(from, x * detail, y * detail, wide * detail, tall * detail, x, y, wide, tall);
    g.save();
    g.beginPath();
    g.rect(x, y, wide, tall);
    g.clip();
    g.clearRect(x, y, wide, tall);
    part(g, lit);
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = glow(g, [[0, '#000'], [0.45, '#000000e6'], [1, '#0000']]); // prettier-ignore
    g.fillRect(x - 9, y - 9, wide + 18, tall + 18);
    g.restore();
    part(pen, beam);
  };

  let last = 0;
  const loop = (now) => {
    if (!seen || calm.matches) return void (last = 0);
    requestAnimationFrame(loop);
    const dt = last ? Math.min(now - last, 60) : 16;
    last = now;
    // nobody is moving the torch: it searches the ground and the name by itself
    if (now - moved > 1800) {
      aim.x = box.x + box.w * (0.5 - 0.42 * Math.cos(now / 3600));
      const high = field.y + field.h * 0.35;
      aim.y = high + (box.y + box.h * 0.6 - high) * (0.5 + 0.5 * Math.sin(now / 2700));
    }
    const ease = 1 - Math.exp(-dt / (now - moved > 1800 ? 700 : 110));
    light.x += (aim.x - light.x) * ease;
    light.y += (aim.y - light.y) * ease;
    draw();
  };
  foot.addEventListener('pointermove', (e) => {
    const area = foot.getBoundingClientRect();
    aim.x = e.clientX - area.left;
    aim.y = e.clientY - area.top;
    moved = performance.now();
    if (calm.matches) draw(Object.assign(light, aim));
  });
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting === seen) return;
    seen = e.isIntersecting;
    if (seen) requestAnimationFrame(loop);
  }).observe(foot);
  const start = () => new ResizeObserver(build).observe(foot);
  document.fonts.load("700 100px 'Instrument Sans Variable'").then(start, start);
}
