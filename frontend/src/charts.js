// The report's charts. Each returns an element; ivory marks what matters, blue-grey is the rest.
import { h } from './api.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, props = {}, ...inside) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...inside);
  return el;
};

// ---- a person's round badge, in the same colour everywhere: the first four get their own, the rest are grey
let known = [];
export const setFaces = (names) => (known = names);
export const face = (name) => h('span', { class: `r-face-${Math.min(known.indexOf(name) >>> 0, 4)} r-badge`, 'aria-hidden': 'true' }, ((/ (\S)$/.exec(name) ?? name.match(/([\p{L}\p{N}])/u))?.[1] ?? '?').toUpperCase()); // prettier-ignore

// a person to choose from a list, with their face in front
export const pickPerson = (people, value, choose, label) => {
  const el = h('select', { 'aria-label': label, onchange: (e) => choose(e.target.value) }, people.map((p) => h('option', { value: p }, p))); // prettier-ignore
  el.value = value;
  return h('span', { class: 'r-pick' }, face(value), el);
};

// ---- one tooltip for every chart: the value first, then what it is
const tip = h('div', { class: 'r-tip', role: 'status', hidden: true });
export const showTip = (x, y, [value, label]) => {
  if (!tip.isConnected) document.body.append(tip);
  tip.replaceChildren(h('b', {}, value), h('span', {}, label));
  tip.hidden = false;
  const w = tip.offsetWidth;
  const left = Math.min(Math.max(x - w / 2, 8), document.documentElement.clientWidth - w - 8);
  const top = y - tip.offsetHeight - 14;
  tip.style.transform = `translate(${left}px, ${top < 8 ? y + 18 : top}px)`;
};
export const hideTip = () => (tip.hidden = true);
addEventListener('scroll', hideTip, { passive: true, capture: true });

// Hover, touch and arrow keys over a set of marks. find(event) gives a mark's number, spot(i) where it is on screen.
const explore = (el, { size, find, spot, text, mark = () => {} }) => {
  let now = -1;
  const go = (i) => {
    if (i == null || i < 0 || i >= size) return leave();
    now = i;
    mark(i);
    showTip(...spot(i), text(i));
  };
  const leave = () => {
    now = -1;
    mark(-1);
    hideTip();
  };
  el.tabIndex = 0;
  el.addEventListener('pointermove', (e) => go(find(e)));
  el.addEventListener('pointerdown', (e) => go(find(e)));
  el.addEventListener('pointerleave', leave);
  el.addEventListener('blur', leave);
  el.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') return leave();
    if (!step) return;
    e.preventDefault();
    go(Math.min(Math.max(now + step, 0), size - 1));
  });
  return el;
};
const middle = (el) => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top];
};
const byChild = (marks) => (e) => marks.indexOf(e.target.closest('[data-m]'));

// ---- horizontal bars: [{ label, value, text, top, onclick }]
export const bars = (items, { max = Math.max(...items.map((i) => i.value), 1e-9) } = {}) =>
  h(
    'ul',
    { class: 'r-bars' },
    items.map((it, i) =>
      h(
        'li',
        { class: (it.top ?? i === 0) ? 'top' : '' },
        it.onclick
          ? h('button', { class: 'r-name', onclick: it.onclick, title: it.hint }, it.label)
          : h('span', { class: 'r-name' }, it.label),
        h('i', { style: { '--w': Math.max(it.value / max, 0) } }),
        h('b', {}, it.text ?? it.value),
      ),
    ),
  );

// ---- columns: [{ label, value, tip, top }]
export const columns = (items, { label, ends = [], tall = 200 }) => {
  const most = Math.max(...items.map((i) => i.value), 1e-9);
  const marks = items.map((it) =>
    h('i', { 'data-m': '', class: it.top ? 'top' : '' }, h('u', { style: { '--h': it.value / most } })),
  );
  const plot = h('div', { class: 'r-cols', role: 'img', 'aria-label': label, style: { height: `${tall}px` } }, marks);
  explore(plot, {
    size: items.length,
    find: byChild(marks),
    spot: (i) => middle(marks[i].firstChild),
    text: (i) => items[i].tip,
    mark: (i) => marks.forEach((m, n) => m.classList.toggle('on', n === i)),
  });
  const names = ends.length ? ends : items.map((i) => i.label);
  return h('div', {}, plot, h('div', { class: ends.length ? 'r-ends' : 'r-under', 'aria-hidden': 'true' }, names.map((n) => h('span', {}, n)))); // prettier-ignore
};

// ---- a line over time: [{ label, value, tip }]. With `middleLine`, values swing around zero.
export const line = (points, { label, tall = 240, format = String, around = false }) => {
  const box = h('div', { class: 'r-line', role: 'img', 'aria-label': label, style: { height: `${tall}px` } });
  let spots = [];
  let cross;
  let dot;
  const draw = () => {
    const w = box.clientWidth;
    if (!w) return;
    const pad = { l: 46, r: 14, t: 14, b: 30 };
    const values = points.map((p) => p.value);
    let high = Math.max(...values, around ? 0.1 : 1);
    let low = around ? Math.min(...values, -0.1) : 0;
    const step = nice((high - low) / 3);
    high = Math.ceil(high / step) * step;
    low = Math.floor(low / step) * step;
    const x = (i) => pad.l + (points.length < 2 ? 0.5 : i / (points.length - 1)) * (w - pad.l - pad.r);
    const y = (v) => pad.t + (1 - (v - low) / (high - low)) * (tall - pad.t - pad.b);
    spots = points.map((p, i) => [x(i), y(p.value)]);
    const path = spots.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join('');
    const svg = s('svg', { width: w, height: tall, 'aria-hidden': 'true' });
    for (let v = low; v <= high + step / 2; v += step) {
      const at = y(v).toFixed(1);
      const zero = Math.abs(v) < step / 9;
      svg.append(s('path', { d: `M${pad.l} ${at}H${w - pad.r}`, class: zero ? 'base' : 'grid' }));
      svg.append(s('text', { x: pad.l - 9, y: +at + 5, 'text-anchor': 'end' }, format(zero ? 0 : +v.toFixed(3))));
    }
    const floor = y(Math.max(low, 0)).toFixed(1);
    if (points.length > 1) {
      svg.append(s('path', { d: `${path}L${x(points.length - 1)} ${floor}L${x(0)} ${floor}Z`, class: 'area' }));
      svg.append(s('path', { d: path, class: 'stroke' }));
    }
    if (points.length < 25) for (const [a, b] of spots) svg.append(s('circle', { cx: a, cy: b, r: 4, class: 'point' }));
    const room = Math.max(Math.floor((w - pad.l) / 110), 2);
    const every = Math.max(Math.ceil((points.length - 1) / (room - 1)), 1);
    for (let i = 0; i < points.length; i += every) {
      const anchor = points.length < 2 ? 'middle' : i === 0 ? 'start' : x(i) > w - 60 ? 'end' : 'middle';
      svg.append(s('text', { x: x(i), y: tall - 7, 'text-anchor': anchor }, points[i].label));
    }
    cross = s('path', { class: 'cross' });
    dot = s('circle', { r: 6, class: 'dot', cx: -20 });
    svg.append(cross, dot);
    box.replaceChildren(svg);
  };
  new ResizeObserver(draw).observe(box);
  return explore(box, {
    size: points.length,
    find: (e) => {
      const at = e.clientX - box.getBoundingClientRect().left;
      let best = 0;
      spots.forEach(([a], i) => Math.abs(a - at) < Math.abs(spots[best][0] - at) && (best = i));
      return best;
    },
    spot: (i) => {
      const r = box.getBoundingClientRect();
      return [r.left + spots[i][0], r.top + spots[i][1]];
    },
    text: (i) => points[i].tip,
    mark: (i) => {
      if (!dot) return;
      const [a, b] = spots[i] ?? [-20, 0];
      dot.setAttribute('cx', a);
      dot.setAttribute('cy', b);
      cross.setAttribute('d', i < 0 ? '' : `M${a} 14V${tall - 30}`);
    },
  });
};
const nice = (x) => {
  const size = 10 ** Math.floor(Math.log10(x));
  return [1, 2, 2.5, 5, 10].find((n) => n * size >= x) * size;
};

// ---- strength of one colour: a grid of days and hours, or a year of days
const shade = (v, most) => (v ? 0.14 + 0.86 * (v / most) : 0);
export const heat = (rows, { label, text }) => {
  const most = Math.max(...rows.flatMap((r) => r.values), 1);
  const cells = rows.flatMap((r) => r.values.map((v) => h('i', { 'data-m': '', style: { '--o': shade(v, most) } })));
  const wide = rows[0].values.length;
  const grid = h(
    'div',
    { class: 'r-heat', role: 'img', 'aria-label': label },
    rows.map((r, i) => [h('span', {}, r.label), ...cells.slice(i * wide, (i + 1) * wide)]),
  );
  return explore(grid, {
    size: cells.length,
    find: byChild(cells),
    spot: (i) => middle(cells[i]),
    text: (i) => text(rows[Math.floor(i / wide)], i % wide, rows[Math.floor(i / wide)].values[i % wide]),
    mark: (i) => cells.forEach((c, n) => c.classList.toggle('on', n === i)),
  });
};
export const calendar = (days, { label, text }) => {
  const most = Math.max(...days.map((d) => d.count), 1);
  const cells = days.map((d) => h('i', { 'data-m': '', style: { '--o': shade(d.count, most) } }));
  const months = [];
  days.forEach((d, i) => {
    if (d.only_date.endsWith('-01'))
      months.push(h('span', { style: { 'grid-column': Math.floor((i + days[0].day_of_week) / 7) + 1 } }, new Date(d.only_date).toLocaleString('en', { month: 'short', timeZone: 'UTC' }))); // prettier-ignore
  });
  cells[0].style.gridRow = days[0].day_of_week + 1;
  const grid = h('div', { class: 'r-year', role: 'img', 'aria-label': label }, cells);
  explore(grid, {
    size: days.length,
    find: byChild(cells),
    spot: (i) => middle(cells[i]),
    text: (i) => text(days[i]),
    mark: (i) => cells.forEach((c, n) => c.classList.toggle('on', n === i)),
  });
  return h('div', { class: 'r-scroll' }, h('div', { class: 'r-months', 'aria-hidden': 'true' }, months), grid);
};

// ---- the day as a clock: 24 spokes, midnight at the top, like the towers in the story
export const clock = (hours, { label, top, text, heading, sub }) => {
  const most = Math.max(...hours, 1);
  const svg = s('svg', { viewBox: '-250 -250 500 500', 'aria-hidden': 'true' });
  svg.append(s('circle', { r: 104, class: 'ring' }));
  const spokes = hours.map((v, i) => {
    const g = s('g', { transform: `rotate(${i * 15 + 7.5})`, 'data-m': '', class: top.includes(i) ? 'top' : '' });
    const long = 4 + (v / most) * 98;
    g.append(s('rect', { x: -14, y: -222, width: 28, height: 122, fill: 'transparent' }));
    const bar = s('rect', { x: -8, y: -112 - long, width: 16, height: long, rx: 4, class: 'bar' });
    bar.style.animationDelay = `${i * 22}ms`;
    g.append(bar);
    svg.append(g);
    return g;
  });
  for (const [t, x, y] of [
    ['Midnight', 0, -232],
    ['6 am', 238, 5],
    ['Noon', 0, 243],
    ['6 pm', -238, 5],
  ])
    // prettier-ignore
    svg.append(s('text', { x, y, 'text-anchor': x > 0 ? 'end' : x < 0 ? 'start' : 'middle' }, t));
  const box = h('div', { class: 'r-clock', role: 'img', 'aria-label': label }, svg, h('div', { class: 'r-face' }, h('b', {}, heading), h('span', {}, sub))); // prettier-ignore
  return explore(box, {
    size: 24,
    find: byChild(spokes),
    spot: (i) => middle(spokes[i].lastChild),
    text,
    mark: (i) => spokes.forEach((c, n) => c.classList.toggle('on', n === i)),
  });
};

// ---- parts of a whole: [{ label, value, percent, tone }]
export const parts = (items) =>
  h(
    'div',
    {},
    h('div', { class: 'r-parts', 'aria-hidden': 'true' }, items.filter((i) => i.value).map((i) => h('i', { class: i.tone, style: { flex: i.value } }))), // prettier-ignore
    h('ul', { class: 'r-key' }, items.map((i) => h('li', { class: i.tone }, h('b', {}, `${Math.round(i.percent)}%`), h('span', {}, i.label)))), // prettier-ignore
  );

// ---- one small chart for each person, all on the same scale: { names, periods, value(person, i), tip }
export const each = ({ names, size, value, tip: text, total }) => {
  const all = names.map((n) => Array.from({ length: size }, (_, i) => value(n, i)));
  const most = Math.max(...all.flat(), 1);
  return h(
    'ul',
    { class: 'r-each' },
    names.map((name, k) => {
      const marks = all[k].map((v) => h('i', { 'data-m': '' }, h('u', { style: { '--h': v / most } })));
      const plot = explore(h('div', { class: 'r-cols', role: 'img', 'aria-label': `${name}: ${total(name)}` }, marks), {
        size,
        find: byChild(marks),
        spot: (i) => middle(marks[i].firstChild),
        text: (i) => text(name, i),
        mark: (i) => marks.forEach((m, n) => m.classList.toggle('on', n === i)),
      });
      return h('li', {}, h('div', {}, h('b', {}, name), h('span', {}, total(name))), plot);
    }),
  );
};

// ---- people against categories, with the numbers written in
export const crossTable = (rows, names, { unit = '' } = {}) => {
  const share = rows.map((r) => {
    const sum = names.reduce((a, n) => a + (r.values[n] ?? 0), 0) || 1;
    return names.map((n) => ((r.values[n] ?? 0) / sum) * 100);
  });
  return h(
    'div',
    { class: 'r-scroll' },
    h(
      'table',
      { class: 'r-cross' },
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('th', {}, 'Person'),
          names.map((n) => h('th', {}, n)),
        ),
      ),
      h('tbody', {}, rows.map((r, i) => h('tr', {}, h('th', {}, r.user), share[i].map((v) => h('td', { style: { '--o': (v / 100) * 0.9 } }, `${Math.round(v)}%${unit}`))))), // prettier-ignore
    ),
  );
};

export const table = (head, rows) =>
  h(
    'div',
    { class: 'r-table', tabindex: '0', role: 'region', 'aria-label': 'Numbers' },
    h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, String(c ?? ''))))))), // prettier-ignore
  );
