// A glass calendar for choosing one day, or a first and a last day. Days are written as 2024-03-09 everywhere.
import { count, date, h } from './api.js';
import { svg } from './deck.js';

const DAY = 864e5;
const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const pad = (n) => String(n).padStart(2, '0');
const time = (day) => Date.parse(`${day}T00:00:00Z`);
const plus = (day, n) => new Date(time(day) + n * DAY).toISOString().slice(0, 10);
const lastOf = (month) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
const monthOn = (month, n) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7); // prettier-ignore
const name = (month, options) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(time(`${month}-01`)); // prettier-ignore

// first, last: the days of the chat. daily: a promise of [{ date, messages }]. picked(from, to) runs after every choice.
export function calendar({ first, last, from = '', to = '', range = false, daily, picked }) {
  let view = 'Days';
  let month = (from || to || last).slice(0, 7);
  let at = from || to || last; // the day the arrow keys start from
  let over = ''; // the day under the mouse, while the last day is still open
  let written = null; // messages on each day
  const held = (day) => (day < first ? first : day > last ? last : day);

  const title = h('h3', { class: 'c-title', 'aria-live': 'polite' });
  const body = h('div', { class: 'c-body' });
  const says = h('p', { class: 'c-says', role: 'status' });
  const clear = h('button', { type: 'button', class: 'c-clear', onclick: () => choose('', '') }, range ? 'Whole chat' : 'Any day'); // prettier-ignore
  const arrow = (n, path) => h('button', { type: 'button', class: 'c-arrow', onclick: () => turn(n) }, svg(path));
  const back = arrow(-1, '<path d="M14.5 5.5L8 12l6.5 6.5"/>');
  const next = arrow(1, '<path d="M9.5 5.5L16 12l-6.5 6.5"/>');
  const tabs = ['Days', 'Months'].map((text) => h('button', { type: 'button', onclick: () => ((view = text), draw()) }, text)); // prettier-ignore

  function turn(n) {
    month = monthOn(month, view === 'Days' ? n : n * 12);
    if (month < first.slice(0, 7)) month = first.slice(0, 7);
    if (month > last.slice(0, 7)) month = last.slice(0, 7);
    draw(n);
  }
  function choose(a, b) {
    [from, to, over] = [a, b, ''];
    paint();
    picked(from, to);
  }
  function pick(day) {
    at = day;
    if (!range) choose(day, day);
    else if (from && !to && day >= from) choose(from, day);
    else choose(day, '');
  }

  // ---- the days of one month, or the months of one year
  const dayButton = (day) => h('button', { type: 'button', 'data-day': day, disabled: day < first || day > last, onclick: () => pick(day) }, String(+day.slice(8))); // prettier-ignore
  const days = () => [
    h('div', { class: 'c-week', 'aria-hidden': 'true' }, LETTERS.map((x) => h('span', {}, x))),
    h('div', { class: 'c-days', style: { '--skip': ((new Date(time(`${month}-01`)).getUTCDay() + 6) % 7) + 1 } }, Array.from({ length: lastOf(month) }, (_, i) => dayButton(`${month}-${pad(i + 1)}`))),
  ]; // prettier-ignore
  const months = () =>
    h('div', { class: 'c-months' }, Array.from({ length: 12 }, (_, i) => {
      const m = `${month.slice(0, 4)}-${pad(i + 1)}`;
      return h('button', { type: 'button', 'aria-label': name(m, { month: 'long', year: 'numeric' }), 'aria-current': m === month ? 'date' : null, disabled: m < first.slice(0, 7) || m > last.slice(0, 7), onclick: () => {
        [month, view] = [m, 'Days'];
        draw();
        body.querySelector('[tabindex="0"]')?.focus();
      } }, name(m, { month: 'short' }));
    })); // prettier-ignore

  function draw(way = 0) {
    const year = month.slice(0, 4);
    const inDays = view === 'Days';
    for (const t of tabs) t.setAttribute('aria-pressed', String(t.textContent === view));
    title.replaceChildren(...(inDays ? [name(month, { month: 'long' }), ' ', h('span', {}, year)] : [year]));
    back.ariaLabel = inDays ? 'Month before' : 'Year before';
    next.ariaLabel = inDays ? 'Next month' : 'Next year';
    back.disabled = inDays ? month <= first.slice(0, 7) : year <= first.slice(0, 4);
    next.disabled = inDays ? month >= last.slice(0, 7) : year >= last.slice(0, 4);
    body.replaceChildren(...[inDays ? days() : months()].flat());
    body.style.setProperty('--way', way);
    body.classList.remove('c-in');
    void body.offsetWidth; // so that the slide starts again
    body.classList.add('c-in');
    if (inDays) paint();
  }

  // ---- what is chosen
  function paint() {
    const open = range && from && !to;
    const a = from || (to && first);
    const b = open ? (over > from ? over : from) : to;
    const buttons = [...body.querySelectorAll('[data-day]')];
    if (at.slice(0, 7) !== month) at = held(`${month}-01`);
    for (const el of buttons) {
      const day = el.dataset.day;
      const n = written?.get(day) ?? 0;
      const end = day === from || day === to;
      el.classList.toggle('c-end', end);
      el.classList.toggle('c-in-range', !!a && day >= a && day <= b && a !== b);
      el.classList.toggle('c-first', day === a);
      el.classList.toggle('c-last', day === b);
      el.classList.toggle('c-wrote', n > 0);
      el.setAttribute('aria-pressed', String(end || (!open && !!a && day >= a && day <= b)));
      el.ariaLabel = `${date(day, 'long')}${written ? `, ${n ? count(n, 'message') : 'no messages'}` : ''}`;
      el.setAttribute('tabindex', day === at ? '0' : '-1');
    }
    clear.hidden = !from && !to;
    if (!a) says.textContent = range ? 'Pick the first day' : 'Pick a day';
    else if (open) says.textContent = `From ${date(from)}. Now pick the last day.`;
    else says.textContent = a === b ? date(a) : `${date(a)} to ${date(b)}`;
  }

  body.addEventListener('pointerover', (e) => {
    const day = e.target.closest('[data-day]')?.dataset.day;
    if (e.pointerType !== 'mouse' || !range || !from || to || !day || day === over) return;
    over = day;
    paint();
  });
  body.addEventListener('pointerleave', () => over && ((over = ''), paint()));
  body.addEventListener('keydown', (e) => {
    if (!e.target.dataset.day) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const leaf = { PageUp: -1, PageDown: 1 }[e.key];
    if (!step && !leaf) return;
    e.preventDefault();
    if (step) at = held(plus(at, step));
    else {
      const m = monthOn(at.slice(0, 7), leaf);
      at = held(`${m}-${pad(Math.min(+at.slice(8), lastOf(m)))}`);
    }
    if (at.slice(0, 7) !== month) {
      const way = at.slice(0, 7) > month ? 1 : -1;
      month = at.slice(0, 7);
      draw(way);
    } else paint();
    body.querySelector(`[data-day="${at}"]`).focus();
  });
  daily?.then(
    (list) => {
      written = new Map(list.map((d) => [String(d.date).slice(0, 10), d.messages]));
      if (view === 'Days') paint();
    },
    () => {}, // without it there are simply no dots
  );

  draw();
  return h('div', { class: 'c-cal', role: 'group', 'aria-label': range ? 'Choose the first and the last day' : 'Choose a day' },
    h('div', { class: 'c-top' }, h('div', { class: 'c-tabs' }, tabs), h('p', { class: 'c-key' }, 'Has messages')),
    h('div', { class: 'c-head' }, title, back, next),
    body,
    h('div', { class: 'c-foot' }, says, clear),
  ); // prettier-ignore
}

// A button that shows the chosen day and opens the calendar under it.
export function dayButton({ label, empty, picked, ...options }) {
  const text = h('span', {}, empty);
  const button = h('button', { type: 'button', class: 'c-open', 'aria-expanded': 'false', onclick: () => (sheet.hidden ? open() : close()) }, svg('<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4"/>'), h('span', { class: 'c-label' }, label), text); // prettier-ignore
  const outside = (e) => !box.contains(e.target) && close(false);
  const close = (focus = true) => {
    sheet.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    removeEventListener('pointerdown', outside);
    if (focus) button.focus();
  };
  const open = () => {
    sheet.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    addEventListener('pointerdown', outside);
    // stay inside the page on the right
    sheet.style.left = '0px';
    const room = document.documentElement.clientWidth - 16 - sheet.getBoundingClientRect().right;
    sheet.style.left = `${Math.min(room, 0)}px`;
    // and clear of the bar above it and the phone menu below it
    const menu = document.querySelector('.r-nav').getBoundingClientRect();
    const floor = menu.top > innerHeight / 2 ? menu.top : innerHeight;
    const low = sheet.getBoundingClientRect().bottom + 12 - floor;
    if (low > 0) scrollBy({ top: low, behavior: 'instant' });
    sheet.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
  };
  const sheet = h('div', { class: 'c-sheet', hidden: true }, calendar({ ...options, picked: (day) => {
    text.textContent = day ? date(day) : empty;
    close();
    picked(day);
  } })); // prettier-ignore
  const box = h('div', { class: 'c-box', onkeydown: (e) => e.key === 'Escape' && !sheet.hidden && (e.stopPropagation(), close()) }, button, sheet); // prettier-ignore
  return box;
}
