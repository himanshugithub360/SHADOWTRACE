// Talks to the backend, and the small helpers the upload window and the report share.
const API = import.meta.env.VITE_API_URL ?? '';

export class Gone extends Error {} // the chat was deleted, or an hour passed

export async function call(path, { token, raw, ...options } = {}) {
  let res;
  const headers = { ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    res = await fetch(API + path, { ...options, headers });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('ShadowTrace can’t be reached. Check your connection and try again.');
  }
  if (res.ok && raw) return res.blob();
  if (res.status === 204) return null;
  const body = await res.json().catch(() => null);
  if (res.ok && body) return body;
  if (typeof body?.detail === 'string') throw new (res.status === 404 ? Gone : Error)(body.detail);
  throw new Error('ShadowTrace isn’t answering right now. Please try again in a few minutes.');
}

// The open chat is remembered for this browser tab only, so the report survives a reload.
const KEY = 'shadowtrace-chat';
export const saved = {
  get: () => {
    try {
      return JSON.parse(sessionStorage.getItem(KEY));
    } catch {
      return null;
    }
  },
  set: (chat) => sessionStorage.setItem(KEY, JSON.stringify(chat)),
  clear: () => sessionStorage.removeItem(KEY),
};

// Everything from a chat goes in as text, never as HTML.
export const h = (tag, props = {}, ...inside) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [name, value] of Object.entries(v)) el.style.setProperty(name, value);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...inside.flat(Infinity).filter((x) => x != null && x !== false));
  return el;
};

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
export const num = (n) => (n == null ? 'None' : number.format(n));
export const count = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
export const hourName = (x) => (x % 24 === 0 ? 'midnight' : x === 12 ? 'noon' : `${x % 12 || 12}\u00a0${x < 12 ? 'am' : 'pm'}`); // prettier-ignore
const formats = {
  day: { day: 'numeric', month: 'short', year: 'numeric' },
  short: { day: 'numeric', month: 'short' },
  long: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  month: { month: 'short', year: 'numeric' },
  plain: { day: 'numeric', month: 'long' },
  time: { hour: '2-digit', minute: '2-digit' },
};
for (const k in formats) formats[k] = new Intl.DateTimeFormat('en-GB', { ...formats[k], timeZone: 'UTC' });
export const date = (value, style = 'day') =>
  formats[style].format(new Date(String(value).length > 10 ? `${String(value).slice(0, 19)}Z` : `${value}T00:00:00Z`));
export const minutes = (m) =>
  m == null ? 'No replies' : m < 1 ? 'under a minute' : m < 90 ? `${num(m)} min` : `${num(m / 60)} hours`;

// The three busiest hours in a row: [first hour, their messages]
export const busiest = (hours) => {
  const three = hours.map((v, i) => v + hours[(i + 1) % 24] + hours[(i + 2) % 24]);
  const most = Math.max(...three);
  return [three.indexOf(most), most];
};
