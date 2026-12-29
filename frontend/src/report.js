// The report: starts with the story, remembers the filters, opens one section at a time and asks the backend only for what that section shows.
import '@fontsource-variable/instrument-sans';
import './style.css';
import './report.css';
import { Gone, call, count, date, h, hourName, saved } from './api.js';
import { face, hideTip, setFaces } from './charts.js';
import { GROUPS, SECTIONS } from './sections.js';
import { story } from './story.js';

const $ = (q) => document.querySelector(q);
const page = $('.r-page');
const nav = $('.r-nav');
const strip = $('.r-filters');
const subs = $('.r-subs');
const STORY = 'shadowtrace-story'; // the chat whose story has been seen in this tab
const dialog = $('.r-dialog');
const chat = saved.get();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']; // prettier-ignore
const EMPTY = { person: '', years: [], months: [], days: [], date_from: '', date_to: '', hour_from: 0, hour_to: 23 };

let info;
let filters = { ...EMPTY };
let kept = new Map(); // answers for the current filters
let whole = new Map(); // answers for the whole chat, for the story
let job = new AbortController();

// ---- asking the backend
const query = (extra, base = filters) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...extra })) {
    if (v === '' || v == null || (k === 'hour_from' && v === 0) || (k === 'hour_to' && v === 23)) continue;
    for (const one of [v].flat()) q.append(k, one);
  }
  return q.size ? `?${q}` : '';
};
const ask = (path, options = {}) => call(`/api/chats/${chat.id}${path}`, { token: chat.token, ...options });
const remember = (store, url, options) => {
  if (!store.has(url)) {
    const answer = ask(url, options);
    answer.catch(() => store.delete(url));
    store.set(url, answer);
  }
  return store.get(url);
};
const ctx = {
  get info() {
    return info;
  },
  get person() {
    return filters.person;
  },
  // sections share answers: the same question is only asked once
  get: (path, extra, method) => remember(kept, `/${path}${query(extra)}`, { method, signal: job.signal }),
  whole: (path, extra, method) => remember(whole, `/${path}${query(extra, EMPTY)}`, { method }),
  get name() {
    return info.filename.replace(/\.(txt|zip|json|csv)$/i, '');
  },
  post: (path, body, extra) =>
    ask(`/${path}${query(extra)}`, {
      method: 'POST',
      signal: job.signal,
      ...(body && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    }),
  file: (path, extra) => ask(`/${path}${query(extra)}`, { raw: true }),
  aiStatus: () => (ctx.status ??= call('/api/ai/status')),
  setPerson: (person) => apply({ person }),
  // the messages of a few days, as they were written
  between: (date_from, date_to) => {
    history.pushState(null, '', '#messages');
    apply({ date_from, date_to });
    window.scrollTo({ top: 0, behavior: 'instant' });
  },
  go: (id, note) => {
    ctx.note = note; // what the next section should start with, such as a word to search for
    if (location.hash === `#${id}`) open();
    else location.hash = id;
  },
  // 03/04 the other way round: every result changes, so the report starts again
  switchDates: async (e) => {
    e.currentTarget.disabled = true;
    const button = e.currentTarget;
    try {
      await ask('/switch-dates', { method: 'POST' });
      sessionStorage.removeItem(STORY);
      location.replace('/report.html');
    } catch (error) {
      button.disabled = false;
      button.textContent = error.message;
    }
  },
  failed,
};

// ---- when something goes wrong
function gone() {
  saved.clear();
  endStory();
  document.body.classList.add('r-gone');
  strip.hidden = subs.hidden = true;
  page.replaceChildren(
    h(
      'section',
      { class: 'r-empty' },
      h('h1', { tabindex: '-1' }, 'This case is closed.'),
      h('p', {}, 'The chat was deleted, or an hour passed without use. Nothing of it is left on the server.'),
      h('div', { class: 'actions' }, h('a', { class: 'btn main', href: '/#upload' }, 'Upload a chat'), h('a', { class: 'btn ghost', href: '/' }, 'Go to the start')), // prettier-ignore
    ),
  );
}
function failed(error, again) {
  if (error.name === 'AbortError') return '';
  if (error instanceof Gone) {
    gone();
    return '';
  }
  return h('div', { class: 'r-sorry', role: 'alert' }, h('p', {}, error.message), again && h('button', { class: 'btn ghost compact', onclick: again }, 'Try again')); // prettier-ignore
}

// ---- the story comes first, once for each chat
let stopStory = null;
function endStory() {
  stopStory?.();
  stopStory = null;
  document.body.classList.remove('s-on');
}
const inStory = () => /^#story/.test(location.hash) || (location.hash.length < 2 && sessionStorage.getItem(STORY) !== chat.id); // prettier-ignore
function tell() {
  endStory();
  turn++; // a section still loading must not appear
  document.body.classList.add('s-on');
  document.title = `The story · ShadowTrace`;
  window.scrollTo({ top: 0, behavior: 'instant' });
  stopStory = story($('.story'), ctx, {
    at: Math.max((parseInt(location.hash.slice(7)) || 1) - 1, 0),
    moved: (i) => history.replaceState(null, '', `#story-${i + 1}`),
    leave: (id) => {
      sessionStorage.setItem(STORY, chat.id);
      ctx.go(id);
    },
    trouble: (error) => {
      endStory();
      page.replaceChildren(failed(error, tell) || '');
    },
  });
}

// ---- sections
const current = () => SECTIONS.find((x) => `#${x.id}` === location.hash) ?? SECTIONS[0];
let turn = 0;
async function open({ focus = true, stay = false } = {}) {
  if (inStory()) return tell();
  if (stopStory) sessionStorage.setItem(STORY, chat.id);
  endStory();
  const mine = ++turn;
  const section = current();
  hideTip();
  for (const a of nav.querySelectorAll('a')) {
    if (a.textContent === section.group) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  }
  const near = SECTIONS.filter((x) => x.group === section.group);
  subs.hidden = near.length < 2 || !section.group;
  subs.replaceChildren(
    ...near.map((x) => h('a', { href: `#${x.id}`, 'aria-current': x === section && 'page' }, x.name)),
  );
  const tab = subs.querySelector('[aria-current]');
  if (tab) subs.scrollLeft = tab.offsetLeft - subs.offsetLeft - 24;
  document.title = `${section.name} · ShadowTrace`;
  const wait = h('div', { class: 'r-wait', role: 'status', 'aria-label': 'Looking for clues' }, h('i'), h('i'), h('i'), h('i')); // prettier-ignore
  const slow = setTimeout(() => mine === turn && page.replaceChildren(wait), stay ? 500 : 120);
  let content;
  try {
    content = await section.load(ctx);
  } catch (error) {
    content = [failed(error, () => open())];
    if (error.name === 'AbortError' || document.body.classList.contains('r-gone')) return clearTimeout(slow);
  }
  if (mine !== turn) return;
  clearTimeout(slow);
  page.replaceChildren(...[content].flat().filter(Boolean));
  if (!stay) window.scrollTo({ top: 0, behavior: 'instant' });
  if (focus && !stay) page.querySelector('h1')?.focus({ preventScroll: true });
}

// ---- filters
function apply(change) {
  filters = { ...filters, ...change };
  job.abort();
  job = new AbortController();
  kept = new Map();
  drawFilters();
  open({ stay: true });
}
const chips = () => {
  const list = [];
  const chip = (text, change) => list.push([text, change]);
  if (filters.date_from || filters.date_to)
    chip(`${date(filters.date_from || info.first_date)} to ${date(filters.date_to || info.last_date)}`, { date_from: '', date_to: '' }); // prettier-ignore
  for (const k of ['years', 'months', 'days']) if (filters[k].length) chip(filters[k].join(', '), { [k]: [] });
  if (filters.hour_from > 0 || filters.hour_to < 23)
    chip(`${hourName(filters.hour_from)} to ${hourName(filters.hour_to + 1)}`, { hour_from: 0, hour_to: 23 });
  return list;
};
function drawFilters() {
  // a few people get buttons, a crowd gets a list
  const few = info.participants.length < 5;
  const pick = (p, text) => h('button', { 'aria-pressed': String(filters.person === p), title: text, onclick: () => apply({ person: p }) }, p && face(p), h('span', {}, text)); // prettier-ignore
  const people = few ? h('div', { class: 'r-choice r-who', role: 'group', 'aria-label': 'Person' }, pick('', 'Everyone'), info.participants.length > 1 && info.participants.map((p) => pick(p, p))) : h('select', { 'aria-label': 'Person', onchange: (e) => apply({ person: e.target.value }) }, h('option', { value: '' }, 'Everyone'), info.participants.map((p) => h('option', { value: p }, p))); // prettier-ignore
  if (!few) people.value = filters.person;
  const on = chips();
  strip.hidden = false;
  strip.replaceChildren(
    few ? people : h('label', { class: 'r-select' }, h('span', {}, 'Looking at'), people),
    h('button', { class: 'btn ghost compact', onclick: openFilters }, 'Dates and hours'),
    ...on.map(([text, change]) => h('button', { class: 'r-chip', 'aria-label': `Remove filter: ${text}`, onclick: () => apply(change) }, text, h('span', { 'aria-hidden': 'true' }, '×'))), // prettier-ignore
    on.length || filters.person ? h('button', { class: 'link', onclick: () => apply({ ...EMPTY }) }, 'Reset') : '',
    h('a', { class: 'btn ghost compact r-get', href: '#download' }, 'Download'),
  );
}
function openFilters() {
  const next = structuredClone(filters);
  const pills = (key, options) =>
    h(
      'div',
      { class: 'r-pills' },
      options.map((o) =>
        h('button', { type: 'button', 'aria-pressed': String(next[key].includes(o)), onclick: (e) => {
          next[key] = next[key].includes(o) ? next[key].filter((x) => x !== o) : [...next[key], o];
          e.currentTarget.setAttribute('aria-pressed', String(next[key].includes(o)));
        } }, String(o)),
      ),
    ); // prettier-ignore
  const day = (key, name) =>
    h('label', {}, name, h('input', { type: 'date', value: next[key], min: info.first_date.slice(0, 10), max: info.last_date.slice(0, 10), onchange: (e) => (next[key] = e.target.value) })); // prettier-ignore
  const hour = (key, name, plus) => {
    const el = h('select', { onchange: (e) => (next[key] = +e.target.value) }, Array.from({ length: 24 }, (_, i) => h('option', { value: String(i) }, hourName(i + plus)))); // prettier-ignore
    el.value = next[key];
    return h('label', {}, name, el);
  };
  const problem = h('p', { class: 'error', role: 'alert', hidden: true });
  const months = MONTHS.filter((m) => info.filters.months.includes(m));
  dialog.replaceChildren(
    h('form', { onsubmit: (e) => {
      e.preventDefault();
      const wrong = (next.date_from && next.date_to && next.date_from > next.date_to && 'The first day comes after the last day.') || (next.hour_from > next.hour_to && 'The first hour comes after the last hour.'); // prettier-ignore
      problem.textContent = wrong || '';
      problem.hidden = !wrong;
      if (wrong) return;
      dialog.close();
      apply(next);
    } },
      h('h2', { id: 'f-title' }, 'Dates and hours'),
      h('div', { class: 'r-pair' }, day('date_from', 'From'), day('date_to', 'To')),
      info.date_order_certain ? '' : h('button', { type: 'button', class: 'link', onclick: ctx.switchDates }, 'Dates look wrong? Switch day and month'),
      info.filters.years.length > 1 ? [h('h3', {}, 'Years'), pills('years', info.filters.years)] : '',
      h('h3', {}, 'Months'), pills('months', months),
      h('h3', {}, 'Days'), pills('days', info.filters.days),
      h('h3', {}, 'Hours'),
      h('div', { class: 'r-pair' }, hour('hour_from', 'From', 0), hour('hour_to', 'Until', 1)),
      problem,
      h('div', { class: 'actions' }, h('button', { class: 'btn main' }, 'Show results'), h('button', { type: 'button', class: 'btn ghost', onclick: () => dialog.close() }, 'Cancel')),
    ),
  ); // prettier-ignore
  dialog.showModal();
}

// ---- deleting
$('[data-delete]').addEventListener('click', () => {
  const sorry = h('p', { class: 'error', role: 'alert', hidden: true });
  dialog.replaceChildren(
    h('h2', { id: 'f-title' }, 'Delete this chat?'),
    h('p', { class: 'summary' }, 'The chat and everything found in it are removed from the server now. This can’t be undone. The file on your own device stays.'), // prettier-ignore
    sorry,
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn main', onclick: async () => {
        try {
          await ask('', { method: 'DELETE' });
        } catch (error) {
          if (!(error instanceof Gone)) return ((sorry.textContent = error.message), (sorry.hidden = false));
        }
        saved.clear();
        location.href = '/';
      } }, 'Delete it'),
      h('button', { class: 'btn ghost', onclick: () => dialog.close() }, 'Keep it'),
    ),
  ); // prettier-ignore
  dialog.showModal();
});
dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());

// ---- start
async function start() {
  if (!chat) return gone();
  try {
    info = await ask('');
  } catch (error) {
    if (error instanceof Gone) return gone();
    return page.replaceChildren(failed(error, start));
  }
  // people are listed, and get their colours, by how much they write
  const ranked = await ctx.whole('people').then((p) => [...p.participants].sort((a, b) => b.messages - a.messages).map((x) => x.name), () => []); // prettier-ignore
  info.participants = [...new Set([...ranked, ...info.participants])];
  setFaces(info.participants);
  $('.r-chat b').textContent = ctx.name;
  $('.r-chat span').textContent = `${count(info.message_count, 'message')}, ${date(info.first_date)} to ${date(info.last_date)}`; // prettier-ignore
  nav.replaceChildren(...GROUPS.map((g) => h('a', { href: `#${SECTIONS.find((x) => x.group === g).id}` }, g)));
  drawFilters();
  addEventListener('hashchange', () => open());
  open({ focus: false });
}
start();
