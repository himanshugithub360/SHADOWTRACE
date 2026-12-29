// The Summary: the whole chat on one page of glass.
import { pairOf } from './bond.js';
import { busiest, count, date, h, hourName, minutes, num } from './api.js';
import { columns, face, line } from './charts.js';
import { ICONS, pieces, svg } from './deck.js';
import { FREQ, axis, choice, cut, facts, hourRange, hoursOf, live, more, none, panel, period, span, top, whole, written } from './sections.js'; // prettier-ignore

const NS = 'http://www.w3.org/2000/svg';
const draw = (tag, props, ...inside) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...inside);
  return el;
};
const curve = (p) => p.reduce((s, [x, y], i) => (i ? `${s}C${(p[i - 1][0] + x) / 2} ${p[i - 1][1]} ${(p[i - 1][0] + x) / 2} ${y} ${x} ${y}` : `M${x} ${y}`), ''); // prettier-ignore

const spark = (values, tone) => {
  if (values.length < 3) return '';
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const at = values.map((v, i) => [5 + (i / (values.length - 1)) * 250, 48 - ((v - low) / (high - low || 1)) * 40]);
  const [x, y] = at.at(-1);
  return draw('svg', { viewBox: '0 0 262 56', class: `g-spark ${tone}`, 'aria-hidden': 'true' }, draw('path', { d: curve(at), pathLength: 1 }), draw('circle', { cx: x, cy: y, r: 5 })); // prettier-ignore
};

const ring = (score) => {
  const c = (r, name, props = {}) => draw('circle', { cx: 120, cy: 120, r, class: name, pathLength: 100, ...props });
  const part = { 'stroke-dasharray': `${score} 100`, transform: 'rotate(-90 120 120)' };
  return h('div', { class: 'g-ring' },
    draw('svg', { viewBox: '0 0 240 240', 'aria-hidden': 'true' }, c(94, 'rail'), c(107, 'edge'), draw('g', { transform: 'translate(0 7)' }, c(94, 'deep', part)), c(94, 'top', part), c(101, 'shine', part)),
    h('div', {}, h('b', {}, String(score)), h('span', {}, 'out of 100'))); // prettier-ignore
};
const byHour = (hours, start, peak) => {
  const mine = [0, 1, 2].map((n) => (start + n) % 24);
  const share = Math.round((mine.reduce((s, i) => s + hours[i], 0) / (hours.reduce((a, b) => a + b, 0) || 1)) * 100); // prettier-ignore
  return panel({ title: `Most alive at ${hourName(peak)}`, note: 'Messages in every hour of the day', size: 's8', controls: h('dl', { class: 'g-duo' }, h('div', {}, h('dt', {}, 'Busiest'), h('dd', {}, span(start))), h('div', {}, h('dt', {}, 'Share'), h('dd', {}, `${share}%`))) },
    columns(hours.map((v, i) => ({ value: v, top: mine.includes(i), tip: [count(v, 'message'), `${hourName(i)} to ${hourName(i + 1)}`] })), { label: `Messages by hour, busiest from ${span(start)}`, ends: ['Midnight', '6 am', 'Noon', '6 pm', '11 pm'], tall: 340 }),
    more('activity', 'See every hour')); // prettier-ignore
};

const small = (title, icon, value, unit, tag, chart, link) =>
  h('a', { class: 'r-panel g-small s3', href: `#${link}` },
    h('span', { class: 'g-row' }, h('b', {}, title), svg(ICONS[icon])),
    h('strong', {}, value, unit && h('small', {}, ` ${unit}`)),
    tag ? h('span', { class: 'g-tag' }, tag) : '',
    chart); // prettier-ignore

// how the last thirty days compare with the thirty before them
const change = (daily, whole) => {
  if (!whole || !daily.length) return '';
  const end = Date.parse(daily.at(-1).date.slice(0, 10));
  const age = (d) => (end - Date.parse(d.date.slice(0, 10))) / 864e5;
  if (age(daily[0]) < 59) return '';
  const sum = (a, b) => daily.reduce((s, d) => s + (age(d) >= a && age(d) < b ? d.messages : 0), 0);
  const [now, before] = [sum(0, 30), sum(30, 60)];
  if (!before) return '';
  const p = Math.round((now / before - 1) * 100);
  return p ? `${p > 0 ? '+' : '−'}${num(Math.abs(p))}% in the last 30 days` : 'Steady in the last 30 days';
};

const smalls = (ctx, all, people, quick) => {
  const replies = people.average_reply_minutes.filter((x) => x.minutes != null).sort((a, b) => a.minutes - b.minutes).slice(0, 3); // prettier-ignore
  const slow = Math.max(...replies.map((x) => x.minutes), 0.1);
  const rows = h('span', { class: 'g-mini' }, replies.map((x) => h('span', {}, face(x.user), h('i', { style: { '--w': x.minutes / slow } }), h('small', {}, minutes(x.minutes))))); // prettier-ignore
  const [time, unit] = quick ? [minutes(quick.minutes).replace(/ .*/, ''), minutes(quick.minutes).replace(/^\S+ ?/, '')] : ['None']; // prettier-ignore
  const { totals, kpis, daily } = all;
  const [warm] = live(ctx, async () => {
    const m = await ctx.get('mood', { frequency: 'W' });
    const of = (k) => Math.round(m.sentiment.find((x) => x.sentiment === k)?.percent ?? 0);
    return small('Warm messages', 'bond', String(of('Positive')), '%', `${of('Negative')}% cold`, spark(m.sentiment_over_time.filter((x) => x.avg_compound != null).map((x) => x.avg_compound), 'sage'), 'mood'); // prettier-ignore
  });
  warm.classList.add('s3', 'g-hold');
  return [
    small('Messages', 'tone', num(totals.messages), '', change(daily, !ctx.person), spark(pieces(daily).slice(0, -1).map((p) => p.n), 'blue'), 'messages'),
    small(ctx.person ? 'Usually replies in' : 'Quickest to reply', 'speed', time, unit, quick?.user, rows, 'replies'),
    small('Messages a day', 'overview', num(kpis.avg_messages_per_day), '', `Most on ${kpis.most_active_day}`, spark(daily.slice(-30).map((x) => x.messages), 'ivory-line'), 'activity'),
    warm,
  ]; // prettier-ignore
};

// ---- five sides of how each person writes, against the highest in this chat
const WAYS = ['Messages', 'Starts talks', 'Quick replies', 'Warm words', 'Engagement'];
const web = (ctx) =>
  live(ctx, async () => {
    const [p, m] = await Promise.all([
      ctx.get('people', { person: '' }),
      ctx.get('mood', { frequency: 'W', person: '' }),
    ]);
    const of = (list, name, key) => list.find((x) => x.user === name || x.name === name)?.[key];
    const names = [...p.participants].sort((a, b) => b.messages - a.messages).map((x) => x.name);
    const shown = names.slice(0, 3);
    if (ctx.person && !shown.includes(ctx.person)) shown[2] = ctx.person;
    if (shown.length < 2) return none('This compares two or more people.');
    const raw = names.map((n) => [of(p.participants, n, 'messages'), of(p.conversation_starters, n, 'conversations'), 1 / (of(p.average_reply_minutes, n, 'minutes') || Infinity), of(m.sentiment_by_person, n, 'positive_pct'), of(p.engagement, n, 'engagement_score')].map((v) => v || 0)); // prettier-ignore
    const most = WAYS.map((_, k) => Math.max(...raw.map((r) => r[k])) || 1);
    const score = (n) => raw[names.indexOf(n)].map((v, k) => (v / most[k]) * 100);
    const at = (k, v) => [230 + Math.sin((k / 5) * 2 * Math.PI) * 1.24 * v, 146 - Math.cos((k / 5) * 2 * Math.PI) * 1.24 * v]; // prettier-ignore
    const shape = (values) =>
      values
        .map((v, k) =>
          at(k, v)
            .map((x) => x.toFixed(1))
            .join(),
        )
        .join(' ');
    const picture = draw('svg', { viewBox: '0 0 460 276', 'aria-hidden': 'true' });
    for (const v of [100, 75, 50, 25]) picture.append(draw('polygon', { points: shape(WAYS.map(() => v)), class: `net ${v === 100 ? 'out' : ''}` })); // prettier-ignore
    WAYS.forEach((name, k) => {
      const [x, y] = at(k, 116);
      picture.append(draw('path', { d: `M230 146L${at(k, 100)}`, class: 'net' }), draw('text', { x, y: y + 5, 'text-anchor': Math.abs(x - 230) < 20 ? 'middle' : x > 230 ? 'start' : 'end' }, name)); // prettier-ignore
    });
    const group = draw('g', {});
    picture.append(group);
    const says = h('p', { class: 'r-note', 'aria-live': 'polite' });
    const show = (name) => {
      const order = [...shown.filter((n) => n !== name), name];
      group.replaceChildren(...order.map((n) => draw('g', { class: `g-shape f${Math.min(ctx.info.participants.indexOf(n), 3)} ${n === name ? 'on' : ''}` }, draw('polygon', { points: shape(score(n)) }), ...score(n).map((v, k) => draw('circle', { cx: at(k, v)[0], cy: at(k, v)[1], r: n === name ? 5 : 3 }))))); // prettier-ignore
      const mine = score(name);
      const first = WAYS.filter((_, k) => mine[k] > 99.9);
      says.textContent = first.length ? `${name} leads in ${first.join(', ').toLowerCase().replace(/, ([^,]*)$/, ' and $1')}.` : `${name} leads in none of the five.`; // prettier-ignore
    };
    const start = ctx.person || shown[0];
    show(start);
    return [choice('Person', shown.map((n) => [n, n]), start, show), h('div', { class: 'g-web', role: 'img', 'aria-label': 'How each person writes, compared on five sides' }, picture), says]; // prettier-ignore
  })[0];

// ---- the two people who talk most
const between = (ctx, r, p) => {
  const [a, b] = r.people;
  const { red, green } = r.flags;
  const card = (name, i) => h('a', { class: 'g-chip', href: '#bond' }, h('span', { class: 'g-row' }, face(name), h('b', {}, name)), h('strong', {}, String(r.interest[name].score)), h('i', { class: i ? '' : 'top', style: { '--w': r.interest[name].score / 100 } }), h('small', {}, 'Interest, out of 100')); // prettier-ignore
  const fact = (id, value, text) => h('a', { class: 'g-chip', href: `#${id}` }, h('b', {}, value), h('small', {}, text)); // prettier-ignore
  const of = (list, name, key) => list.find((x) => x.user === name || x.name === name)?.[key];
  const rows = [['Messages', p.participants, 'messages'], ['Starts talks', p.conversation_starters, 'conversations'], ['Minutes to reply', p.average_reply_minutes, 'minutes']].map(([n, list, key]) => [n, of(list, a, key) ?? 0, of(list, b, key) ?? 0]); // prettier-ignore
  return panel({ title: `Between ${a} and ${b}`, note: 'Estimated from how they write', size: 's7' },
    h('div', { class: 'g-pair' }, card(a, 0), card(b, 1)),
    h('div', { class: 'g-three' }, fact('direction', { closer: 'Closer', steady: 'Steady', apart: 'Apart', unclear: 'Unclear' }[r.direction.verdict], 'Direction'), fact('flags', `${red.length} red, ${green.length} green`, 'Flags'), fact('humour', String(r.humour.score), 'Banter, out of 100')),
    h('div', { class: 'g-chip g-sides' }, rows.map(([n, x, y]) => h('div', {}, h('b', {}, num(x)), h('i', { class: 'top', style: { '--w': x / Math.max(x, y, 1) } }), h('span', {}, n), h('i', { style: { '--w': y / Math.max(x, y, 1) } }), h('b', {}, num(y)))))); // prettier-ignore
};

// ---- the page
const SIGNALS = {
  positive_ratio: ['Warm messages', 'share with a positive tone'],
  response_speed: ['Quick replies', 'an hour or more counts as zero'],
  clean_ratio: ['Kind words', 'messages without insults'],
  consistency: ['Steady contact', 'days with at least one message'],
  balance: ['Shared talking', 'how evenly people write'],
};
export async function summary(ctx) {
  const [all, people, activity, quality, pair] = await Promise.all([ctx.get('overview'), ctx.get('people'), ctx.get('activity'), ctx.get('ai/quality', {}, 'POST'), pairOf(ctx)]); // prettier-ignore
  const { totals, kpis } = all;
  const ranked = [...people.participants].sort((a, b) => b.messages - a.messages);
  const lead = ranked[0];
  const own = people.participants.find((p) => p.name === ctx.person);
  const hours = hoursOf(activity);
  const [start] = busiest(hours);
  const peak = hours.indexOf(Math.max(...hours));
  const title = ctx.person ? `${ctx.person} wrote ${count(totals.messages, 'message')}.` : ranked.length > 1 ? `${lead.name} keeps this chat going.` : `${lead.name} is on the case alone.`; // prettier-ignore
  const said = ctx.person ? `That is ${Math.round(own?.percent ?? 0)}% of the chat.` : `${num(lead.messages)} of the ${count(totals.messages, 'message')} are theirs.`; // prettier-ignore
  const signals = Object.entries(SIGNALS).map(([k, [name, why]]) => ({ name, why, value: quality.signals[k] }));
  const best = signals.reduce((a, b) => (b.value > a.value ? b : a));
  const weak = signals.reduce((a, b) => (b.value < a.value ? b : a));

  const question = h('input', {
    maxlength: '2000',
    required: true,
    autocomplete: 'off',
    placeholder: 'Ask about this chat',
  });
  question.ariaLabel = 'Your question';
  const ask = h('form', { class: 'r-quick', onsubmit: (e) => (e.preventDefault(), question.value.trim() && ctx.go('ask', { question: question.value.trim() })) }, question, h('button', { class: 'btn main compact' }, 'Ask')); // prettier-ignore

  const starts = Object.fromEntries(people.conversation_starters.map((x) => [x.user, x.conversations]));
  const reply = Object.fromEntries(people.average_reply_minutes.map((x) => [x.user, x.minutes]));
  const who = h('ul', { class: 'r-crew' }, ranked.slice(0, 4).map((p) => h('li', {}, h('button', { class: p.name === ctx.person ? 'on' : '', title: `Follow ${p.name}`, onclick: () => ctx.setPerson(p.name === ctx.person ? '' : p.name) }, face(p.name), h('span', {}, h('b', {}, p.name), h('small', {}, `${Math.round(p.percent)}%, starts ${num(starts[p.name] ?? 0)}${reply[p.name] == null ? '' : `, replies in ${minutes(reply[p.name])}`}`)))))); // prettier-ignore
  const quick = people.average_reply_minutes.filter((x) => x.minutes != null && (!ctx.person || x.user === ctx.person)).sort((a, b) => a.minutes - b.minutes)[0]; // prettier-ignore

  const day = all.daily.reduce((a, b) => (b.messages > (a?.messages ?? 0) ? b : a), null);
  const [moment] = live(ctx, async () => {
    const got = await ctx.get('messages', { on: day.date.slice(0, 10), limit: 3 });
    return h('ul', { class: 'r-talk' }, got.messages.map((m) => h('li', {}, face(m.user), h('div', {}, h('b', {}, m.user), h('p', {}, cut(m.message, 140)))))); // prettier-ignore
  });
  let freq = all.daily.length > 400 ? 'M' : 'D';
  const [chart, draw] = live(ctx, async () => {
    const rows = (await ctx.get('conversations', { frequency: freq })).message_frequency;
    if (rows.length < 2) return none('All of these messages are from one period.');
    const best = rows.reduce((a, b) => (b.messages > a.messages ? b : a));
    return [
      line(rows.map((r) => ({ label: axis(r.period, freq), value: r.messages, tip: [count(r.messages, 'message'), period(r.period, freq)] })), { label: `Messages over time. The most, ${best.messages}, came in: ${period(best.period, freq)}.`, tall: 280, format: whole }),
      h('p', { class: 'r-note' }, `The most in one ${{ D: 'day', W: 'week', M: 'month' }[freq]}: ${num(best.messages)}, ${freq === 'W' ? 'in the week' : 'on'} ${period(best.period, freq).replace('Week ', '')}.`.replace(' on ', freq === 'M' ? ' in ' : ' on ')),
    ];
  }); // prettier-ignore
  const [week] = live(ctx, async () => {
    const talk = await ctx.get('conversations', { frequency: freq });
    return written(talk.weekly_report.replace(/^\*\*Weekly Report\*\*\s*\(?(.*?) to (.*?)\)?\n/, (m, a, b) => `${date(a)} to ${date(b)}\n`).replace(/\*\*(\d\d?):00\*\*/, (m, x) => `**${hourName(+x)}**`)); // prettier-ignore
  });
  const two = pair && between(ctx, pair, people);
  return [
    h('div', { class: 'r-hello' }, top(title, said), ask),
    h('div', { class: 'r-bento g-summary' },
      panel({ title: 'Conversation score', size: 's4' }, ring(Math.round(quality.score)),
        h('ul', { class: 'r-signals' }, signals.map((x) => h('li', {}, h('span', { title: x.why }, x.name), h('i', { style: { '--w': x.value } }), h('b', {}, `${Math.round(x.value * 100)}`)))),
        best.value > weak.value && h('p', { class: 'r-note' }, `Strongest: ${best.name.toLowerCase()}. Most to gain: ${weak.name.toLowerCase()}.`)),
      byHour(hours, start, peak),
      smalls(ctx, all, people, quick),
      panel({ title: 'How each one writes', note: '100 is the highest in this chat', size: two ? 's5' : 'full' }, web(ctx)),
      two,
      panel({ title: 'The whole chat', size: day ? 's8' : 'full', controls: choice('Group by', FREQ, freq, (v) => ((freq = v), draw())) },
        h('dl', { class: 'r-totals' }, [['Messages', totals.messages], ['Words', totals.words], ['Photos and media', totals.media], ['Links', totals.links]].map(([k, v]) => h('div', {}, h('dd', {}, num(v)), h('dt', {}, k)))), chart),
      day && panel({ title: 'The biggest day', note: `${date(day.date, 'long')}, ${count(day.messages, 'message')}`, size: 's4' }, moment),
      panel({ title: 'Who writes most', note: ranked.length > 1 ? 'Choose a person to follow them' : '', size: 's4', numbers: [['Person', 'Messages', 'Share'], ranked.map((p) => [p.name, p.messages, `${p.percent}%`])] },
        who, more('people', ranked.length > 4 ? `See all ${ranked.length} people` : 'Compare them')),
      panel({ title: 'In detail', size: 's4' }, facts([
        ['Words a message', num(kpis.avg_words_per_message)],
        ['Longest message', count(kpis.longest_message, 'word')],
        ['Busiest hour', hourRange(kpis.most_active_hour)],
        ['Busiest day', kpis.most_active_day],
        ['Messages on the last day', num(kpis.last_day_messages)],
      ])),
      panel({ title: 'The last seven days', size: 's4' }, week),
    ),
    h('div', { class: 'r-again' }, h('a', { class: 'btn ghost', href: '#story-1' }, 'Watch the story again')),
  ]; // prettier-ignore
}
