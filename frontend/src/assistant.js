// The AI part of the report. Nothing is sent to an AI provider before the visitor agrees.
import { count, date, h } from './api.js';
import { bubble, choice, live, panel, top, written } from './sections.js';

const NAMES = { gemini: 'Google Gemini', groq: 'Groq', openrouter: 'OpenRouter', mistral: 'Mistral' };
const IDEAS = ['What were the main topics?', 'Who talks the most?', 'When was the conversation most positive?', 'What patterns stand out?']; // prettier-ignore
const agreed = `shadowtrace-ai`;
let talk = []; // [{ question, answer, sources }]
let papers = []; // finished reports, newest first
let mode = 'ask';
let advice = []; // [{ question, answer }] with the coach
let me = null; // who the visitor is, and who they write to
let other = null;

export async function assistant(ctx) {
  const status = await ctx.aiStatus();
  const asked = ctx.note?.question; // typed on the summary page
  ctx.note = null;
  const to = [...new Set([...status.answers_from, ...status.search_uses])].map((x) => NAMES[x] ?? x).join(' and ');
  if (!status.available) return [top('The detective is off duty.', 'AI isn’t set up on this server. Everything else in the report works without it.')]; // prettier-ignore
  if (sessionStorage.getItem(agreed) !== ctx.info.chat_id)
    return [
      top('Ask anything about this chat.', asked ? `Your question: ${asked}` : 'Who planned the trip? What was the argument about? Get an answer with the messages behind it.'), // prettier-ignore
      h(
        'section',
        { class: 'r-consent' },
        h('h2', {}, 'First, your permission'),
        h('p', {}, `This is the only part of the report that uses AI. Names and messages from the chat are sent to ${to}, a company outside ShadowTrace. Nothing is sent until you agree.`), // prettier-ignore
        h('button', { class: 'btn main', onclick: () => {
          sessionStorage.setItem(agreed, ctx.info.chat_id);
          ctx.go('ask', asked && { question: asked });
        } }, asked ? 'I agree, ask it' : 'I agree, start the questions'),
      ),
    ]; // prettier-ignore
  const body = h('div', { class: 'r-desk' });
  let first = asked;
  if (asked) mode = 'ask';
  const views = {
    ask: () => chat(ctx, first),
    papers: () => reports(ctx),
    find: () => finder(ctx),
    coach: () => coach(ctx),
    reply: () => replies(ctx),
  };
  const show = () => body.replaceChildren(views[mode]());
  show();
  first = null;
  return [
    top('Ask the detective.', `Answers come from ${to} and can be wrong. Check the messages behind them.`),
    h('div', { class: 'r-tabs' }, choice('What to do', [['ask', 'Ask'], ctx.info.participants.length > 1 && ['coach', 'Coach'], ctx.info.participants.length > 1 && ['reply', 'Help me reply'], ['papers', 'Written reports'], ['find', 'Find by meaning']].filter(Boolean), mode, (v) => ((mode = v), show()))), // prettier-ignore
    body,
  ];
}

const hit = (s) => {
  const m = s.metadata ?? {};
  const when = m.start_date ? (m.end_date && m.end_date !== m.start_date ? `${date(m.start_date)} to ${date(m.end_date)}` : date(m.start_date)) : ''; // prettier-ignore
  return h('li', {}, h('p', {}, s.text), h('small', {}, [when, m.participants && [m.participants].flat().join(', ')].filter(Boolean).join('. '))); // prettier-ignore
};

function chat(ctx, first) {
  const log = h('div', { class: 'r-log', 'aria-live': 'polite' });
  const input = h('textarea', { rows: '1', maxlength: '2000', placeholder: 'Ask about your conversation' });
  input.ariaLabel = 'Your question';
  const turn = (t) =>
    h(
      'article',
      {},
      h('p', { class: 'me' }, t.question),
      t.node ?? [
        written(t.answer),
        t.sources?.length ? h('details', { class: 'r-more' }, h('summary', {}, `${count(t.sources.length, 'part')} of the chat used`), h('ul', { class: 'r-hits' }, t.sources.map(hit))) : '', // prettier-ignore
      ],
    );
  const ideas = () =>
    h('div', { class: 'r-ideas' }, IDEAS.map((q) => h('button', { onclick: () => send(q) }, q))); // prettier-ignore
  const draw = () =>
    log.replaceChildren(...(talk.length ? [...talk.map(turn), h('button', { class: 'link', onclick: () => ((talk = []), draw()) }, 'Clear the conversation')] : [ideas()])); // prettier-ignore
  let busy = false;
  async function send(question) {
    if (busy || !question.trim()) return;
    busy = true;
    input.value = '';
    grow();
    const wait = { question, node: h('p', { class: 'r-think', role: 'status' }, 'Following the trail') };
    log.replaceChildren(...talk.map(turn), turn(wait));
    log.lastChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    try {
      const got = await ctx.post('ai/ask', { question, history: talk.slice(-8).map(({ question, answer }) => ({ question, answer })) }); // prettier-ignore
      talk.push({ question, answer: got.answer, sources: got.sources });
      draw();
    } catch (error) {
      log.lastChild.lastChild.replaceWith(ctx.failed(error, () => ((busy = false), send(question))));
    }
    busy = false;
  }
  const grow = () => {
    input.style.height = 'auto';
    if (input.scrollHeight) input.style.height = `${input.scrollHeight}px`;
  };
  input.addEventListener('input', grow);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    send(input.value);
  });
  draw();
  if (first) send(first);
  return h('div', { class: 'r-chatbox' }, log, h('form', { class: 'r-write', onsubmit: (e) => (e.preventDefault(), send(input.value)) }, input, h('button', { class: 'btn main compact' }, 'Ask'))); // prettier-ignore
}

// ---- who is asking, and about whom
function sides(ctx, changed) {
  const people = ctx.info.participants;
  if (!people.includes(me)) me = people[0];
  if (!people.includes(other) || other === me) other = people.find((p) => p !== me);
  const pick = (value, set) => h('select', { onchange: (e) => (set(e.target.value), changed()) }, people.map((p) => h('option', { value: p, selected: p === value }, p))); // prettier-ignore
  return h('div', { class: 'r-who-two' },
    h('label', {}, 'I am', pick(me, (v) => { if (v === other) other = me; me = v; })),
    h('label', {}, 'writing with', pick(other, (v) => { if (v === me) me = other; other = v; }))); // prettier-ignore
}
const HELP = 'The coach is a computer. It can be wrong, and it doesn’t replace a person you trust.';

function coach(ctx) {
  const box = h('div', { class: 'r-chatbox' });
  const log = h('div', { class: 'r-log', 'aria-live': 'polite' });
  const input = h('textarea', { rows: '2', maxlength: '2000', placeholder: 'What is on your mind?' });
  input.ariaLabel = 'Your question for the coach';
  let busy = false;
  const turn = (t) => h('article', {}, h('p', { class: 'me' }, t.question), t.node ?? written(t.answer));
  const draw = () => {
    const ideas = ['What should I do next?', `Is ${other} interested in this conversation?`, 'How do I bring up something difficult?', 'What could I do better?']; // prettier-ignore
    log.replaceChildren(...(advice.length ? [...advice.map(turn), h('button', { class: 'link', onclick: () => ((advice = []), draw()) }, 'Start again')] : [h('div', { class: 'r-ideas' }, ideas.map((q) => h('button', { onclick: () => send(q) }, q)))])); // prettier-ignore
  };
  async function send(question) {
    if (busy || !question.trim()) return;
    busy = true;
    input.value = '';
    log.replaceChildren(...advice.map(turn), turn({ question, node: h('p', { class: 'r-think', role: 'status' }, 'Thinking about it') })); // prettier-ignore
    log.lastChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const mine = advice;
    try {
      const got = await ctx.post('ai/coach', { me, other, question, history: advice.slice(-4) });
      if (mine === advice) {
        advice.push({ question, answer: got.text });
        draw();
      }
    } catch (error) {
      log.lastChild.lastChild.replaceWith(ctx.failed(error, () => ((busy = false), send(question))));
    }
    busy = false;
  }
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    send(input.value);
  });
  // another pair is another conversation
  const people = h('div');
  const pair = () => (people.replaceChildren(sides(ctx, () => ((advice = []), pair()))), draw());
  pair();
  box.append(people, log, h('form', { class: 'r-write', onsubmit: (e) => (e.preventDefault(), send(input.value)) }, input, h('button', { class: 'btn main compact' }, 'Ask')), h('p', { class: 'r-note' }, HELP)); // prettier-ignore
  return box;
}

function replies(ctx) {
  let tone = 'warm';
  const message = h('textarea', { rows: '3', maxlength: '2000', placeholder: 'Paste the message, or leave this empty for their last one' }); // prettier-ignore
  const goal = h('input', { maxlength: '500', autocomplete: 'off', placeholder: 'For example: I can’t come, but I want to see them soon' }); // prettier-ignore
  const out = h('div', { 'aria-live': 'polite' });
  const people = h('div');
  const pair = () => people.replaceChildren(sides(ctx, () => (pair(), out.replaceChildren())));
  pair();
  const copy = async (e, text) => {
    const b = e.currentTarget;
    await navigator.clipboard.writeText(text).then(() => (b.textContent = 'Copied'), () => (b.textContent = 'Select the text to copy it')); // prettier-ignore
    setTimeout(() => (b.textContent = 'Copy'), 2000);
  };
  const run = async (button) => {
    button.disabled = true;
    out.replaceChildren(h('p', { class: 'r-think', role: 'status' }, 'Writing three replies'));
    try {
      const got = await ctx.post('ai/reply', { me, other, message: message.value, goal: goal.value, tone });
      out.replaceChildren(
        h('ul', { class: 'r-talk' }, h('li', {}, bubble({ user: other, message: got.to, date: ctx.info.last_date }).children[1])), // prettier-ignore
        h('ul', { class: 'r-replies' }, got.replies.map((t) => h('li', {}, h('p', {}, t), h('button', { class: 'btn ghost compact', onclick: (e) => copy(e, t) }, 'Copy')))), // prettier-ignore
        h('p', { class: 'r-note' }, 'Change the words until they sound like you. ShadowTrace never sends anything.'),
      );
      out.querySelector('small')?.remove();
    } catch (error) {
      out.replaceChildren(ctx.failed(error, () => run(button)));
    }
    button.disabled = false;
  };
  const button = h('button', { class: 'btn main compact' }, 'Write three replies');
  return h('div', { class: 'r-reply' }, people,
    h('form', { onsubmit: (e) => (e.preventDefault(), run(button)) },
      h('label', {}, 'What do you want to answer?', message),
      h('label', {}, 'What do you want to say? (optional)', goal),
      h('div', {}, choice('Tone', [['warm', 'Warm'], ['honest', 'Honest'], ['playful', 'Playful'], ['calm', 'Calm'], ['firm', 'Firm']], tone, (v) => (tone = v))),
      button),
    out); // prettier-ignore
}

function reports(ctx) {
  const people = ctx.info.participants;
  const who = ctx.person ? ` of ${ctx.person}` : '';
  const pick = (name, value) => {
    const el = h(
      'select',
      { onclick: (e) => e.stopPropagation() },
      people.map((p) => h('option', { value: p }, p)),
    );
    el.ariaLabel = name;
    el.value = value;
    return el;
  };
  const one = pick('Person', ctx.person || people[0]);
  const a = pick('First person', people[0]);
  const b = pick('Second person', people[1] ?? people[0]);
  const ask = (name, body, extra) => async () => (await ctx.post(`ai/${name}`, body?.(), extra?.())).text;
  const JOBS = [
    ['The whole story', 'What this chat is about, start to finish', ask('summary')],
    ['The last day', 'A short summary', ask('summary', null, () => ({ period: 'day' }))],
    ['The last week', 'A short summary', ask('summary', null, () => ({ period: 'week' }))],
    ['The last month', 'A short summary', ask('summary', null, () => ({ period: 'month' }))],
    ['Insights', 'What stands out in the numbers', ask('insights')],
    ['Suggestions', 'Ideas for better conversations', ask('recommendations')],
    ['Highlights', 'The moments worth remembering', ask('highlights')],
    ['The score, explained', 'Why this chat got its number', async () => {
      const q = await ctx.post('ai/quality', null, { explain: true });
      return `**${Math.round(q.score)} out of 100**\n${q.narrative ?? 'The explanation isn’t available right now.'}`;
    }],
    ['One person’s style', 'How someone comes across in writing', ask('personality', null, () => ({ person: one.value })), one],
    people.length > 1 && ['Two people', 'How they get along', ask('friendship', () => ({ person_a: a.value, person_b: b.value })), [a, b]],
  ].filter(Boolean); // prettier-ignore
  const out = h('div', { class: 'r-papers', 'aria-live': 'polite' });
  const draw = () => out.replaceChildren(...papers.map((p) => h('article', {}, h('h2', {}, p.title), written(p.text))));
  const run = async (button, title, job) => {
    button.disabled = true;
    const wait = h('article', {}, h('h2', {}, title), h('p', { class: 'r-think', role: 'status' }, 'Writing the report')); // prettier-ignore
    out.prepend(wait);
    try {
      const text = await job();
      papers.unshift({ title, text });
      draw();
    } catch (error) {
      wait.lastChild.replaceWith(ctx.failed(error, () => (wait.remove(), run(button, title, job))));
    }
    button.disabled = false;
  };
  draw();
  return h(
    'div',
    { class: 'r-write-ups' },
    h('ul', { class: 'r-jobs' }, JOBS.map(([title, why, job, picks]) => {
      const button = h('button', { onclick: () => {
        const names = [picks ?? []].flat().map((x) => x.value).join(' and ');
        run(button, names ? `${title}: ${names}` : title + who, job);
      } }, h('b', {}, title), h('span', {}, why));
      return h('li', {}, button, picks ? h('div', { class: 'r-picks' }, picks) : '');
    })),
    papers.length ? out : (out.append(h('p', { class: 'r-none' }, 'Choose a report and it appears here.')), out),
  ); // prettier-ignore
}

function finder(ctx) {
  let q = '';
  let many = 8;
  const box = h('input', { type: 'search', maxlength: '500', placeholder: 'Someone is upset about being late' });
  box.ariaLabel = 'What to look for';
  const out = h('div', { 'aria-live': 'polite' });
  const run = () => {
    q = box.value.trim();
    if (!q) return;
    const [found] = live(ctx, async () => {
      const hits = await ctx.post('ai/search', { query: q, limit: many });
      return hits.length ? h('ul', { class: 'r-hits' }, hits.map(hit)) : h('p', { class: 'r-none' }, 'Nothing close to that. Try other words.'); // prettier-ignore
    });
    out.replaceChildren(found);
  };
  return panel(
    { title: 'Find a moment by what it meant', note: 'The exact words don’t have to match', size: 'full', controls: choice('Results', [[5, '5'], [8, '8'], [20, '20']], many, (v) => ((many = v), run())) }, // prettier-ignore
    h('form', { class: 'r-ask', onsubmit: (e) => (e.preventDefault(), run()) }, box, h('button', { class: 'btn main compact' }, 'Find')), // prettier-ignore
    out,
  );
}
