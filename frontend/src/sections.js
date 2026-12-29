// What each section of the report shows. Every load() returns the elements of one page.
import { assistant } from './assistant.js';
import { bond, brief, direction, flags, humour } from './bond.js';
import { busiest, count, date, h, hourName, minutes, num } from './api.js';
import { bars, calendar, clock, columns, crossTable, each, face, heat, line, parts, table } from './charts.js';

// ---- building blocks
export const top = (title, ...text) =>
  h(
    'header',
    { class: 'r-top' },
    h('h1', { tabindex: '-1' }, title.replace(/ (?=\S(\s|$|[.,]))/g, '\u00a0')),
    ...text.map((t) => h('p', {}, t)),
  );
let ids = 0;
// numbers: [head, rows] adds a button that swaps the chart for its table
export const panel = ({ title, note, size = '', controls, numbers }, ...body) => {
  const id = `p${++ids}`;
  const inside = h('div', { class: 'r-in' }, body);
  let button = null;
  if (numbers) {
    const sheet = table(...numbers);
    sheet.hidden = true;
    button = h('button', { class: 'r-numbers', 'aria-pressed': 'false', 'aria-describedby': id, onclick: () => {
      sheet.hidden = !sheet.hidden;
      inside.hidden = !sheet.hidden;
      button.setAttribute('aria-pressed', String(!sheet.hidden));
      button.textContent = sheet.hidden ? 'Table' : 'Chart';
    } }, 'Table'); // prettier-ignore
    return h('section', { class: `r-panel ${size}` }, head(), inside, sheet);
  }
  return h('section', { class: `r-panel ${size}` }, head(), inside);
  function head() {
    return h('div', { class: 'r-title' }, h('div', {}, h('h2', { id }, title), note && h('p', {}, note)), h('div', { class: 'r-tools' }, controls, button)); // prettier-ignore
  }
};
export const none = (text = 'Not enough messages here to say anything yet.') => h('p', { class: 'r-none' }, text);
export const choice = (name, options, value, onchange) => {
  const box = h('div', { class: 'r-choice', role: 'group', 'aria-label': name });
  const draw = () =>
    box.replaceChildren(
      ...options.map(([v, text]) =>
        h('button', { 'aria-pressed': String(v === value), onclick: () => {
          if (v === value) return;
          value = v;
          for (const [i, b] of [...box.children].entries()) b.setAttribute('aria-pressed', String(options[i][0] === v));
          onchange(v);
        } }, text),
      ),
    ); // prettier-ignore
  draw();
  return box;
};
// a panel that loads again when its own controls change
export const live = (ctx, make) => {
  const box = h('div', { class: 'r-live' });
  let turn = 0;
  const run = async () => {
    const mine = ++turn;
    box.classList.add('busy');
    let next;
    try {
      next = await make();
    } catch (error) {
      next = ctx.failed(error, run);
    }
    if (mine !== turn) return;
    box.classList.remove('busy');
    box.replaceChildren(...[next].flat().filter(Boolean));
  };
  run();
  return [box, run];
};
export const grid = (...inside) => h('div', { class: 'r-grid' }, inside);
const facts = (rows) =>
  h(
    'dl',
    { class: 'r-facts' },
    rows.filter(Boolean).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))),
  );
const FREQ = [['D', 'Day'], ['W', 'Week'], ['M', 'Month']]; // prettier-ignore
const period = (value, freq) =>
  freq === 'M' ? date(value, 'month') : freq === 'W' ? `Week of ${date(value, 'short')}` : date(value);
const axis = (value, freq) => date(value, freq === 'M' ? 'month' : 'short');
const span = (start, most) => `${hourName(start)} to ${hourName((start + 3) % 24)}`;
const whole = (n) => (n >= 1000 ? `${num(n / 1000)}k` : String(n));
const cut = (text, n) => (text.length > n ? `${text.slice(0, n).trimEnd()}…` : text);
const everyone = (ctx, what) =>
  ctx.person ? h('p', { class: 'r-note' }, `${what} compares everyone, whichever person is chosen above.`) : '';
// long lists of people start with the first eight
export const some = (rows, draw, n = 8) => {
  if (rows.length <= n) return draw(rows);
  const box = h('div', {}, draw(rows.slice(0, n)));
  box.append(h('button', { class: 'link', onclick: () => box.replaceChildren(draw(rows)) }, `Show all ${rows.length}`));
  return box;
};
// the weekly report is written with **bold** and - lists
export const written = (text) => {
  const out = h('div', { class: 'r-text' });
  let list = null;
  const words = (t) => t.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/).map((x) => (/^\*\*.+\*\*$/.test(x) ? h('b', {}, x.slice(2, -2)) : /^(\*.+\*|`.+`)$/.test(x) ? h('em', {}, x.slice(1, -1)) : x)); // prettier-ignore
  for (const raw of text.split('\n')) {
    const row = raw.trim();
    const item = row.match(/^(?:[-*•]|\d+[.)])\s+(.*)/);
    if (item) {
      const kind = /^\d/.test(row) ? 'ol' : 'ul';
      if (list?.localName !== kind) out.append((list = h(kind)));
      list.append(h('li', {}, words(item[1])));
      continue;
    }
    if (!row || /^-{3,}$/.test(row)) continue;
    list = null;
    const title = row.match(/^#{1,6}\s+(.*)/);
    out.append(title ? h('h3', {}, words(title[1])) : h('p', {}, words(row)));
  }
  return out;
};
const hoursOf = (activity) => {
  const hours = Array(24).fill(0);
  for (const x of activity.by_hour) hours[x.hour] = x.messages;
  return hours;
};

// ---- overview
const SIGNALS = {
  positive_ratio: ['Warm messages', 'share with a positive tone'],
  response_speed: ['Quick replies', 'an hour or more counts as zero'],
  clean_ratio: ['Kind words', 'messages without insults'],
  consistency: ['Steady contact', 'days with at least one message'],
  balance: ['Shared talking', 'how evenly people write'],
};
const more = (id, text) => h('a', { class: 'r-go', href: `#${id}` }, text);
async function overview(ctx) {
  const [all, people, activity, quality, between] = await Promise.all([ctx.get('overview'), ctx.get('people'), ctx.get('activity'), ctx.get('ai/quality', {}, 'POST'), brief(ctx)]); // prettier-ignore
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
  const [feeling] = live(ctx, async () => {
    const m = await ctx.get('mood', { frequency: 'W' });
    const rows = m.sentiment_over_time.filter((x) => x.avg_compound != null);
    const warm = Math.round(m.sentiment.find((x) => x.sentiment === 'Positive')?.percent ?? 0);
    return [
      h('p', { class: 'r-big' }, h('b', {}, `${warm}%`), ' warm'),
      rows.length > 1 && line(rows.map((x) => ({ label: axis(x.period, 'W'), value: x.avg_compound * 100, tip: [`${x.avg_compound > 0 ? '+' : ''}${Math.round(x.avg_compound * 100)}`, period(x.period, 'W')] })), { label: 'Mood week by week', around: true, tall: 170, format: (v) => (v > 0 ? `+${v}` : `${v}`) }), // prettier-ignore
    ];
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
  return [
    h('div', { class: 'r-hello' }, top(title, said), ask),
    h('div', { class: 'r-bento' },
      panel({ title: 'Conversation score', size: 's4 ivory' },
        h('p', { class: 'r-score' }, h('b', {}, String(Math.round(quality.score))), 'out of 100'),
        h('ul', { class: 'r-signals' }, signals.map((x) => h('li', {}, h('span', { title: x.why }, x.name), h('i', { style: { '--w': x.value } }), h('b', {}, `${Math.round(x.value * 100)}`)))),
        best.value > weak.value && h('p', { class: 'r-note' }, `Strongest: ${best.name.toLowerCase()}. Most to gain: ${weak.name.toLowerCase()}.`)),
      panel({ title: 'Who writes most', note: ranked.length > 1 ? 'Choose a person to follow them' : '', size: 's4', numbers: [['Person', 'Messages', 'Share'], ranked.map((p) => [p.name, p.messages, `${p.percent}%`])] },
        who, ranked.length > 4 ? more('people', `See all ${ranked.length} people`) : more('people', 'Compare them')),
      panel({ title: `Most alive at ${hourName(peak)}`, note: `Busiest from ${span(start)}`, size: 's4 navy' },
        columns(hours.map((v, i) => ({ value: v, top: [0, 1, 2].some((n) => (start + n) % 24 === i), tip: [count(v, 'message'), `${hourName(i)} to ${hourName(i + 1)}`] })), { label: `Messages by hour, busiest from ${span(start)}`, ends: ['Midnight', 'Noon', '11 pm'], tall: 240 }),
        more('activity', 'See every hour')),
      between,
      day && panel({ title: 'The biggest day', note: `${date(day.date, 'long')}, ${count(day.messages, 'message')}`, size: 's5' }, moment),
      panel({ title: 'Mood', size: 's4' }, feeling, more('mood', 'See the feelings')),
      panel({ title: ctx.person ? 'Usually replies in' : 'Quickest to reply', size: 's3' },
        quick ? [h('p', { class: 'r-score small' }, h('b', {}, minutes(quick.minutes).replace(/ .*/, '')), minutes(quick.minutes).replace(/^\S+ ?/, '')), h('p', { class: 'r-crew one' }, face(quick.user), h('b', {}, quick.user))] : none('No replies to measure.'),
        more('replies', 'See all replies')),
      panel({ title: 'The whole chat', size: 'full', controls: choice('Group by', FREQ, freq, (v) => ((freq = v), draw())) },
        h('dl', { class: 'r-totals' }, [['Messages', totals.messages], ['Words', totals.words], ['Photos and media', totals.media], ['Links', totals.links]].map(([k, v]) => h('div', {}, h('dd', {}, num(v)), h('dt', {}, k)))), chart),
      panel({ title: 'In detail', size: 's6' }, facts([
        ['Messages a day', num(kpis.avg_messages_per_day)],
        ['Words a message', num(kpis.avg_words_per_message)],
        ['Longest message', count(kpis.longest_message, 'word')],
        ['Busiest hour', hourRange(kpis.most_active_hour)],
        ['Busiest day', kpis.most_active_day],
        ['Messages on the last day', num(kpis.last_day_messages)],
      ])),
      panel({ title: 'The last seven days', size: 's6' }, week),
    ),
    h('div', { class: 'r-again' }, h('a', { class: 'btn ghost', href: '#story-1' }, 'Watch the story again')),
  ]; // prettier-ignore
}
const hourRange = (text) => {
  const m = String(text ?? '').match(/^(\d+)-(\d+)$/);
  return m ? `${hourName(+m[1])} to ${hourName(+m[2])}` : (text ?? 'None');
};

// ---- activity
async function activity(ctx) {
  const a = await ctx.get('activity');
  const hours = hoursOf(a);
  const sum = hours.reduce((x, y) => x + y, 0) || 1;
  const [start, most] = busiest(hours);
  const best = a.by_weekday.reduce((x, y) => (y.messages > x.messages ? y : x));
  const years = ctx.info.filters.years;
  let year = years.at(-1);
  const [yearly, draw] = live(ctx, async () => {
    const days = (await ctx.get('activity', { year })).calendar;
    const active = days.filter((d) => d.count);
    if (!active.length) return none(`No messages in ${year}.`);
    const peak = active.reduce((x, y) => (y.count > x.count ? y : x));
    return [
      calendar(days, { label: `Messages on each day of ${year}`, text: (d) => [count(d.count, 'message'), date(d.only_date, 'long')] }),
      h('p', { class: 'r-note' }, `${count(active.length, 'day')} with messages. The busiest: ${date(peak.only_date, 'long')}, with ${num(peak.count)}.`),
    ];
  }); // prettier-ignore
  const grown = a.weekend_vs_weekday;
  const months = a.by_month.filter((m) => m.messages);
  const sleep = a.sleep_estimate;
  const hourList = (rows) => h('ol', { class: 'r-list' }, rows.map((r) => h('li', {}, h('b', {}, `${hourName(r.hour)} to ${hourName(r.hour + 1)}`), h('span', {}, count(r.messages, 'message'))))); // prettier-ignore
  return [
    h('div', { class: 'r-hero navy' },
      h('div', {},
        top(sum < 20 ? 'Too few messages to see a habit.' : `${span(start)} gives you away.`.replace(/^./, (c) => c.toUpperCase()), `${Math.round((most / sum) * 100)}% of the messages arrive in those three hours. ${best.day} is the busiest day.`),
        sleep && facts([['Quietest stretch, probably sleep', `${hourName(sleep.sleep_start)} to ${hourName(sleep.wake_up)}`], ['Messages in that stretch', num(sleep.quiet_message_count)]]),
      ),
      clock(hours, { label: `Messages by hour. Busiest from ${span(start)}.`, top: [0, 1, 2].map((i) => (start + i) % 24), text: (i) => [count(hours[i], 'message'), `${hourName(i)} to ${hourName(i + 1)}`], heading: hourName(hours.indexOf(Math.max(...hours))), sub: 'busiest hour' }),
    ),
    grid(
      panel({ title: 'Every hour of the week', note: 'Darker means more messages', size: 'full', numbers: [['Day', ...Array.from({ length: 24 }, (_, i) => hourName(i))], a.heatmap.map((r) => [r.day, ...r.hours])] },
        heat(a.heatmap.map((r) => ({ label: r.day.slice(0, 3), day: r.day, values: r.hours })), { label: 'Messages for each hour of the week', text: (r, i, v) => [count(v, 'message'), `${r.day}, ${hourName(i)}`] }),
        h('div', { class: 'r-ends r-heat-ends', 'aria-hidden': 'true' }, ['Midnight', '6 am', 'Noon', '6 pm', '11 pm'].map((t) => h('span', {}, t)))),
      panel({ title: 'Days', numbers: [['Day', 'Messages'], a.by_weekday.map((d) => [d.day, d.messages])] },
        columns(a.by_weekday.map((d) => ({ label: d.day.slice(0, 3), value: d.messages, top: d === best, tip: [count(d.messages, 'message'), d.day] })), { label: `Messages by day. ${best.day} has the most.` })),
      panel({ title: 'Months', numbers: [['Month', 'Messages'], a.by_month.map((d) => [d.month, d.messages])] },
        columns(a.by_month.map((d) => ({ label: d.month.slice(0, 1), value: d.messages, top: d.messages === Math.max(...months.map((m) => m.messages)), tip: [count(d.messages, 'message'), d.month] })), { label: 'Messages by month' })),
      panel({ title: 'The year', size: 'full', controls: years.length > 1 && choice('Year', years.map((y) => [y, String(y)]), year, (y) => ((year = y), draw())) }, yearly),
      panel({ title: 'Weekdays and weekends' }, grown.length ? versus(grown[0].period, grown[1]?.period, WEEK.map(([k, name]) => [name, grown[0][k], grown[1]?.[k]])) : none()),
      panel({ title: 'Loudest and quietest hours' }, h('div', { class: 'r-pair' }, h('div', {}, h('h3', {}, 'Loudest'), hourList(a.busiest_hours)), h('div', {}, h('h3', {}, 'Quietest'), hourList(a.quietest_hours)))),
    ),
  ]; // prettier-ignore
}
const METRICS = { 'Media Shared': 'Media', 'Links Shared': 'Links', 'Emoji Used': 'Emoji', 'Avg Words / Message': 'Words a message', 'Avg Reply Time (min)': 'Minutes to reply' }; // prettier-ignore
const WEEK = [['avg_messages_per_day', 'Messages a day'], ['messages', 'Messages'], ['words', 'Words'], ['media', 'Media'], ['links', 'Links'], ['emoji', 'Emoji'], ['active_days', 'Active days']]; // prettier-ignore
// two sides against each other, bars growing from the middle
export const versus = (a, b, rows) =>
  h('div', { class: 'r-versus' },
    h('div', { class: 'r-sides' }, h('b', {}, a), h('b', {}, b ?? '')),
    rows.map(([name, x, y]) => {
      const most = Math.max(x ?? 0, y ?? 0) || 1;
      return h('div', {}, h('b', {}, num(x)), h('i', { class: 'left', style: { '--w': (x ?? 0) / most } }), h('span', {}, name), h('i', { style: { '--w': (y ?? 0) / most } }), h('b', {}, num(y)));
    }),
  ); // prettier-ignore

// ---- people
async function people(ctx) {
  const p = await ctx.get('people');
  const by = (rows, key) => Object.fromEntries(rows.map((r) => [r.user, r[key]]));
  const engaged = by(p.engagement, 'engagement_score');
  const starts = by(p.conversation_starters, 'conversations');
  const reply = by(p.average_reply_minutes, 'minutes');
  const names = p.participants.map((x) => x.name);
  const starter = p.conversation_starters.reduce((a, b) => (b.conversations > (a?.conversations ?? -1) ? b : a), null);
  const quick = p.average_reply_minutes.filter((r) => r.minutes != null).sort((a, b) => a.minutes - b.minutes)[0];
  if (names.length < 2) return [top('Only one person here.', 'Comparing needs at least two people who wrote something in this selection.')]; // prettier-ignore
  let sort = 'messages';
  const value = { messages: (n) => p.participants.find((x) => x.name === n).messages, engaged: (n) => engaged[n] ?? 0, starts: (n) => starts[n] ?? 0, reply: (n) => reply[n] }; // prettier-ignore
  const box = h('div');
  const line_up = (all) => {
    const order = [...names].sort((a, b) => sort === 'reply' ? (value.reply(a) ?? 1e9) - (value.reply(b) ?? 1e9) : value[sort](b) - value[sort](a)); // prettier-ignore
    const most = (k) => Math.max(...names.map((n) => value[k](n) ?? 0), 1e-9);
    const cell = (name, k, text) => h('div', { class: sort === k ? 'on' : '' }, h('span', {}, name), h('b', {}, text), h('i', { style: { '--w': 0 } }));
    const rows = order.map((n) => {
      const cells = [['Messages', 'messages', num(value.messages(n))], ['Engagement', 'engaged', num(value.engaged(n))], ['Starts', 'starts', num(value.starts(n))], ['Replies in', 'reply', minutes(value.reply(n))]].map(([name, k, text]) => {
        const c = cell(name, k, text);
        c.lastChild.style.setProperty('--w', (value[k](n) ?? 0) / most(k));
        return c;
      });
      return h('li', {}, h('button', { class: 'r-name', title: `Follow ${n}`, onclick: () => (ctx.setPerson(n), ctx.go('overview')) }, face(n), h('span', {}, n)), cells);
    });
    box.replaceChildren(h('ol', { class: 'r-lineup' }, all ? rows : rows.slice(0, 8)), rows.length > 8 && !all ? h('button', { class: 'link', onclick: () => line_up(true) }, `Show all ${rows.length}`) : '');
  }; // prettier-ignore
  line_up();
  let [a, b] = [...p.participants].sort((x, y) => y.messages - x.messages).map((x) => x.name);
  const [duel, run] = live(ctx, async () => {
    if (a === b) return none('Choose two different people.');
    const rows = await ctx.get('people/compare', { a, b });
    return versus(
      a,
      b,
      rows.map((r) => [METRICS[r.metric] ?? r.metric, r[a], r[b]]),
    );
  });
  const who = (name, value, set) => {
    const el = h('select', { 'aria-label': name, onchange: (e) => (set(e.target.value), run()) }, names.map((n) => h('option', { value: n }, n))); // prettier-ignore
    el.value = value;
    return el;
  };
  return [
    top(starter ? `${starter.user} starts it. ${quick ? `${quick.user} answers first.` : ''}` : 'Everyone plays a part.', `${count(names.length, 'person', 'people')} in this chat. Choose a name to follow one person through the whole report.`),
    everyone(ctx, 'This page'),
    grid(
      panel({ title: 'The line-up', size: 'full', controls: choice('Sort by', [['messages', 'Messages'], ['engaged', 'Engagement'], ['starts', 'Starts'], ['reply', 'Fastest']], sort, (v) => ((sort = v), line_up())), numbers: [['Person', 'Messages', 'Share', 'Engagement', 'Conversations started', 'Minutes to reply'], p.participants.map((x) => [x.name, x.messages, `${x.percent}%`, engaged[x.name], starts[x.name] ?? 0, reply[x.name]])] },
        box, h('p', { class: 'r-note' }, 'Engagement mixes how much someone writes, how fast they reply and how often they start.')),
      panel({ title: 'Side by side', size: 'full', controls: h('div', { class: 'r-duel' }, who('First person', a, (v) => (a = v)), h('span', {}, 'and'), who('Second person', b, (v) => (b = v))) }, duel),
    ),
  ]; // prettier-ignore
}

// ---- conversations
async function conversations(ctx) {
  let freq = 'W';
  const c = await ctx.get('conversations', { frequency: freq });
  const r = c.replies?.reply_count ? c.replies : null;
  const steps = c.reply_spread;
  const stepName = (x) => (x.to_minutes == null ? 'over 6 hours' : x.from_minutes < 60 ? `${x.from_minutes} to ${x.to_minutes} min` : `${x.from_minutes / 60} to ${x.to_minutes / 60} hours`); // prettier-ignore
  const total = steps.reduce((a, b) => a + b.replies, 0);
  const fast = steps.filter((x) => (x.to_minutes ?? 1e9) <= 5).reduce((a, b) => a + b.replies, 0);
  const [starts, draw] = live(ctx, async () => {
    const rows = (await ctx.get('conversations', { frequency: freq })).conversations_started;
    if (!rows.length) return none();
    const sums = {};
    for (const x of rows) for (const [n, v] of Object.entries(x.values)) sums[n] = (sums[n] ?? 0) + v;
    const names = Object.keys(sums).sort((a, b) => sums[b] - sums[a]);
    return some(names, (list) => each({ names: list, size: rows.length, value: (n, i) => rows[i].values[n] ?? 0, tip: (n, i) => [`${n}: ${rows[i].values[n] ?? 0}`, period(rows[i].period, freq)], total: (n) => `${num(sums[n])} started` }), 6);
  }); // prettier-ignore
  const people = await ctx.get('people');
  const speed = people.average_reply_minutes.filter((x) => x.minutes != null).sort((x, y) => x.minutes - y.minutes);
  return [
    top(r ? `Half of the replies come within ${r.median_minutes < 1 ? 'a minute' : count(r.median_minutes, 'minute')}.` : 'No replies to measure.', r && total ? `${Math.round((fast / total) * 100)}% arrive in under five minutes. The average is ${minutes(r.avg_minutes)}, because a few take much longer.` : 'Replies need at least two people writing to each other.'),
    r && h('dl', { class: 'r-totals' }, [['Average reply', minutes(r.avg_minutes)], ['Fastest', `${r.fastest_user}, ${minutes(r.fastest_minutes)}`], ['Slowest', `${r.slowest_user}, ${minutes(r.slowest_minutes)}`], ['Replies counted', num(r.reply_count)]].map(([k, v]) => h('div', { class: 'words' }, h('dd', {}, v), h('dt', {}, k)))),
    grid(
      total ? panel({ title: 'How long people wait', size: 'full navy', numbers: [['Wait', 'Replies'], steps.map((x) => [stepName(x), x.replies])] },
        columns(steps.map((x) => ({ label: x.to_minutes == null ? '6 h +' : !x.from_minutes ? '<1 min' : x.from_minutes < 60 ? `${x.from_minutes}–${x.to_minutes} min` : `${x.from_minutes / 60}–${x.to_minutes / 60} h`, value: x.replies, top: (x.to_minutes ?? 1e9) <= 5, tip: [count(x.replies, 'reply', 'replies'), stepName(x)] })), { label: 'Replies by waiting time', tall: 220 })) : '',
      c.reply_trend.length > 1 ? panel({ title: 'Reply time, day by day', size: 'full', numbers: [['Day', 'Average minutes'], c.reply_trend.map((x) => [x.only_date, x.reply_minutes])] },
        line(c.reply_trend.map((x) => ({ label: date(x.only_date, 'short'), value: x.reply_minutes, tip: [minutes(x.reply_minutes), date(x.only_date)] })), { label: 'Average reply time in minutes, day by day', format: (v) => `${v}m` })) : '',
      panel({ title: 'Who replies fastest', numbers: [['Person', 'Minutes'], speed.map((x) => [x.user, x.minutes])] }, speed.length ? some(speed, (rows) => bars(rows.map((x) => ({ label: x.user, value: x.minutes, text: minutes(x.minutes) })), { max: speed.at(-1).minutes })) : none()),
      panel({ title: 'Who starts', numbers: [['Person', 'Conversations'], people.conversation_starters.map((x) => [x.user, x.conversations])] }, people.conversation_starters.length ? some([...people.conversation_starters].sort((x, y) => y.conversations - x.conversations), (rows) => bars(rows.map((x) => ({ label: x.user, value: x.conversations, text: num(x.conversations) })))) : none()),
      panel({ title: 'Starts over time', note: 'A new conversation begins after a long silence', size: 'full', controls: choice('Group by', FREQ, freq, (v) => ((freq = v), draw())) }, starts),
    ),
  ]; // prettier-ignore
}

// ---- words and emoji
async function words(ctx) {
  const c = await ctx.get('conversations', { frequency: 'W' });
  const find = (word) => ctx.go('messages', { q: word });
  const most = c.cloud[0]?.count ?? 1;
  const least = c.cloud.at(-1)?.count ?? 0;
  const size = (w) => (w.count - least) / (most - least || 1);
  // spread the big words through the cloud instead of putting them all first
  const spread = c.cloud.map((w, i) => [w, (i * 37) % 71]).sort((a, b) => a[1] - b[1]).map(([w]) => w); // prettier-ignore
  let kind = 'two_words';
  const phrases = h('div');
  const drawPhrases = () => {
    const rows = c.phrases[kind];
    phrases.replaceChildren(rows.length ? some(rows, (l) => bars(l.map((x) => ({ label: x.phrase, value: x.count, text: num(x.count) }))), 10) : none('No phrase is repeated often enough.')); // prettier-ignore
  };
  drawPhrases();
  const emojiTotal = c.emoji.reduce((a, b) => a + b.count, 0);
  const byPerson = c.emoji_by_person;
  const sums = {};
  for (const x of byPerson) for (const [n, v] of Object.entries(x.values)) sums[n] = (sums[n] ?? 0) + v;
  const names = Object.keys(sums).sort((a, b) => sums[b] - sums[a]);
  const answer = h('div', { 'aria-live': 'polite' });
  const one = h('input', { required: true, maxlength: '60', autocomplete: 'off', placeholder: 'Word' });
  const two = h('input', { maxlength: '60', autocomplete: 'off', placeholder: 'Second word (optional)' });
  one.ariaLabel = 'Word';
  two.ariaLabel = 'Second word, optional';
  const similar = h('form', { class: 'r-ask', onsubmit: async (e) => {
    e.preventDefault();
    const [w, o] = [one.value.trim(), two.value.trim()];
    if (!w) return;
    try {
      const got = await ctx.get('words/similar', { word: w, other: o });
      answer.replaceChildren(o
        ? got.similarity == null ? none('One of these words isn’t in these messages.') : h('p', { class: 'r-big' }, h('b', {}, `${Math.round(got.similarity * 100)}%`), ` match: how often “${w}” and “${o}” appear in the same messages.`)
        : got.words.length ? bars(got.words.map((x) => ({ label: x.word, value: x.similarity, text: `${Math.round(x.similarity * 100)}%` })), { max: 1 }) : none(`“${w}” isn’t used often enough here.`));
    } catch (error) {
      answer.replaceChildren(ctx.failed(error));
    }
  } }, one, two, h('button', { class: 'btn main compact' }, 'Compare')); // prettier-ignore
  const long = c.longest_message;
  const lead = c.cloud[0]?.word;
  return [
    top(lead ? `“${lead}” comes up again and again.` : 'Few words to work with.', lead ? 'Choose any word to read the messages behind it.' : ''),
    grid(
      panel({ title: 'The words of this chat', size: 'full navy', numbers: [['Word', 'Times'], c.words.map((w) => [w.word, w.count])] },
        c.cloud.length ? h('div', { class: 'r-cloud' }, spread.map((w) => h('button', { style: { '--s': size(w) }, class: size(w) >= 0.6 ? 'top' : '', title: count(w.count, 'time'), onclick: () => find(w.word) }, w.word))) : none()),
      panel({ title: 'Most used words', numbers: [['Word', 'Times'], c.words.map((w) => [w.word, w.count])] }, c.words.length ? some(c.words, (l) => bars(l.map((x) => ({ label: x.word, value: x.count, text: num(x.count), hint: 'Read the messages', onclick: () => find(x.word) }))), 10) : none()),
      panel({ title: 'Repeated phrases', note: 'Small words like “the” are left out', controls: choice('Length', [['two_words', '2 words'], ['three_words', '3 words']], kind, (v) => ((kind = v), drawPhrases())) }, phrases),
      panel({ title: 'Emoji', note: emojiTotal ? `${num(emojiTotal)} in total, ${num(c.emoji.length)} different` : '', size: 'full', numbers: [['Emoji', 'Times'], c.emoji.map((e) => [e.emoji, e.count])] },
        c.emoji.length ? h('ul', { class: 'r-emoji' }, c.emoji.slice(0, 18).map((e) => h('li', {}, h('span', {}, e.emoji), h('b', {}, num(e.count))))) : none('Nobody used an emoji here.')),
      emojiTotal ? panel({ title: 'Emoji by month', numbers: [['Month', 'Emoji'], c.emoji_by_month.map((m) => [m.time, m.emoji_count])] },
        columns(c.emoji_by_month.map((m) => ({ label: m.time.replace(/^(\w{3})\w* \d\d(\d\d)$/, '$1 $2'), value: m.emoji_count, tip: [num(m.emoji_count), m.time] })), { label: 'Emoji by month', ends: c.emoji_by_month.length > 8 ? [c.emoji_by_month[0].time, c.emoji_by_month.at(-1).time] : [] })) : '',
      emojiTotal && names.length ? panel({ title: 'Emoji by person' }, each({ names, size: byPerson.length, value: (n, i) => byPerson[i].values[n] ?? 0, tip: (n, i) => [`${n}: ${num(byPerson[i].values[n] ?? 0)}`, byPerson[i].period], total: (n) => num(sums[n]) })) : '',
      panel({ title: 'Shared websites', numbers: c.shared_websites.length ? [Object.keys(c.shared_websites[0]).map((k) => k.replace(/^./, (x) => x.toUpperCase())), c.shared_websites.map((x) => Object.values(x))] : null },
        c.shared_websites.length ? bars(c.shared_websites.map((x) => { const [site, n] = Object.values(x); return { label: site, value: n, text: num(n) }; })) : none('Nobody shared a link here.')),
      panel({ title: 'Message length', numbers: [['Person', 'Words', 'Letters', 'Emoji', 'Links'], c.message_length.map((x) => [x.user, x.avg_words, x.avg_characters, x.avg_emoji, x.avg_links])] },
        c.message_length.length ? [h('p', { class: 'r-note' }, 'Average words in a message'), some([...c.message_length].sort((x, y) => y.avg_words - x.avg_words), (l) => bars(l.map((x) => ({ label: x.user, value: x.avg_words, text: num(x.avg_words) }))))] : none()),
      long ? panel({ title: 'The longest message', size: 'full' }, h('figure', { class: 'r-quote' }, h('blockquote', {}, cut(long.message, 700)), h('figcaption', {}, `${long.sender}, ${date(long.date)}. ${count(long.word_count, 'word')}, ${count(long.char_count, 'letter')}.`))) : '',
      panel({ title: 'Words that belong together', note: 'Type one word to find its companions, or two to see how close they are', size: 'full' }, similar, answer),
    ),
  ]; // prettier-ignore
}

// ---- mood
const TONES = { Positive: 'warm', Neutral: 'calm', Negative: 'cold' };
async function mood(ctx) {
  let freq = 'W';
  const m = await ctx.get('mood', { frequency: freq });
  if (!m.sentiment.length) return [top('No mood to read.', 'There are no text messages in this selection.')];
  const share = Object.fromEntries(m.sentiment.map((x) => [x.sentiment, x.percent]));
  const up = (share.Positive ?? 0) >= (share.Negative ?? 0);
  const [chart, draw] = live(ctx, async () => {
    const rows = (await ctx.get('mood', { frequency: freq })).sentiment_over_time.filter((x) => x.avg_compound != null);
    if (rows.length < 2) return none('Choose a shorter period to see it move.');
    const low = rows.reduce((a, b) => (b.avg_compound < a.avg_compound ? b : a));
    return [
      line(rows.map((x) => ({ label: axis(x.period, freq), value: x.avg_compound * 100, tip: [`${x.avg_compound > 0 ? '+' : ''}${Math.round(x.avg_compound * 100)}`, `${period(x.period, freq)}, ${count(x.messages, 'message')}`] })), { label: 'Mood over time, from minus 100 to plus 100', around: true, tall: 280, format: (v) => (v > 0 ? `+${v}` : `${v}`) }),
      h('p', { class: 'r-note' }, `Above zero is warm, below is cold. The lowest point: ${period(low.period, freq)}.`),
    ];
  }); // prettier-ignore
  const people = [...m.sentiment_by_person].sort((a, b) => b.avg_compound - a.avg_compound);
  const split = (x) => parts([['Warm', x.positive_pct, 'warm'], ['Neutral', x.neutral_pct, 'calm'], ['Cold', x.negative_pct, 'cold']].map(([label, percent, tone]) => ({ label, value: percent, percent, tone }))); // prettier-ignore
  const kinds = (rows, key) => [...new Set(rows.flatMap((r) => Object.keys(r.values)))].sort((a, b) => sumOf(rows, b) - sumOf(rows, a)); // prettier-ignore
  const sumOf = (rows, k) => rows.reduce((a, r) => a + (r.values[k] ?? 0), 0);
  return [
    top(up && !share.Positive ? 'This chat stays neutral.' : up ? `${Math.round(share.Positive)}% of this chat is warm.` : `Cold messages outnumber warm ones.`, `Every message is read for its tone. This is a computer’s estimate: jokes and mixed languages can fool it.`),
    grid(
      panel({ title: 'Warm, neutral, cold', size: 'full navy', numbers: [['Tone', 'Messages', 'Share'], m.sentiment.map((x) => [x.sentiment, x.count, `${x.percent}%`])] },
        parts(m.sentiment.map((x) => ({ label: { Positive: 'Warm', Negative: 'Cold' }[x.sentiment] ?? x.sentiment, value: x.count, percent: x.percent, tone: TONES[x.sentiment] })))),
      panel({ title: 'How the mood moved', size: 'full', controls: choice('Group by', FREQ, freq, (v) => ((freq = v), draw())) }, chart),
      panel({ title: 'Feelings', numbers: [['Feeling', 'Messages', 'Share'], m.emotions.map((x) => [x.emotion, x.count, `${x.percent}%`])] }, m.emotions.length ? bars(m.emotions.map((x) => ({ label: x.emotion, value: x.percent, text: `${Math.round(x.percent)}%` }))) : none()),
      panel({ title: 'What people write about', numbers: [['Purpose', 'Messages', 'Share'], m.intents.map((x) => [x.intent, x.count, `${x.percent}%`])] }, m.intents.length ? bars(m.intents.map((x) => ({ label: x.intent, value: x.percent, top: x === m.intents.find((i) => i.intent !== 'Other'), text: `${Math.round(x.percent)}%` }))) : none()),
      people.length > 1 ? panel({ title: 'Mood by person', size: 'full', numbers: [['Person', 'Warm', 'Neutral', 'Cold', 'Average'], people.map((x) => [x.user, `${x.positive_pct}%`, `${x.neutral_pct}%`, `${x.negative_pct}%`, x.avg_compound])] }, some(people, (l) => h('ul', { class: 'r-moods' }, l.map((x) => h('li', {}, h('b', {}, x.user), split(x)))), 6)) : '',
      people.length > 1 && m.emotions_by_person.length ? panel({ title: 'Feelings by person' }, some(m.emotions_by_person, (l) => crossTable(l, kinds(m.emotions_by_person)))) : '',
      people.length > 1 && m.intents_by_person.length ? panel({ title: 'Subjects by person' }, some(m.intents_by_person, (l) => crossTable(l, kinds(m.intents_by_person)))) : '',
    ),
  ]; // prettier-ignore
}

// ---- topics
const slider = (name, min, max, value, onchange) => {
  const out = h('output', {}, String(value));
  return h('label', { class: 'r-slider' }, name, h('input', { type: 'range', min: String(min), max: String(max), value: String(value), oninput: (e) => (out.textContent = e.target.value), onchange: (e) => onchange(+e.target.value) }), out); // prettier-ignore
};
async function topics(ctx) {
  let amount = 5;
  let method = 'tfidf';
  let many = 20;
  let scope = 'person';
  let when = 'all';
  let long = 6;
  const get = () => ctx.get('topics', { only: 'words', method, keyword_count: many });
  const t = await get();
  const [found, drawTopics] = live(ctx, async () => {
    const { topics: rows, topics_messages_checked: seen } = await ctx.get('topics', { only: 'topics', count: amount });
    if (!rows.length) return none('These messages are too few or too short to form topics.');
    const all = rows.reduce((a, b) => a + b.size, 0);
    return [
      h('ol', { class: 'r-topics' }, rows.map((x) => { const list = x.top_words.split(/,\s*/); return h('li', {}, h('b', {}, `${Math.round((x.size / all) * 100)}%`), h('div', {}, h('h3', {}, list.slice(0, 3).join(', ')), h('p', {}, list.slice(3).join(', ')), h('i', { style: { '--w': x.size / rows[0].size } }))); })),
      h('p', { class: 'r-note' }, `Grouped by a computer from ${count(seen, 'message')}. The groups are a guess, not a fact.`),
    ];
  }); // prettier-ignore
  const [keys, drawKeys] = live(ctx, async () => {
    const rows = (await get()).keywords;
    const scale = Math.max(...rows.map((x) => x.score)) <= 1 ? 100 : 1; // the phrases method scores from 0 to 1
    return rows.length ? some(rows, (l) => bars(l.map((x) => ({ label: x.keyword, value: x.score, text: num(x.score * scale) }))), 10) : none(); // prettier-ignore
  });
  const special = h('div');
  const drawSpecial = () => {
    const rows = scope === 'person' ? t.distinctive_words_by_person : t.distinctive_words_by_month;
    const groups = Map.groupBy ? Map.groupBy(rows, (r) => r.group) : rows.reduce((m, r) => m.set(r.group, [...(m.get(r.group) ?? []), r]), new Map()); // prettier-ignore
    special.replaceChildren(groups.size ? some([...groups], (l) => h('ul', { class: 'r-special' }, l.map(([g, list]) => h('li', {}, h('b', {}, scope === 'person' ? g : date(`${g}-01`, 'month')), h('div', {}, list.map((x) => h('button', { onclick: () => ctx.go('messages', { q: x.word }) }, x.word)))))), 6) : none('This needs at least two people or two months.')); // prettier-ignore
  };
  drawSpecial();
  const [brief, drawBrief] = live(ctx, async () => {
    const { summary } = await ctx.get('quick-summary', { period: when, sentences: long });
    const list = summary.split(/(?<=[.!?])\.?\s+/).map((x) => x.replace(/([!?])\.$/, '$1')).filter((x, i, all) => x && all.indexOf(x) === i); // prettier-ignore
    return h(
      'ul',
      { class: 'r-brief' },
      list.map((x) => h('li', {}, x)),
    );
  });
  const first = t.keywords
    .slice(0, 3)
    .map((x) => x.keyword)
    .join(', ');
  return [
    top(first ? `The main thread: ${first}.` : 'No clear topics yet.', 'Topics, keywords and the sentences that say the most, all found without AI.'),
    grid(
      panel({ title: 'Topics', size: 'full', controls: slider('How many', 2, 10, amount, (v) => ((amount = v), drawTopics())) }, found),
      panel({ title: 'Keywords', controls: [t.keyword_methods.length > 1 && choice('Method', [['tfidf', 'Standard'], ['yake', 'Phrases'], ['keybert', 'Meaning']].filter(([k]) => t.keyword_methods.includes(k)), method, (v) => ((method = v), drawKeys())), slider('Show', 5, 40, many, (v) => ((many = v), drawKeys()))] }, keys),
      panel({ title: 'Special words', note: 'Used far more by one than by the others', controls: choice('Group by', [['person', 'Person'], ['month', 'Month']], scope, (v) => ((scope = v), drawSpecial())) }, special),
      panel({ title: 'Key sentences', note: 'Real messages, picked out as they were written', size: 'full', controls: [choice('Period', [['all', 'Whole chat'], ['week', 'Last week'], ['month', 'Last month']], when, (v) => ((when = v), drawBrief())), slider('Sentences', 3, 12, long, (v) => ((long = v), drawBrief()))] }, brief),
    ),
  ]; // prettier-ignore
}

// ---- tone and language
export const bubble = (m, mark, extra) =>
  h('li', {}, face(m.user), h('div', {}, h('b', {}, m.user), h('p', {}, mark ? mark(cut(m.message, 1200)) : cut(m.message, 1200)), h('small', {}, `${date(m.date)}, ${date(m.date, 'time')}`, extra ? `. ${extra}` : ''))); // prettier-ignore
async function tone(ctx) {
  const [s, l] = await Promise.all([ctx.get('safety'), ctx.get('language')]);
  const total = s.tone.reduce((a, b) => a + b.count, 0);
  const rude = total - (s.tone.find((x) => x.label === 'Clean')?.count ?? 0);
  const said = l.languages.reduce((a, b) => a + b.messages, 0) || 1;
  const messages = (rows, key) => some(rows, (list) => h('ul', { class: 'r-talk' }, list.map((m) => bubble(m, null, m[key]))), 5); // prettier-ignore
  const read = (v) => (v >= 90 ? 'very easy' : v >= 70 ? 'easy' : v >= 50 ? 'fairly hard' : 'hard');
  return [
    top(rude ? `${count(rude, 'message')} may hurt.` : 'Nobody is being unkind here.', `Checked ${count(total, 'message')} for insults, threats and spam. A word list does this, so it misses sarcasm and sometimes flags a joke.`),
    grid(
      panel({ title: 'Unkind messages', size: 'full', numbers: [['Label', 'Messages', 'Share'], s.tone.map((x) => [x.label, x.count, `${x.percent}%`])] },
        rude ? [bars(s.tone.filter((x) => x.label !== 'Clean').map((x) => ({ label: x.label, value: x.count, text: num(x.count) }))), h('details', { class: 'r-more' }, h('summary', {}, 'Read the messages'), messages(s.flagged_messages, 'label'))] : none('None found.')),
      rude && s.tone_by_person.length > 1 ? panel({ title: 'By person', note: 'Share of their own messages', numbers: [['Person', 'Flagged'], s.tone_by_person.map((x) => [x.user, `${x.flagged_pct}%`])] }, some(s.tone_by_person, (r) => bars(r.map((x) => ({ label: x.user, value: x.flagged_pct, text: `${num(x.flagged_pct)}%` }))))) : '',
      panel({ title: 'Looks like spam', size: rude ? '' : 'full', note: 'Repeated or advertising messages' }, facts([['Messages', num(s.spam.flagged_messages)], ['Share of the chat', `${num(s.spam.spam_rate_pct)}%`]]), s.spam_messages.length ? h('details', { class: 'r-more' }, h('summary', {}, 'Read the messages'), messages(s.spam_messages)) : ''),
      panel({ title: 'Languages', note: l.languages_messages_checked < ctx.info.message_count ? `Judged from ${count(l.languages_messages_checked, 'message')}` : '', numbers: [['Language', 'Messages'], l.languages.map((x) => [x.language, x.messages])] }, l.languages.length ? bars(l.languages.map((x) => ({ label: x.language, value: x.messages, text: `${Math.round((x.messages / said) * 100)}%` }))) : none()),
      panel({ title: 'Easy to read?', note: 'Flesch reading ease: higher is easier', numbers: [['Person', 'Score'], l.readability_by_person.map((x) => [x.user, x.avg_readability])] }, l.readability_by_person.length ? some(l.readability_by_person, (r) => bars(r.map((x) => ({ label: x.user, value: Math.min(Math.max(x.avg_readability, 0), 120), text: `${Math.round(x.avg_readability)}, ${read(x.avg_readability)}` })), { max: 120 })) : none()),
    ),
  ]; // prettier-ignore
}

// ---- the messages themselves
async function messages(ctx) {
  const note = ctx.note ?? {};
  ctx.note = null;
  const STEP = 40;
  let q = note.q ?? '';
  let on = '';
  let pattern = false;
  let turn = 0;
  const result = h('p', { class: 'r-note', role: 'status' });
  const list = h('ul', { class: 'r-talk' });
  const more = h(
    'button',
    { class: 'btn ghost', hidden: true, onclick: () => load(list.children.length) },
    'Show more',
  );
  const mark = (text) => {
    if (!q || pattern) return text;
    const at = text.toLowerCase().indexOf(q.toLowerCase());
    return at < 0 ? text : [text.slice(0, at), h('mark', {}, text.slice(at, at + q.length)), text.slice(at + q.length)];
  };
  const load = async (offset = 0) => {
    const mine = ++turn;
    try {
      const got = await ctx.get('messages', { q, on, pattern: pattern || '', offset, limit: STEP });
      if (mine !== turn) return;
      if (!offset) list.replaceChildren();
      list.append(...got.messages.map((m) => bubble(m, mark)));
      result.textContent = got.total ? `${count(got.total, 'message')}${q ? ` with “${q}”` : ''}` : 'Nothing found. Try another word or remove a filter.'; // prettier-ignore
      more.hidden = list.children.length >= got.total;
    } catch (error) {
      if (mine !== turn) return;
      list.replaceChildren();
      more.hidden = true;
      result.replaceChildren(ctx.failed(error));
    }
  };
  let timer;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(load, 250);
  };
  const box = h('input', { type: 'search', value: q, placeholder: 'A word or part of a sentence', maxlength: '200', oninput: (e) => ((q = e.target.value), soon()) }); // prettier-ignore
  box.ariaLabel = 'Search the messages';
  await load();
  return [
    top('Read it again.', 'Search every message. The person and dates chosen above count here too.'),
    h('div', { class: 'r-search' }, box,
      h('label', {}, 'On one day', h('input', { type: 'date', min: ctx.info.first_date.slice(0, 10), max: ctx.info.last_date.slice(0, 10), onchange: (e) => ((on = e.target.value), load()) })),
      h('label', { class: 'r-check' }, h('input', { type: 'checkbox', onchange: (e) => ((pattern = e.target.checked), load()) }), 'Search by pattern (regex)')),
    result, list, more,
  ]; // prettier-ignore
}

// ---- downloads
async function download(ctx) {
  const got = await ctx.get('messages', { limit: 6 });
  const sorry = h('div', { 'aria-live': 'polite' });
  const files = [['xlsx', 'Excel', 'Sort and count it yourself'], ['csv', 'CSV', 'Opens in any spreadsheet'], ['pdf', 'PDF', 'To print or keep']]; // prettier-ignore
  const save = async (e, format) => {
    const button = e.currentTarget;
    button.disabled = true;
    button.classList.add('busy');
    sorry.replaceChildren();
    try {
      const url = URL.createObjectURL(await ctx.file('export', { format }));
      h('a', { href: url, download: `shadowtrace_export.${format}` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 20000);
    } catch (error) {
      sorry.replaceChildren(ctx.failed(error));
    }
    button.disabled = false;
    button.classList.remove('busy');
  };
  return [
    top('Take the evidence with you.', `${count(got.total, 'message')} in this selection, with the date, the person and the text. The filters above decide what goes in.`),
    h('div', { class: 'r-files' }, files.map(([format, name, why]) => h('button', { onclick: (e) => save(e, format) }, h('b', {}, name), h('span', {}, why)))),
    sorry,
    grid(panel({ title: 'A first look', size: 'full' }, table(['Date', 'Person', 'Message'], got.messages.map((m) => [`${date(m.date)}, ${date(m.date, 'time')}`, m.user, cut(m.message, 160)])))),
  ]; // prettier-ignore
}

export const GROUPS = ['Summary', 'Bond', 'People', 'Time', 'Words', 'Ask'];
export const SECTIONS = [
  { id: 'overview', group: 'Summary', name: 'Summary', load: overview },
  { id: 'bond', group: 'Bond', name: 'Interest and balance', asks: 'Who cares more?', load: bond },
  { id: 'flags', group: 'Bond', name: 'Red and green flags', asks: 'What should you notice?', load: flags },
  { id: 'direction', group: 'Bond', name: 'Direction', asks: 'Closer or further apart?', load: direction },
  { id: 'humour', group: 'Bond', name: 'Humour and tone', asks: 'How does it sound?', load: humour },
  { id: 'people', group: 'People', name: 'The line-up', asks: 'Who is who?', load: people },
  { id: 'replies', group: 'People', name: 'Replies', asks: 'Who answers first?', load: conversations },
  { id: 'tone', group: 'People', name: 'Tone and language', asks: 'How does each one write?', load: tone },
  { id: 'activity', group: 'Time', name: 'Activity', asks: 'When do you talk?', load: activity },
  { id: 'mood', group: 'Time', name: 'Mood', asks: 'How does it feel?', load: mood },
  { id: 'words', group: 'Words', name: 'Words and emoji', asks: 'What comes up most?', load: words },
  { id: 'topics', group: 'Words', name: 'Topics', asks: 'What is it about?', load: topics },
  { id: 'messages', group: 'Words', name: 'Messages', asks: 'Find any message', load: messages },
  { id: 'ask', group: 'Ask', name: 'Ask the detective', load: assistant },
  { id: 'download', name: 'Download', load: download },
];
