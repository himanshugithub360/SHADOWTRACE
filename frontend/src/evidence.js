// The sections after the story: a guessing game on the sample chat and the wall of all its messages.
// Every number comes from public/sample-chat.txt; the reply times and conversation counts from the backend's reading of it.
import { make, setUpPhone } from './phone.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const PEOPLE = { 'Person A': '#cfc3a7', 'Person B': '#7f9cc6', 'Person C': '#9db0a2' };
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

export async function setUpEvidence() {
  setUpPhone();
  const text = await (await fetch('/sample-chat.txt')).text();
  const chat = text.split('\n').flatMap((line) => {
    const m = line.match(/^(\d\d)\/(\d\d)\/(\d{4}), (\d\d):(\d\d) - ([^:]+): (.*)$/);
    return m ? [{ date: Date.UTC(m[3], m[2] - 1, m[1]), hour: +m[4] + m[5] / 60, at: `${m[4]}:${m[5]}`, who: m[6], text: m[7] }] : []; // prettier-ignore
  });
  setUpQuestions(chat);
  setUpWall(chat);
}

// ---- ask the chat
function setUpQuestions(chat) {
  const section = document.querySelector('.ask');
  const sheet = section.querySelector('.sheet');
  const buttons = [...section.querySelectorAll('[data-ask]')];
  const quote = (part) => {
    const m = chat.find((x) => x.text.includes(part));
    const said = make('blockquote', '', make('b', '', m.who), m.text);
    return make('figure', '', said, make('figcaption', '', `${day.format(m.date)}, ${m.at}`));
  };
  const bars = (rows, unit) => {
    const most = Math.max(...rows.map((r) => r[1]));
    return make(
      'ul',
      'bars',
      ...rows.map(([name, n], i) => {
        const bar = make('i');
        bar.style.width = `${(n / most) * 100}%`;
        return make('li', i ? '' : 'top', make('span', '', name), make('div', '', bar), make('b', '', unit(n)));
      }),
    );
  };
  const hours = () => {
    const count = Array(24).fill(0);
    for (const m of chat) count[Math.floor(m.hour)]++;
    const most = Math.max(...count);
    const row = make('div', 'day', ...count.map((n, h) => {
      const bar = make('i', h >= 19 && h < 22 ? 'top' : '');
      bar.style.height = `${(n / most) * 100}%`;
      return bar;
    })); // prettier-ignore
    const ends = ['Midnight', '6 am', 'Noon', '6 pm', '11 pm'].map((t) => make('span', '', t));
    return make('div', '', row, make('div', 'axis', ...ends));
  };
  const late = chat.filter((m) => m.text.includes('running late'));
  const evening = chat.filter((m) => m.hour >= 19 && m.hour < 22).length;
  const all = ['Person A', 'Person B', 'Person C'];
  // options, the right one, then the answer
  const ANSWERS = {
    starts: [all, 'Person A', 'Person A does.', 'Person A opened 95 of the 209 conversations.', () => [
      bars([['Person A', 95], ['Person B', 60], ['Person C', 54]], (n) => n),
      quote('Shall we plan a trip'),
    ]],
    replies: [all, 'Person C', 'Person C, in about 5 minutes.', 'Person A starts the most, and takes the longest to answer.', () => [
      bars([['Person C', 4.7], ['Person B', 7], ['Person A', 11.1]], (n) => `${Math.round(n)} min`),
      quote('Goa is too crowded'),
    ]],
    awake: [['Morning', 'Afternoon', 'Evening'], 'Evening', 'Between 7 and 10 pm.', `${evening} of the ${chat.length} messages were sent in those three hours.`, () => [hours()]],
    late: [all, 'Person C', 'Person C. Every time.', `Person C wrote “I’m running late, sorry” ${late.length} times. Nobody else did.`, () => [
      bars([['Person C', late.length], ['Person B', 0], ['Person A', 0]], (n) => n),
    ]],
    said: [all, 'Person C', 'Person C, on 21 March.', 'And this is how the others answered.', () => [
      quote('failed my driving test'), quote('Oh no! You’ll pass'), quote('Third time lucky'),
    ]],
  }; // prettier-ignore
  const guesses = {};
  const next = sheet.querySelector('[data-next]');
  const own = sheet.querySelector('[data-own]');
  const narrow = matchMedia('(max-width: 900px)');
  let now = buttons[0];
  const place = () => (narrow.matches ? now.after(sheet) : section.append(sheet));
  const show = (button, focus) => {
    now = button;
    for (const b of buttons) b.setAttribute('aria-pressed', b === button);
    const key = button.dataset.ask;
    const [options, right, title, line, proof] = ANSWERS[key];
    const guess = guesses[key];
    const open = buttons.filter((b) => !guesses[b.dataset.ask]);
    const inside = make('div', 'answer');
    if (guess) {
      const hit = guess === right;
      const points = buttons.filter((b) => guesses[b.dataset.ask] === ANSWERS[b.dataset.ask][1]).length;
      const verdict = make('p', hit ? 'verdict' : 'verdict miss', hit ? 'You got it' : `Not ${guess}`);
      if (!open.length) verdict.append(`. ${points} of ${buttons.length} right`);
      inside.append(verdict, make('h3', '', title), make('p', '', line), ...proof());
    } else {
      const choices = options.map((o) => {
        const b = make('button', '', o);
        b.addEventListener('click', () => {
          guesses[key] = o;
          button.querySelector('small').textContent = right;
          show(button, true);
        });
        return b;
      });
      inside.append(
        make('h3', '', button.firstChild.data),
        make('p', '', 'What do you think?'),
        make('div', 'guess', ...choices),
      );
    }
    next.hidden = !guess || !open.length;
    own.hidden = !guess || !!open.length;
    next.onclick = () => show(open[0], true);
    sheet.querySelector('.answer').replaceWith(inside);
    // the answer moves under the question on phones: keep the question where the finger is
    const top = button.getBoundingClientRect().top;
    place();
    const moved = button.getBoundingClientRect().top - top;
    if (moved) window.scrollBy({ top: moved, behavior: 'instant' });
    if (focus) {
      const title = inside.querySelector('h3');
      title.tabIndex = -1;
      title.focus({ preventScroll: !narrow.matches });
    }
  };
  for (const b of buttons) b.addEventListener('click', () => show(b));
  narrow.addEventListener('change', place);
  show(now);
}

// ---- the wall: one dot for every message, across the days and down the hours
function setUpWall(chat) {
  const wall = document.querySelector('.wall');
  const plot = wall.querySelector('.plot');
  const canvas = plot.querySelector('canvas');
  const note = plot.querySelector('.found');
  const pen = canvas.getContext('2d');
  const first = chat[0].date;
  const days = (chat.at(-1).date - first) / 864e5 + 1;
  // the day starts at 5 in the morning, so a late evening stays in one piece
  const spots = chat.map((m, i) => ({
    ...m,
    i,
    x: ((m.date - first) / 864e5 + 0.5) / days,
    y: ((m.hour + 19) % 24) / 24,
  }));
  let w = 0;
  let h = 0;
  let person = '';
  let picked = null;
  let shown = calm.matches ? 1 : 0;

  const draw = () => {
    const scale = Math.min(devicePixelRatio, 2);
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, w, h);
    if (picked) {
      const reach = Math.min(w * 0.2, 170);
      const glow = pen.createRadialGradient(picked.x * w, picked.y * h, 0, picked.x * w, picked.y * h, reach);
      glow.addColorStop(0, '#f3ecdc4d');
      glow.addColorStop(1, '#a3b0c200');
      pen.fillStyle = glow;
      pen.fillRect(0, 0, w, h);
    }
    const r = Math.max(Math.min(w / days / 2.6, 5), 2.1);
    for (const m of spots) {
      if (m.x > shown) continue;
      const on = !person || m.who === person;
      pen.globalAlpha = on ? 0.88 : 0.1;
      pen.fillStyle = PEOPLE[m.who];
      pen.beginPath();
      pen.arc(m.x * w, m.y * h, m === picked ? r * 2.2 : r, 0, 7);
      pen.fill();
    }
    pen.globalAlpha = 1;
    if (picked) {
      pen.strokeStyle = '#fff';
      pen.lineWidth = 2;
      pen.stroke(new Path2D(`M${picked.x * w - r * 3.4} ${picked.y * h}a${r * 3.4} ${r * 3.4} 0 1 0 ${r * 6.8} 0a${r * 3.4} ${r * 3.4} 0 1 0 ${-r * 6.8} 0`)); // prettier-ignore
    }
  };
  const pick = (m) => {
    if (!m || m === picked) return;
    picked = m;
    const who = make('b', '', m.who);
    who.style.color = PEOPLE[m.who];
    note.replaceChildren(who, make('span', '', m.text), make('small', '', `${day.format(m.date)}, ${m.at}`));
    const wide = note.offsetWidth;
    const x = Math.min(Math.max(m.x * w - wide / 2, 0), w - wide);
    const above = m.y * h > note.offsetHeight + 34;
    note.style.transform = `translate(${x}px, ${m.y * h + (above ? -note.offsetHeight - 24 : 24)}px)`;
    draw();
  };
  const open = () => spots.filter((m) => !person || m.who === person);
  const point = (e) => {
    const box = canvas.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    let best;
    let far = Infinity;
    for (const m of open()) {
      const d = (m.x * w - x) ** 2 + (m.y * h - y) ** 2;
      if (d < far) [best, far] = [m, d];
    }
    pick(best);
  };
  canvas.addEventListener('pointermove', point);
  canvas.addEventListener('pointerdown', point);
  canvas.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const list = open();
    pick(list[Math.min(Math.max(list.indexOf(picked) + step, 0), list.length - 1)]);
  });
  const filters = [...wall.querySelectorAll('[data-person]')];
  for (const b of filters)
    b.addEventListener('click', () => {
      person = b.dataset.person;
      for (const f of filters) f.setAttribute('aria-pressed', f === b);
      if (person && picked?.who !== person) pick(open().find((m) => m.text.length > 24));
      draw();
    });

  const special = spots.find((m) => m.text.includes('failed my driving test'));
  new ResizeObserver(() => {
    const scale = Math.min(devicePixelRatio, 2);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const again = picked;
    picked = null;
    if (again) pick(again);
    else draw();
  }).observe(canvas);
  // the messages arrive day by day the first time the wall is seen
  const seen = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      const start = performance.now();
      const grow = (now) => {
        shown = calm.matches ? 1 : Math.min((now - start) / 2200, 1);
        draw();
        if (shown < 1) requestAnimationFrame(grow);
        else if (!picked) pick(special);
      };
      requestAnimationFrame(grow);
    },
    { threshold: 0.3 },
  );
  seen.observe(canvas);
}
