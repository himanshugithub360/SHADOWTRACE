// The top bar, the phone menu and the footer, where a torch throws the shadow of the name across the ground.
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function setUpFrame({ lenis, story }) {
  // ---- top bar
  const bar = document.querySelector('.nav');
  const links = [...bar.querySelectorAll('nav a')];
  let ends = 0;
  const measure = () => (ends = story.offsetTop + story.offsetHeight - 80);
  const onScroll = () => {
    const y = window.scrollY;
    bar.classList.toggle('moved', y > 40);
    bar.classList.toggle('solid', y > ends);
  };
  new ResizeObserver(() => (measure(), onScroll())).observe(document.body);
  addEventListener('scroll', onScroll, { passive: true });
  const here = new IntersectionObserver(
    (seen) => {
      for (const { target, isIntersecting } of seen) {
        const link = links.find((a) => a.hash === `#${target.id}`);
        if (isIntersecting) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    },
    { rootMargin: '-45% 0px -54%' },
  );
  for (const a of links) here.observe(document.querySelector(a.hash));

  // ---- phone menu
  const menu = document.querySelector('.menu');
  document.querySelector('.open-menu').addEventListener('click', () => {
    menu.showModal();
    lenis.stop();
  });
  menu.addEventListener('close', () => lenis.start());
  // close before the link scrolls or the upload window opens
  menu.addEventListener('click', (e) => {
    if (!e.target.closest('a, button')) return;
    menu.close();
    lenis.start();
  });
  matchMedia('(min-width: 821px)').addEventListener('change', () => menu.open && menu.close());

  setUpGround();
}

function setUpGround() {
  const foot = document.querySelector('.foot');
  const space = foot.querySelector('.name');
  const canvas = foot.querySelector('canvas');
  const pen = canvas.getContext('2d');
  const sheet = () => document.createElement('canvas');
  const dark = sheet(); // the name in the dark
  const black = sheet(); // its shadow
  const lit = sheet(); // the name in the torch light, with the fingerprint on it
  const beam = sheet(); // the part of the lit name the torch reaches
  const cast = sheet(); // the shadow on the ground, soft: a third of the detail looks the same
  let w = 0;
  let h = 0;
  let box;
  let seen = false;
  let moved = -9999;
  const light = { x: 0, y: 0 };
  const aim = { x: 0, y: 0 };

  const build = () => {
    const scale = Math.min(devicePixelRatio, 2);
    const area = foot.getBoundingClientRect();
    const name = space.getBoundingClientRect();
    if (!area.width) return;
    w = area.width;
    h = area.height;
    box = {
      x: name.left - area.left,
      y: name.top - area.top,
      w: name.width,
      h: name.height,
    };
    for (const c of [canvas, dark, black, lit, beam, cast]) {
      const detail = c === black || c === cast ? scale / 3 : scale;
      c.width = Math.round(w * detail);
      c.height = Math.round(h * detail);
      c.getContext('2d').setTransform(detail, 0, 0, detail, 0, 0);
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
    write(lit, '#e6cfcb');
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
    pen.fillStyle = glow(pen, [[0, '#f5e4e04d'], [0.35, '#dfe0e026'], [1, '#a3b0c200']]); // prettier-ignore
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
    // the name: only the strip it stands in
    const strip = (g, from) => {
      const y = box.y - 4;
      const tall = box.h + 8;
      const detail = from.height / h;
      g.drawImage(from, 0, y * detail, from.width, tall * detail, 0, y, w, tall);
    };
    strip(pen, dark);
    const g = beam.getContext('2d');
    g.save();
    g.beginPath();
    g.rect(0, box.y - 4, w, box.h + 8);
    g.clip();
    g.clearRect(0, 0, w, h);
    strip(g, lit);
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = glow(g, [[0, '#000'], [0.45, '#000000e6'], [1, '#0000']]); // prettier-ignore
    g.fillRect(0, box.y - 4, w, box.h + 8);
    g.restore();
    strip(pen, beam);
  };

  let last = 0;
  const loop = (now) => {
    if (!seen || calm.matches) return void (last = 0);
    requestAnimationFrame(loop);
    const dt = last ? Math.min(now - last, 60) : 16;
    last = now;
    // nobody is moving the torch: it searches along the name by itself
    if (now - moved > 1800) {
      aim.x = box.x + box.w * (0.5 - 0.42 * Math.cos(now / 3600));
      aim.y = box.y + box.h * (0.35 + 0.35 * Math.sin(now / 1900));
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
