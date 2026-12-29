// The strip above every section: which chat, when, and who. The chat's own timeline is the date filter.
import { count, date, h, num } from './api.js';
import { face, hideTip, showTip } from './charts.js';

const DAY = 864e5;
const day = (t) => new Date(t).toISOString().slice(0, 10);
const time = (s) => Date.parse(`${s.slice(0, 10)}T00:00:00Z`);
export const svg = (path) => {
  const el = h('span', { class: 'd-icon', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
  return el;
};
const EVERYONE = '<circle cx="9" cy="9" r="3.2"/><path d="M3.5 19c.4-3.4 2.6-5 5.5-5s5.1 1.6 5.5 5M15.5 6.2a3 3 0 0 1 0 5.6M17.4 14.4c1.8.6 2.9 2.1 3.1 4.6"/>'; // prettier-ignore
const MORE = '<path stroke-width="3.5" d="M5 12h.01M12 12h.01M19 12h.01"/>';
const SAVE = '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>';
const TUNE = '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.5"/><circle cx="8" cy="16" r="2.5"/>';

// the chat's life in days, weeks or months, whichever gives a readable number of bars: [{ from, to, name, n }]
export function pieces(daily) {
  const days = daily.map((d) => [time(d.date), d.messages]);
  const [first, last] = [Math.min(...days.map((d) => d[0])), Math.max(...days.map((d) => d[0]))];
  const span = (last - first) / DAY + 1;
  const list = [];
  let t = first;
  while (t <= last) {
    let next;
    const at = new Date(t);
    if (span <= 62) next = t + DAY;
    else if (span <= 434) next = t + 7 * DAY;
    else next = Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1);
    const to = Math.min(next - DAY, last);
    const name = span <= 62 ? date(day(t)) : span <= 434 ? `${date(day(t), 'short')} to ${date(day(to))}` : date(day(t), 'month'); // prettier-ignore
    list.push({ from: day(t), to: day(to), name, n: 0 });
    t = next;
  }
  let i = 0;
  for (const [when, n] of days.sort((a, b) => a[0] - b[0])) {
    while (time(list[i].to) < when) i++;
    list[i].n += n;
  }
  return list;
}

export function deck(root, { name, info, people, apply, reset, chips, openFilters, dialog }) {
  let filters;

  // ---- who
  const all = people.reduce((sum, p) => sum + p.messages, 0) || 1;
  const crowd = people.length > 6;
  const row = h('div', { class: 'd-people', role: 'group', 'aria-label': 'Person' });
  const share = (p) => p.messages / all;
  const tile = (p, art, label, part) =>
    h(
      'button',
      { 'aria-pressed': String(filters.person === p), title: p ? `${p}: ${Math.round(part * 100)}% of the messages` : 'Everyone', onclick: () => apply({ person: p }), 'data-p': p }, // prettier-ignore
      h('span', { class: 'd-ring', style: { '--share': part } }, art),
      h('span', { class: 'd-who' }, label),
    );
  const drawPeople = () => {
    const kept = row.contains(document.activeElement);
    const left = row.scrollLeft;
    const shown = crowd ? people.slice(0, 4) : people.length > 1 ? people : [];
    const chosen = people.find((p) => p.name === filters.person);
    if (chosen && !shown.includes(chosen)) shown.push(chosen);
    row.replaceChildren(
      tile('', svg(EVERYONE), 'Everyone', 1),
      ...shown.map((p) => tile(p.name, face(p.name), p.name, share(p))),
      crowd ? h('button', { onclick: findPerson, 'aria-haspopup': 'dialog' }, h('span', { class: 'd-ring', style: { '--share': 0 } }, svg(MORE)), h('span', { class: 'd-who' }, `All ${people.length}`)) : '', // prettier-ignore
    );
    row.scrollLeft = left;
    const on = row.querySelector('[aria-pressed=true]');
    if (on.offsetLeft + on.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = on.offsetLeft;
    if (kept) on.focus();
  };
  function findPerson() {
    const list = h('ul', { class: 'd-list' });
    const draw = (text = '') => {
      const found = people.filter((p) => p.name.toLowerCase().includes(text.trim().toLowerCase()));
      list.replaceChildren(
        ...found.map((p) => h('li', {}, h('button', { type: 'button', onclick: () => (dialog.close(), apply({ person: p.name })) }, face(p.name), h('b', {}, p.name), h('span', {}, count(p.messages, 'message'))))), // prettier-ignore
        found.length ? '' : h('li', {}, 'Nobody with that name.'),
      );
    };
    draw();
    dialog.replaceChildren(
      h('h2', { id: 'f-title' }, 'Who do you want to look at?'),
      h('input', { type: 'search', class: 'd-find', placeholder: 'Find a person', 'aria-label': 'Find a person', oninput: (e) => draw(e.target.value) }), // prettier-ignore
      list,
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn ghost', onclick: () => dialog.close() }, 'Close')), // prettier-ignore
    );
    dialog.showModal();
  }

  // ---- when
  const says = h('b', { 'aria-live': 'polite' });
  const extra = h('span', { class: 'd-extra' });
  const plot = h('div', { class: 'd-plot' });
  const ends = h('div', { class: 'd-ends' });
  const tools = h('div', { class: 'd-tools' });
  let parts = [];
  let marks = [];
  let grips = [];
  let range = [0, 0];
  let later = 0;
  const top = () => parts.length - 1;
  const asked = () => {
    const from = filters.date_from ? parts.findIndex((p) => p.to >= filters.date_from) : 0;
    const to = filters.date_to ? parts.findLastIndex((p) => p.from <= filters.date_to) : top();
    return [Math.max(from, 0), Math.max(to, 0)];
  };
  const words = ([a, b]) => (a === 0 && b === top() ? 'The whole chat' : a === b ? parts[a].name : `${date(parts[a].from)} to ${date(parts[b].to)}`); // prettier-ignore
  const paint = (next, own) => {
    range = next;
    const [a, b] = range;
    marks.forEach((m, i) => m.classList.toggle('off', i < a || i > b));
    plot.style.setProperty('--a', a / parts.length);
    plot.style.setProperty('--b', (b + 1) / parts.length);
    grips.forEach((g, i) => {
      g.setAttribute('aria-valuenow', range[i]);
      g.setAttribute('aria-valuetext', date(i ? parts[b].to : parts[a].from));
    });
    says.textContent = own ?? words(range);
    const only = !filters.person && !filters.years.length && !filters.months.length && !filters.days.length && filters.hour_from === 0 && filters.hour_to === 23; // prettier-ignore
    extra.textContent = own == null && only && b - a < top() ? count(parts.slice(a, b + 1).reduce((s, p) => s + p.n, 0), 'message') : ''; // prettier-ignore
  };
  const refuse = () => {
    paint(asked(), ownDates());
    extra.textContent = 'Nobody wrote in the time you chose';
  };
  // dates typed in the window need not match the bars
  const ownDates = () => {
    if (!filters.date_from && !filters.date_to) return;
    const [a, b] = asked();
    const [from, to] = [filters.date_from || info.first_date.slice(0, 10), filters.date_to || info.last_date.slice(0, 10)]; // prettier-ignore
    return parts[a]?.from === from && parts[b]?.to === to ? undefined : `${date(from)} to ${date(to)}`;
  };
  const choose = () => {
    const [a, b] = range;
    if (!parts.slice(a, b + 1).some((p) => p.n)) return refuse();
    const date_from = a === 0 ? '' : parts[a].from;
    const date_to = b === top() ? '' : parts[b].to;
    if (date_from !== filters.date_from || date_to !== filters.date_to) apply({ date_from, date_to });
  };
  const under = (e) => {
    const r = plot.getBoundingClientRect();
    return Math.min(Math.max(Math.floor(((e.clientX - r.left) / r.width) * parts.length), 0), top());
  };
  let hold = null; // the piece that stays while the other end moves
  plot.addEventListener('pointerdown', (e) => {
    if (e.button || !parts.length) return;
    const grip = grips.indexOf(e.target.closest('.d-grip'));
    hold = grip < 0 ? under(e) : range[1 - grip];
    plot.setPointerCapture(e.pointerId);
    plot.classList.add('busy');
    if (grip < 0) paint([hold, hold]);
  });
  plot.addEventListener('pointermove', (e) => {
    if (!parts.length) return;
    const i = under(e);
    if (hold != null) paint([Math.min(hold, i), Math.max(hold, i)]);
    if (e.pointerType !== 'mouse' && hold == null) return;
    const r = marks[i].getBoundingClientRect();
    showTip(r.left + r.width / 2, plot.getBoundingClientRect().top, [count(parts[i].n, 'message'), parts[i].name]);
  });
  const letGo = (done) => () => {
    hideTip();
    if (hold == null) return;
    hold = null;
    plot.classList.remove('busy');
    done ? choose() : paint(asked(), ownDates());
  };
  plot.addEventListener('pointerup', letGo(true));
  plot.addEventListener('pointercancel', letGo(false));
  plot.addEventListener('pointerleave', () => hold == null && hideTip());
  const key = (i) => (e) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    const goal = e.key === 'Home' ? 0 : e.key === 'End' ? top() : step && range[i] + step;
    if (goal == null) return;
    e.preventDefault();
    const next = [...range];
    next[i] = i ? Math.min(Math.max(goal, range[0]), top()) : Math.max(Math.min(goal, range[1]), 0);
    paint(next);
    clearTimeout(later);
    later = setTimeout(choose, 500);
  };

  const drawTools = () => {
    const on = chips().filter(([, change]) => !('date_from' in change));
    const any = on.length || filters.date_from || filters.date_to || filters.person;
    tools.replaceChildren(
      ...on.map(([text, change]) => h('button', { class: 'd-chip', 'aria-label': `Remove filter: ${text}`, onclick: () => apply(change) }, h('span', {}, text), h('span', { 'aria-hidden': 'true' }, '×'))), // prettier-ignore
      any ? h('button', { class: 'd-chip', onclick: reset }, 'Show everything') : '',
      h('button', { class: 'd-tool', onclick: openFilters }, svg(TUNE), 'Days and hours'),
    );
  };

  root.replaceChildren(
    h('div', { class: 'd-chat' }, h('b', { title: name }, name), h('span', {}, `${count(info.message_count, 'message')} from ${num(people.length || info.participants.length)} ${info.participants.length === 1 ? 'person' : 'people'}`), h('a', { class: 'd-tool', href: '#download' }, svg(SAVE), 'Download')), // prettier-ignore
    row,
    h('div', { class: 'd-time' }, h('div', { class: 'd-says' }, h('p', {}, says, extra), tools), plot, ends),
  );
  root.hidden = false;

  return {
    update(next) {
      filters = next;
      clearTimeout(later);
      drawPeople();
      drawTools();
      if (parts.length) paint(asked(), ownDates());
      else says.textContent = ownDates() ?? 'The whole chat';
    },
    timeline(daily) {
      if (!daily?.length) return;
      parts = pieces(daily);
      const most = Math.max(...parts.map((p) => p.n));
      marks = parts.map((p, i) => h('i', { class: p.n ? '' : 'none', style: { '--h': p.n / most, '--i': i / parts.length } })); // prettier-ignore
      grips = ['First day', 'Last day'].map((label, i) => h('span', { class: 'd-grip', role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': String(top()), onkeydown: key(i) })); // prettier-ignore
      plot.replaceChildren(h('div', { class: 'd-bars', 'aria-hidden': 'true' }, marks), ...(parts.length > 1 ? grips : [])); // prettier-ignore
      ends.replaceChildren(h('span', {}, date(info.first_date)), h('span', {}, parts.length > 1 ? 'Drag to choose' : ''), h('span', {}, date(info.last_date))); // prettier-ignore
      paint(asked(), ownDates());
    },
  };
}

// ---- the cards that open the sections of one part
export const ICONS = {
  overview: '<path d="M4 4h6v9H4zM14 11h6v9h-6zM4 17h6v3H4zM14 4h6v3h-6z"/>',
  ask: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  speed: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  bond: '<path d="M12 20s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7.5 4.2 4.2 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z"/>',
  flags: '<path d="M6 21V4M6 5h11l-2.5 4L17 13H6"/>',
  direction: '<path d="M4 17l5-5 4 3 7-8M15 7h5v5"/>',
  humour: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14c1.8 2.6 5.2 2.6 7 0M9 9.5h.01M15 9.5h.01"/>',
  people: EVERYONE,
  replies: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6"/>',
  tone: '<path d="M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12.5h5"/>',
  activity: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  mood: '<path d="M3 13c2-6 4-6 6 0s4 6 6 0 4-6 6 0"/>',
  words: '<path d="M5 19l5-14h1l5 14M7 14h7M18 11v8"/>',
  topics: '<path d="M4 6h7v6H4zM14 6h6v4h-6zM14 13h6v5h-6zM4 15h7v3H4z"/>',
  messages: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
};
export const card = (section, on) =>
  h('a', { href: `#${section.id}`, 'aria-current': on && 'page' }, svg(ICONS[section.id]), h('span', {}, h('b', {}, section.name), h('span', {}, section.asks))); // prettier-ignore
