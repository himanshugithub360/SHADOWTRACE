// The Relationship pages: how two people treat each other. The backend counts everything, no AI is used.
import { count, date, h, minutes, num } from './api.js';
import { bars, face, line } from './charts.js';
import { bubble, grid, none, panel, some, top, versus } from './sections.js';

let pair = null; // [first, second] once somebody chose
const ask = (ctx) => {
  const known = pair?.every((p) => ctx.info.participants.includes(p));
  return ctx.get('relationship', known ? { a: pair[0], b: pair[1] } : ctx.person ? { a: ctx.person } : {});
};

// every page starts the same: who is compared, and what to do when there is too little to go on
const page = (draw) => async (ctx) => {
  if (ctx.info.participants.length < 2)
    return [top('This takes two.', 'Only one person writes in this chat, so there is nothing to compare.')];
  const r = await ask(ctx);
  const [a, b] = r.people;
  const people = ctx.info.participants;
  const pick = (name, i) => {
    const el = h('select', { 'aria-label': name, onchange: (e) => {
      const next = [...r.people];
      if (next[1 - i] === e.target.value) next[1 - i] = next[i];
      next[i] = e.target.value;
      pair = next;
      ctx.go(location.hash.slice(1));
    } }, people.map((p) => h('option', { value: p }, p))); // prettier-ignore
    el.value = r.people[i];
    return el;
  };
  const who = people.length > 2 && h('div', { class: 'r-who-two' }, h('span', {}, 'Looking at'), pick('First person', 0), h('span', {}, 'and'), pick('Second person', 1)); // prettier-ignore
  if (!r.enough)
    return [top('Too few messages between these two.', `${a} and ${b} each need at least ${r.needed} text messages here. Choose other people or a longer period.`), who]; // prettier-ignore
  const [head, ...rest] = draw(ctx, r, a, b);
  const note = r.group ? 'This is a group: only what these two wrote is compared, and some of it was meant for others.' : ''; // prettier-ignore
  return [head, who, ...rest, h('p', { class: 'r-note r-end' }, `${note} These are estimates from how people write, not from how they feel.`.trim())]; // prettier-ignore
};
const signals = (parts, names) =>
  h('ul', { class: 'r-signals' }, Object.entries(names).filter(([k]) => k in parts).map(([k, [name, why]]) => h('li', {}, h('span', { title: why }, name), h('i', { style: { '--w': parts[k] / 100 } }), h('b', {}, String(parts[k]))))); // prettier-ignore
const score = (value, after = 'out of 100') => h('p', { class: 'r-score' }, h('b', {}, String(value)), after);
const level = (v) => (v >= 75 ? 'High' : v >= 50 ? 'Good' : v >= 30 ? 'Low' : 'Very low');

// ---- interest and balance
const INTEREST = {
  starting: ['Writes first', 'How often they start after four quiet hours'],
  replying: ['Quick replies', 'Two minutes is 100, half a day is 0'],
  effort: ['Effort', 'How many words they write next to the other person'],
  asking: ['Asks questions', 'Questions show interest in the other person'],
  warmth: ['Warm words', 'Kind, caring or thankful messages'],
  showing_up: ['Shows up', 'Weeks with at least one message'],
};
const MATCH = {
  same_hours: ['Same hours', 'You write at the same time of day'],
  same_pace: ['Same pace', 'You reply about as fast as each other'],
  same_length: ['Same length', 'Your messages are about as long'],
  same_warmth: ['Same warmth', 'You are about as warm to each other'],
  same_humour: ['Same humour', 'You laugh about as often'],
  equal_share: ['Equal share', 'You write about as much'],
};
const CRUSH = {
  sweet_words: ['Sweet words', 'Compliments, hearts, “I miss you”'],
  late_nights: ['Late nights', 'Messages between 10 pm and 3 am'],
  quick_replies: ['Quick replies', ''],
  curiosity: ['Curiosity', 'Questions'],
  laughing: ['Laughing', ''],
};
const WORK = { messages: 'Messages', words: 'Words', starts: 'Writes first', questions: 'Questions', warm: 'Warm messages', plans: 'Suggests a plan' }; // prettier-ignore
export const bond = page((ctx, r, a, b) => {
  const [x, y] = [r.interest[a].score, r.interest[b].score];
  const [most, least] = x >= y ? [a, b] : [b, a];
  const title = Math.abs(x - y) < 10 ? `${a} and ${b} try equally hard.` : `${most} puts in more than ${least}.`;
  const heavy = r.balance.share[a] >= 50 ? a : b;
  const share = r.balance.share[heavy];
  return [
    top(title, 'Interest here means effort: who writes first, who answers, who asks and who is kind.'),
    grid(
      ...[a, b].map((p, i) =>
        panel({ title: `Interest from ${p}`, note: level(r.interest[p].score), size: i ? '' : 'navy' }, score(r.interest[p].score), signals(r.interest[p].parts, INTEREST)), // prettier-ignore
      ),
      panel({ title: 'Give and take', note: share < 58 ? 'The two of you carry this chat together' : `${heavy} does ${share}% of the work`, size: 'full', numbers: [['What', a, b], r.balance.rows.map((q) => [WORK[q.what], q[a], q[b]])] }, // prettier-ignore
        versus(a, b, r.balance.rows.map((q) => [WORK[q.what], q[a], q[b]]))), // prettier-ignore
      panel({ title: 'Compatibility', note: 'How alike your ways of writing are', size: 'ivory' }, score(r.compatibility.score), signals(r.compatibility.parts, MATCH)), // prettier-ignore
      panel({ title: 'Crush score', note: 'Just for fun: friends and family send hearts too' },
        h('div', { class: 'r-crush' }, [a, b].map((p) => h('div', {}, h('p', {}, face(p), h('b', {}, p)), h('p', { class: 'r-score small' }, h('b', {}, String(r.crush[p].score)), level(r.crush[p].score).toLowerCase())))),
        signalsOfBoth(r, a, b),
        [a, b].some((p) => r.crush[p].signs) ? h('details', { class: 'r-more' }, h('summary', {}, 'Read the sweet messages'), h('ul', { class: 'r-talk' }, [a, b].flatMap((p) => r.crush[p].examples).map((m) => bubble(m)))) : h('p', { class: 'r-note' }, 'No sweet words found, so the score stays low.')),
    ), // prettier-ignore
  ];
});
const signalsOfBoth = (r, a, b) =>
  versus(a, b, Object.entries(CRUSH).map(([k, [name]]) => [name, r.crush[a].parts[k], r.crush[b].parts[k]])); // prettier-ignore

// ---- flags. Each: [title, what it can mean]. {p} is the person, {q} the other one.
const RED = {
  danger: ['{p} may not be safe', 'These words can be a joke, but take them seriously. Ask directly how they are. If anybody is in danger, call your local emergency number.'], // prettier-ignore
  threats: ['Threats from {p}', 'A threat is never a normal part of an argument. Talk to somebody you trust, and keep these messages.'],
  control: ['{p} may be trying to control', 'Asking for passwords, your location or who you talk to can be worry. When it keeps happening, it is control.'],
  insults: ['Insults from {p}', 'Friends sometimes say this for fun. If it hurt, it counts.'],
  guilt: ['{p} uses guilt', 'Sentences like “if you loved me” push somebody instead of asking them.'],
  dismissal: ['{p} brushes feelings aside', '“You are overreacting” ends a talk without an answer.'],
  dry: ['Short answers from {p}', '{n}% of their messages are only an “ok” or something like it.'],
  no_plans: ['{p} avoids firm plans', 'Many plans are answered with “maybe” or “I’ll let you know”.'],
  always_starts: ['{p} always writes first', '{n}% of the conversations begin with them.'],
  no_answer: ['{p} leaves messages unanswered', 'The other one had to write again after hours of silence.'],
  slower: ['{p} answers more slowly now', 'Usually {from} at the beginning, {to} lately.'],
  one_sided: ['{p} carries this chat', 'They do {n}% of the writing, asking and starting.'],
  comes_and_goes: ['Contact comes and goes', 'There are silences of more than a week. The longest took {longest} days.'],
  cooled: ['Contact dropped suddenly', 'It cooled down around {since}. The Direction page shows the whole line.'],
  hot_and_cold: ['Hot one week, cold the next', 'The contact changes strongly from week to week.'],
}; // prettier-ignore
const GREEN = {
  warm: ['{p} is warm', '{n}% of their messages are kind, caring or thankful.'],
  caring: ['{p} looks after the other', 'They ask how it is going and wish well.'],
  thankful: ['{p} says thank you', 'Small thanks keep people close.'],
  sorry: ['{p} can say sorry', 'Admitting a mistake builds trust.'],
  balanced: ['You share the effort', 'Neither of you has to carry the chat alone.'],
  both_start: ['You both write first', 'Nobody has to wait for the other one to begin.'],
  quick: ['You answer each other', 'A reply usually takes {from} or less.'],
  laugh_together: ['You laugh together', 'Both of you do, {times} times in total.'],
};
const say = (text, f, other) =>
  text.replaceAll('{p}', f.person ?? '').replaceAll('{q}', other).replace('{n}', f.percent).replace('{times}', num(f.times)).replace('{longest}', f.longest).replace('{since}', f.since ? date(f.since) : '') // prettier-ignore
    .replace('{from}', minutes(f.before ?? f.minutes)).replace('{to}', minutes(f.after)); // prettier-ignore
export const flags = page((ctx, r, a, b) => {
  const { red, green, checked } = r.flags;
  const bad = red.filter((f) => f.level === 'serious').length;
  const one = (f, words) => {
    const [title, why] = words[f.kind].map((t) => say(t, f, f.person === a ? b : a));
    return h('li', { class: f.level === 'serious' && words === RED ? 'serious' : '' },
      h('div', {}, h('h3', {}, title), f.count ? h('span', {}, count(f.count, f.kind === 'comes_and_goes' ? 'silence' : 'message')) : ''),
      h('p', {}, why),
      f.examples.length ? h('details', { class: 'r-more' }, h('summary', {}, f.kind === 'comes_and_goes' ? 'Read the first words after it' : f.kind === 'no_answer' ? 'Read what was written again' : 'Read the messages'), h('ul', { class: 'r-talk' }, f.examples.map((m) => bubble(m)))) : ''); // prettier-ignore
  };
  return [
    top(bad ? `${count(bad, 'thing')} here ${bad === 1 ? 'needs' : 'need'} care.` : red.length ? `${count(red.length, 'thing')} to keep an eye on.` : 'No red flags found.',
      `${count(checked, 'message')} checked for threats, control, guilt, insults, silence and one-sided effort. A word list does this: it can miss sarcasm and take a joke seriously, so read the messages before you judge.`),
    grid(
      panel({ title: 'Red flags', note: red.length ? 'The most serious first' : '' }, red.length ? h('ul', { class: 'r-flags red' }, red.map((f) => one(f, RED))) : none('Nothing worrying in the way these two write.')),
      panel({ title: 'Green flags', note: green.length ? 'What goes well' : '' }, green.length ? h('ul', { class: 'r-flags green' }, green.map((f) => one(f, GREEN))) : none('No clear good signs either. That often means the chat is mostly practical.')),
    ),
  ]; // prettier-ignore
});

// ---- where it is going
const VERDICT = {
  closer: ['{a} and {b} are growing closer.', 'Lately there is more contact, more warmth or a faster answer than before.'],
  steady: ['{a} and {b} are holding steady.', 'Lately the contact is about the same as before.'],
  apart: ['{a} and {b} are drifting apart.', 'Lately there is less contact, less warmth or a slower answer than before. Busy weeks can do this too.'],
  unclear: ['Too early to tell.', 'A direction needs at least four weeks and sixty messages.'],
}; // prettier-ignore
const CHANGE = {
  messages: ['Messages a day', num],
  words: ['Words a message', num],
  warmth: ['Warm messages', (v) => `${Math.round(v)}%`],
  questions: ['Questions', (v) => `${Math.round(v)}%`],
  reply: ['Usual reply', minutes],
};
export const direction = page((ctx, r, a, b) => {
  const { periods, turning_points: turns, period_days: size } = r.hot_and_cold;
  const d = r.direction;
  const [title, text] = VERDICT[d.verdict];
  const unit = size === 7 ? 'week' : 'month';
  const span = (p) => (p.from === p.to ? date(p.from) : `${date(p.from, 'short')} to ${date(p.to)}`);
  const hot = periods.reduce((x, y) => (y.heat > x.heat ? y : x));
  const cold = periods.reduce((x, y) => (y.heat < x.heat ? y : x));
  return [
    top(title.replace('{a}', () => a).replace('{b}', () => b), text),
    grid(
      panel({ title: 'Hot and cold', note: `How much, how warm and how fast you write, ${unit} by ${unit}`, size: 'full navy', numbers: [['From', 'To', 'Heat', 'Messages'], periods.map((p) => [date(p.from), date(p.to), p.heat, p.messages])] },
        periods.length > 1 ? [
          line(periods.map((p) => ({ label: date(p.from, 'short'), value: p.heat, tip: [`${p.heat} out of 100`, `${span(p)}, ${count(p.messages, 'message')}`] })), { label: `Heat ${unit} by ${unit}. The warmest: ${span(hot)}. The coldest: ${span(cold)}.`, tall: 280 }),
          h('p', { class: 'r-note' }, `The warmest ${unit}: ${span(hot)}. The coldest: ${span(cold)}.`),
        ] : none(`This needs more than one ${unit}.`)),
      panel({ title: 'Turning points', note: 'When something shifted' },
        turns.length ? h('ol', { class: 'r-turns' }, turns.map((t) => h('li', {}, h('b', { class: t.change > 0 ? 'up' : 'down' }, t.change > 0 ? 'Warmer' : 'Colder'), h('span', {}, `around ${date(t.from)}`), h('button', { class: 'link', onclick: () => ctx.between(t.from, t.to) }, 'Read that time')))) : none('No sudden change. The contact stays even.')),
      panel({ title: 'If nothing changes', note: 'The line of the last weeks, carried on' },
        d.outlook ? [h('p', { class: 'r-score small' }, h('b', {}, d.outlook.low === d.outlook.high ? num(d.outlook.high) : `${num(d.outlook.low)} to ${num(d.outlook.high)}`)), h('p', { class: 'r-note' }, `messages in the ${unit} after this chat ends. A guess from the past, not a promise.`)] : none('Not enough weeks to look ahead.')),
      d.changes.length ? panel({ title: `The last ${count(d.recent_days, 'day')} against before`, size: 'full' },
        h('div', { class: 'r-scroll' }, h('table', { class: 'r-change' }, h('thead', {}, h('tr', {}, ['', 'Before', 'Lately', ''].map((t) => h('th', {}, t)))),
          h('tbody', {}, d.changes.map((c) => { const [name, f] = CHANGE[c.what]; return h('tr', {}, h('th', {}, name), h('td', {}, f(c.before)), h('td', {}, f(c.after)), h('td', {}, c.better == null ? 'About the same' : c.better ? h('b', { class: 'up' }, 'Better') : h('b', { class: 'down' }, 'Less'))); }))))) : '',
    ),
  ]; // prettier-ignore
});

// ---- humour and tone
const TONE = { affectionate: 'Affectionate', caring: 'Caring', thankful: 'Thankful', sorry: 'Apologetic', playful: 'Playful', defensive: 'Defensive', distant: 'Distant', dry: 'Dry' }; // prettier-ignore
export const humour = page((ctx, r, a, b) => {
  const { humour: fun, tone } = r;
  const main = (p) => Object.entries(tone[p].share).sort((x, y) => y[1] - x[1])[0];
  const [ta, tb] = [main(a), main(b)];
  const made = fun.made_the_other_laugh;
  const funny = made[a] === made[b] ? null : made[a] > made[b] ? a : b;
  const title = fun.score >= 60 ? `${a} and ${b} are funny together.` : funny && made[funny] >= 3 ? `${funny} is the funny one.` : ta[1] >= 5 ? `${a} sounds ${TONE[ta[0]].toLowerCase()}.` : 'A mostly practical chat.'; // prettier-ignore
  return [
    top(title, 'Laughter is counted from “haha”, “lol” and laughing emoji. Tones come from the words people choose.'),
    grid(
      panel({ title: 'Banter score', note: `${fun.share}% of the messages laugh`, size: 'ivory' }, score(fun.score),
        h('ul', { class: 'r-crew' }, [a, b].map((p) => h('li', { class: 'r-laugh' }, face(p), h('span', {}, h('b', {}, p), h('small', {}, `laughed ${count(fun.laughs[p], 'time')}, made the other laugh ${num(made[p])}`)))))),
      panel({ title: 'The jokes that landed', note: 'Each was answered with a laugh' }, fun.jokes.length ? h('ul', { class: 'r-talk' }, fun.jokes.map((m) => bubble(m))) : none('No joke that was answered with a laugh.')),
      ...[a, b].map((p) => {
        const rows = Object.entries(tone[p].share).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
        const s = tone[p].shift;
        return panel({ title: `How ${p} sounds`, note: 'Share of their messages', numbers: [['Tone', 'Share'], Object.entries(tone[p].share).map(([k, v]) => [TONE[k], `${v}%`])] },
          rows.length ? some(rows, (l) => bars(l.map(([k, v]) => ({ label: TONE[k], value: v, text: `${num(v)}%` })))) : none('Neutral: none of the eight tones stands out.'),
          s ? h('p', { class: 'r-shift' }, h('b', {}, 'A shift. '), `${TONE[s.tone]} messages went from ${s.before}% to ${s.after}% in the second half.`) : '');
      }),
    ),
  ]; // prettier-ignore
});

// ---- the short version on the summary page
export async function brief(ctx) {
  if (ctx.info.participants.length < 2) return null;
  const r = await ask(ctx).catch(() => null);
  if (!r?.enough) return null;
  const [a, b] = r.people;
  const { red, green } = r.flags;
  const box = (id, value, text) => h('a', { href: `#${id}` }, h('b', {}, value), h('span', {}, text));
  return panel({ title: `Between ${a} and ${b}`, note: 'Estimated from how they write', size: 'full navy' },
    h('div', { class: 'r-between' },
      box('bond', `${r.interest[a].score} and ${r.interest[b].score}`, 'Interest, out of 100'),
      box('direction', { closer: 'Closer', steady: 'Steady', apart: 'Apart', unclear: 'Unclear' }[r.direction.verdict], 'Direction'),
      box('flags', String(red.length), `red ${red.length === 1 ? 'flag' : 'flags'}, ${green.length} green`),
      box('humour', String(r.humour.score), 'Banter, out of 100'))); // prettier-ignore
}
