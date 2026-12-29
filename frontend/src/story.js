// The story: one finding on each screen, before the full report. It always tells the whole chat, whatever the filters say.
import './story.css';
import { Gone, busiest, count, date, h, hourName, minutes, num } from './api.js';
import { columns, face, hideTip } from './charts.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const cut = (text, n) => (text.length > n ? `${text.slice(0, n).trimEnd()}…` : text);
const list = (rows, key) => Object.fromEntries((rows ?? []).map((r) => [r.user, r[key]]));

// circles whose areas are the shares, placed so that they touch: returns [{ x, y, r }] and the size of the whole
export function pack(shares, gap = 0.012) {
  const r = shares.map((v) => Math.sqrt(v / Math.PI));
  const put = [];
  r.forEach((size, i) => {
    if (i === 0) return put.push({ x: 0, y: 0, r: size });
    const spots = i === 1 ? [{ x: r[0] + size + gap, y: 0 }] : [];
    for (let a = 0; a < i; a++)
      for (let b = a + 1; b < i; b++) {
        const [A, B] = [put[a], put[b]];
        const [ra, rb] = [A.r + size + gap, B.r + size + gap];
        const d = Math.hypot(B.x - A.x, B.y - A.y);
        if (d > ra + rb) continue;
        const along = (ra * ra - rb * rb + d * d) / (2 * d);
        const off = Math.sqrt(Math.max(ra * ra - along * along, 0));
        const [ux, uy] = [(B.x - A.x) / d, (B.y - A.y) / d];
        for (const s of [1, -1]) spots.push({ x: A.x + ux * along - uy * off * s, y: A.y + uy * along + ux * off * s });
      }
    const free = spots.filter((p) => put.every((c) => Math.hypot(c.x - p.x, c.y - p.y) >= c.r + size + gap - 1e-6));
    const mid = put.reduce((m, c) => ({ x: m.x + c.x / i, y: m.y + c.y / i }), { x: 0, y: 0 });
    const far = (p) => Math.hypot(p.x - mid.x, p.y - mid.y);
    put.push({ ...free.sort((p, q) => far(p) - far(q))[0], r: size });
  });
  // turn the group so that the first two lean instead of standing in a row
  const [c, s] = [Math.cos(0.5), Math.sin(0.5)];
  for (const p of put) [p.x, p.y] = [p.x * c - p.y * s, p.x * s + p.y * c];
  const left = Math.min(...put.map((p) => p.x - p.r));
  const top = Math.min(...put.map((p) => p.y - p.r));
  const w = Math.max(...put.map((p) => p.x + p.r)) - left;
  const t = Math.max(...put.map((p) => p.y + p.r)) - top;
  return { w, t, spots: put.map((p) => ({ x: (p.x - p.r - left) / w, y: (p.y - p.r - top) / t, d: (2 * p.r) / w })) };
}

// ---- the screens. Each gets the answers and returns { tone, title, text, art }, or nothing when there is nothing to tell.
const SCREENS = [
  function who({ people }) {
    if (!people?.participants.length) return;
    const ranked = [...people.participants].sort((a, b) => b.messages - a.messages);
    const all = ranked.reduce((a, p) => a + p.messages, 0);
    const lead = ranked[0];
    const shown = ranked.length > 5 ? ranked.slice(0, 4) : ranked;
    const rest = ranked.slice(shown.length);
    const items = shown.map((p) => ({ name: p.name, share: p.messages / all }));
    if (rest.length) items.push({ name: `${rest.length} others`, share: rest.reduce((a, p) => a + p.messages, 0) / all, group: true }); // prettier-ignore
    items.sort((a, b) => b.share - a.share);
    const [starts, reply] = [list(people.conversation_starters, 'conversations'), list(people.average_reply_minutes, 'minutes')]; // prettier-ignore
    const intro = ranked.length > 1 ? `${num(lead.messages)} of ${count(all, 'message')}. Choose a person to see their side.` : `All ${count(all, 'message')} are theirs.`; // prettier-ignore
    const text = h('p', { role: 'status' }, intro);
    const { w, t, spots } = pack(items.map((i) => i.share));
    const art = h(
      'div',
      { class: 's-circles', style: { '--ratio': w / t } },
      items.map((it, i) => {
        const inside = [h('b', {}, `${Math.round(it.share * 100)}%`), h('span', {}, it.name)];
        const style = { left: `${spots[i].x * 100}%`, top: `${spots[i].y * 100}%`, width: `${spots[i].d * 100}%`, '--d': spots[i].d * 100, '--i': i }; // prettier-ignore
        if (it.group || ranked.length < 2)
          return h('div', { class: `s-circle ${it.group ? 'rest' : ''}`, style }, inside);
        const p = ranked.find((x) => x.name === it.name);
        return h('button', { class: 's-circle', style, 'aria-pressed': 'false', title: it.name, onclick: (e) => {
          const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
          for (const b of art.querySelectorAll('button')) b.setAttribute('aria-pressed', String(on && b === e.currentTarget));
          const m = reply[p.name];
          text.textContent = on ? `${cut(p.name, 40)} wrote ${count(p.messages, 'message')}, started ${count(starts[p.name] ?? 0, 'conversation')}${m == null ? '.' : ` and usually answers in ${minutes(m)}.`}` : intro;
        } }, inside); // prettier-ignore
      }),
    );
    return { tone: 'ivory', title: ranked.length > 1 ? `${cut(lead.name, 26)} keeps this chat going.` : `${cut(lead.name, 26)} is on the case alone.`, text, art }; // prettier-ignore
  },
  function when({ activity }) {
    if (!activity) return;
    const hours = Array(24).fill(0);
    for (const x of activity.by_hour) hours[x.hour] = x.messages;
    const all = hours.reduce((a, b) => a + b, 0);
    if (all < 20) return;
    const [start, most] = busiest(hours);
    const peak = hours.indexOf(Math.max(...hours));
    const hot = [0, 1, 2].map((i) => (start + i) % 24);
    const art = columns(
      hours.map((v, i) => ({ value: v, top: hot.includes(i), tip: [count(v, 'message'), `${hourName(i)} to ${hourName(i + 1)}`] })), // prettier-ignore
      { label: `Messages by hour, most at ${hourName(peak)}`, ends: ['Midnight', '6 am', 'Noon', '6 pm', '11 pm'], tall: Math.round(Math.min(innerHeight * (innerWidth < 760 ? 0.33 : 0.48), 440)) }, // prettier-ignore
    );
    return { tone: 'navy', title: `${hourName(peak).replace(/^./, (c) => c.toUpperCase())} is ${most / all < 0.2 ? 'the busiest hour' : 'when it happens'}.`, text: `${Math.round((most / all) * 100)}% of everything is said between ${hourName(start)} and ${hourName((start + 3) % 24)}.`, art }; // prettier-ignore
  },
  function answers({ people }) {
    const rows = (people?.average_reply_minutes ?? []).filter((r) => r.minutes != null).sort((a, b) => a.minutes - b.minutes); // prettier-ignore
    if (rows.length < 2) return;
    const shown = rows.length > 5 ? [...rows.slice(0, 4), rows.at(-1)] : rows;
    const most = rows.at(-1).minutes || 1;
    const art = h(
      'ol',
      { class: 's-race' },
      shown.map((r, i) => h('li', { style: { '--w': r.minutes / most, '--i': i } }, h('span', {}, face(r.user), h('em', {}, r.user)), h('div', {}, h('i'), h('b', {}, minutes(r.minutes))))), // prettier-ignore
    );
    return { tone: 'mist', title: `${cut(rows[0].user, 26)} answers first.`, text: rows.length > 5 ? 'The average time to answer: the four fastest, and the slowest.' : 'The average time to answer.', art }; // prettier-ignore
  },
  function day({ overview, day }) {
    const best = overview?.best;
    if (!best || best.messages < 5 || !day?.messages.length) return;
    const art = h(
      'ul',
      { class: 's-talk' },
      day.messages.slice(0, 4).map((m, i) => h('li', { style: { '--i': i } }, face(m.user), h('div', {}, h('b', {}, m.user), h('p', {}, cut(m.message, 110))))), // prettier-ignore
    );
    return { tone: 'blue', title: `${date(best.date, 'plain')} was the big one.`, text: `${count(best.messages, 'message')} in one day, more than on any other. This is how it began.`, art }; // prettier-ignore
  },
  function words({ talk }, ctx) {
    const top = talk?.cloud.slice(0, 16) ?? [];
    if (top.length < 5) return;
    const [most, least] = [top[0].count, top.at(-1).count];
    const spread = top.map((w, i) => [w, (i * 7) % 16]).sort((a, b) => a[1] - b[1]).map(([w]) => w); // prettier-ignore
    const art = h(
      'div',
      { class: 's-words' },
      spread.map((w, i) => h('button', { style: { '--s': (w.count - least) / (most - least || 1), '--i': i }, class: w === top[0] ? 'top' : '', title: count(w.count, 'time'), onclick: () => ctx.go('messages', { q: w.word }) }, w.word)), // prettier-ignore
    );
    return { tone: 'ink', title: `“${top[0].word}” comes up again and again.`, text: `Said ${count(most, 'time')}. Choose a word to read the messages behind it.`, art }; // prettier-ignore
  },
  function mood({ mood }) {
    if (!mood?.sentiment.length) return;
    const share = Object.fromEntries(mood.sentiment.map((x) => [x.sentiment, x.percent]));
    const [warm, cold] = [Math.round(share.Positive ?? 0), Math.round(share.Negative ?? 0)];
    const art = h(
      'div',
      { class: 's-mood' },
      h('div', { class: 's-dots', role: 'img', 'aria-label': `${warm} warm, ${100 - warm - cold} neutral and ${cold} cold in every hundred` }, Array.from({ length: 100 }, (_, i) => h('i', { class: i < warm ? 'warm' : i >= 100 - cold ? 'cold' : '', style: { '--i': i } }))), // prettier-ignore
      h('ul', {}, [['warm', 'Warm', warm], ['', 'Neutral', Math.round(share.Neutral ?? 0)], ['cold', 'Cold', cold]].map(([k, name, v]) => h('li', {}, h('i', { class: k }), h('b', {}, `${v}%`), name))), // prettier-ignore
    );
    const title = warm >= cold ? (warm ? `${warm}% of this chat is warm.` : 'This chat stays neutral.') : `Cold words win, ${cold}% to ${warm}%.`; // prettier-ignore
    return {
      tone: 'ivory',
      title,
      text: 'Imagine only a hundred messages. A computer judged the tone, so jokes can fool it.',
      art,
    };
  },
  function emoji({ talk }) {
    const [first, ...others] = talk?.emoji ?? [];
    if (!first) return;
    const sums = {};
    for (const x of talk.emoji_by_person) for (const [n, v] of Object.entries(x.values)) sums[n] = (sums[n] ?? 0) + v;
    const fan = Object.keys(sums).sort((a, b) => sums[b] - sums[a])[0];
    const art = h('div', { class: 's-emoji' }, h('strong', {}, first.emoji), others.length ? h('ul', {}, others.slice(0, 4).map((e) => h('li', {}, h('span', {}, e.emoji), h('b', {}, num(e.count))))) : ''); // prettier-ignore
    return { tone: 'navy', title: 'One emoji says it all.', text: `Sent ${count(first.count, 'time')}.${fan && Object.keys(sums).length > 1 ? ` ${cut(fan, 26)} uses the most emoji.` : ''}`, art }; // prettier-ignore
  },
  function score({ quality }, ctx) {
    if (!quality) return;
    const goal = Math.round(quality.score);
    const big = h('b', { 'aria-hidden': 'true' }, String(goal));
    if (!calm.matches) {
      const from = performance.now();
      const up = (now) => {
        const t = Math.min(Math.max(now - from - 250, 0) / 1400, 1);
        big.textContent = Math.round(goal * (1 - (1 - t) ** 3));
        if (t < 1) requestAnimationFrame(up);
      };
      requestAnimationFrame(up);
    }
    return { tone: 'end', title: h('span', { class: 's-score' }, big, h('span', { class: 's-hide' }, `${goal} out of 100. `), 'Case closed.'), text: 'Your conversation score, out of 100: warmth, quick replies, kind words, steady contact and shared talking.', art: null }; // prettier-ignore
  },
];

// ---- loading, moving, leaving
export function story(root, ctx, { at = 0, moved, leave, trouble }) {
  let screens = [];
  let now = -1;
  let over = false;
  const bars = h('div', { class: 's-bars' });
  const stage = h('div', { class: 's-stage' });
  const back = h('button', { class: 'btn s-quiet s-step', 'aria-label': 'Previous clue', onclick: () => go(now - 1) });
  back.innerHTML =
    '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 3.5L6 10l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const onward = () => (now === screens.length - 1 ? leave('overview') : go(now + 1)); // the dashboard follows the last clue
  const next = h('button', { class: 'btn s-main', onclick: onward });
  const all = h('button', {
    class: 'btn s-quiet',
    onclick: () => leave(now === screens.length - 1 ? 'ask' : 'overview'),
  });
  const place = h('span', { class: 's-place' });
  const wrong = !ctx.info.date_order_certain && h('button', { class: 'link s-dates', onclick: ctx.switchDates }, 'Dates look wrong? Switch day and month'); // prettier-ignore
  const foot = h('div', { class: 's-foot', hidden: true }, next, back, all, place, wrong);
  root.replaceChildren(
    h('div', { class: 's-head' }, h('a', { class: 'brand', href: '/', 'aria-label': 'ShadowTrace home' }, document.querySelector('.r-head .brand svg').cloneNode(true), h('span', {}, h('b', {}, 'SHADOWTRACE'))), h('span', { class: 's-name' }, ctx.name)), // prettier-ignore
    bars,
    stage,
    h('div', { class: 's-edge', 'aria-hidden': 'true' }, h('i'), h('i')),
    foot,
  );
  root.dataset.tone = 'ivory';
  root.hidden = false;

  function go(i, { focus = true } = {}) {
    if (over || i < 0 || i >= screens.length || i === now) return;
    hideTip();
    const forward = i > now;
    const first = now < 0;
    now = i;
    const s = screens[i]();
    const title = h('h1', { tabindex: '-1' }, s.title);
    const el = h('section', { class: `s-screen ${s.tone} ${first ? '' : forward ? 'in' : 'back'}` }, h('div', { class: 's-say' }, title, typeof s.text === 'string' ? h('p', {}, s.text) : s.text), s.art && h('div', { class: 's-art' }, s.art)); // prettier-ignore
    // the old screen stays under the new one until it is covered
    while (stage.children.length > 1) stage.firstChild.remove();
    const old = stage.firstChild;
    stage.append(el);
    if (old) {
      old.inert = true;
      setTimeout(() => old.remove(), calm.matches ? 0 : 650);
    }
    root.dataset.tone = s.tone;
    window.scrollTo({ top: 0, behavior: 'instant' });
    [...bars.children].forEach((b, n) => {
      b.classList.toggle('on', n <= i);
      if (n === i) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    back.hidden = i === 0;
    next.textContent = i === screens.length - 1 ? 'See all the numbers' : 'Next clue';
    all.textContent = i === screens.length - 1 ? 'Ask the detective' : 'All the numbers';
    place.textContent = `Clue ${i + 1} of ${screens.length}`;
    root.classList.toggle('s-first', i === 0);
    delete root.dataset.side;
    if (focus) title.focus({ preventScroll: true });
    moved(i);
  }

  const key = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('.r-cols')) return;
    if (e.key === 'ArrowRight' && now >= 0) onward();
    if (e.key === 'ArrowLeft') go(now - 1);
  };
  // the right half of the screen goes on, the left half goes back; what can be used by itself keeps its own click
  const OWN = 'a, button, summary, input, select, .s-head, .s-foot';
  let slid = 0; // when a finger last moved the story, so that the same touch doesn't count twice
  const half = (e) => {
    if (now < 0 || e.target.closest(OWN)) return '';
    const side = e.clientX < root.clientWidth / 2 ? 'left' : 'right';
    return side === 'left' && now === 0 ? '' : side;
  };
  let pressed = [0, 0]; // sliding along a chart reads its values and is no click
  const press = (e) => (pressed = [e.clientX, e.clientY]);
  const click = (e) => {
    if (Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 10) return;
    if (performance.now() - slid < 400 || !getSelection().isCollapsed) return;
    const side = half(e);
    if (side) side === 'left' ? go(now - 1) : onward();
  };
  const point = (e) => {
    if (e.pointerType === 'mouse') root.dataset.side = half(e);
  };
  root.addEventListener('pointerdown', press);
  root.addEventListener('click', click);
  root.addEventListener('pointermove', point);
  let from = null;
  const down = (e) => (from = e.touches.length === 1 && !e.target.closest('.r-cols') ? [e.touches[0].clientX, e.touches[0].clientY] : null); // prettier-ignore
  const up = (e) => {
    if (!from) return;
    const [x, y] = [e.changedTouches[0].clientX - from[0], e.changedTouches[0].clientY - from[1]];
    from = null;
    if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y) * 1.5) {
      slid = performance.now();
      x < 0 ? onward() : go(now - 1);
    }
  };
  addEventListener('keydown', key);
  root.addEventListener('touchstart', down, { passive: true });
  root.addEventListener('touchend', up, { passive: true });

  (async () => {
    const wait = h('div', { class: 's-wait', role: 'status' }, h('p', {}, `Reading ${count(ctx.info.message_count, 'message')}`), h('i')); // prettier-ignore
    stage.replaceChildren(wait);
    const jobs = {
      people: ctx.whole('people'),
      activity: ctx.whole('activity'),
      overview: ctx.whole('overview').then((o) => ({ best: o.daily.reduce((a, b) => (b.messages > (a?.messages ?? 0) ? b : a), null) })), // prettier-ignore
      talk: ctx.whole('conversations', { frequency: 'W' }),
      mood: ctx.whole('mood', { frequency: 'W' }),
      quality: ctx.whole('ai/quality', {}, 'POST'),
    };
    jobs.day = jobs.overview.then(({ best }) => (best ? ctx.whole('messages', { on: best.date.slice(0, 10), limit: 4 }) : null)); // prettier-ignore
    let done = 0;
    const got = {};
    const errors = [];
    await Promise.all(
      Object.entries(jobs).map(async ([k, job]) => {
        try {
          got[k] = await job;
        } catch (error) {
          errors.push(error);
        }
        wait.lastChild.style.setProperty('--w', ++done / Object.keys(jobs).length);
      }),
    );
    if (over) return;
    const stop = errors.find((e) => e instanceof Gone) ?? (errors.length === Object.keys(jobs).length && errors[0]); // prettier-ignore
    if (stop) return trouble(stop);
    // a screen is drawn when it is shown, but only counted when it has something to say
    screens = SCREENS.filter((make) => make(got, ctx)).map((make) => () => make(got, ctx));
    if (!screens.length) return leave('overview');
    bars.replaceChildren(
      ...screens.map((_, i) => h('button', { 'aria-label': `Clue ${i + 1}`, onclick: () => go(i) })),
    );
    foot.hidden = false;
    stage.replaceChildren();
    go(Math.min(at, screens.length - 1), { focus: false });
  })();

  return () => {
    over = true;
    hideTip();
    removeEventListener('keydown', key);
    root.removeEventListener('pointerdown', press);
    root.removeEventListener('click', click);
    root.removeEventListener('pointermove', point);
    delete root.dataset.side;
    root.removeEventListener('touchstart', down);
    root.removeEventListener('touchend', up);
    root.hidden = true;
    root.replaceChildren();
  };
}
