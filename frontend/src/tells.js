// "What your conversations are telling you": two lists of findings around a card that shows the chosen one.
// Every result is the backend's own reading of public/sample-pair.txt, a made-up chat between two people. The AI answers are real ones about the same chat.
const HOURS = [3, 0, 0, 0, 0, 0, 0, 0, 123, 1, 0, 1, 0, 89, 3, 0, 0, 0, 121, 1, 96, 131, 106, 9];
const MOOD = [34, 29, 30, 31, 35, 30, 14, 6, 8, 24, 29, 30, 30, 31];

// ---- small pictures for the card
const big = (value, unit) => `<p class="t-big"><b>${value}</b> ${unit}</p>`;
const bars = (rows, unit = '', most = Math.max(...rows.map((r) => r[1]))) => {
  return `<ul class="t-bars">${rows.map(([name, n], i) => `<li style="--w:${n / most};--i:${i}"><span>${name}</span><i></i><b>${n}${unit}</b></li>`).join('')}</ul>`; // prettier-ignore
};
const talk = (rows) => `<ul class="t-talk">${rows.map(([who, text], i) => `<li style="--i:${i}"><b>${who}</b>${text}</li>`).join('')}</ul>`; // prettier-ignore
const hours = () => `<div class="t-hours">${HOURS.map((n, i) => `<i class="${i >= 20 && i < 23 ? 'top' : ''}" style="--h:${n / 131};--i:${i}"></i>`).join('')}</div><p class="t-ends"><span>Midnight</span><span>Noon</span><span>11 pm</span></p>`; // prettier-ignore
// a line through every week, with a ring around the one that matters
const curve = (values, ring, scale, from, to) => {
  const at = values.map((v, i) => [(i / (values.length - 1)) * 300, 130 - v * scale]);
  const [x, y] = at[ring];
  return `<svg class="t-line" viewBox="-10 0 320 140" aria-hidden="true"><path class="base" d="M0 130H300"/><path pathLength="1" class="run" d="M${at.map((p) => p.join(' ')).join('L')}"/><circle cx="${x}" cy="${y}" r="7"/></svg><p class="t-ends"><span>${from}</span><span>${to}</span></p>`; // prettier-ignore
};
const pairs = (rows) => `<ul class="t-pairs">${rows.map(([name, x, y]) => `<li><span>${name}</span>${x}<i>to</i><b>${y}</b></li>`).join('')}</ul>`; // prettier-ignore

// [name, icon, title, sentence, picture]
const HEAT = [79, 72, 71, 70, 69, 70, 21, 21, 19, 62, 72, 79, 74, 78];
const TELLS = [
  ['Red flags', 'M5 21V4M5 5h13l-3 4.2L18 13.5H5', '3 things to keep an eye on.', 'Checked for threats, control, guilt, insults and silence. A word list does this, so read before you judge.', () => talk([['Person A brushes feelings aside', 'you’re overreacting'], ['Person B uses guilt', 'If you cared you would just tell me']])],
  ['Interest level', 'M12 20S4 15.3 4 9.7A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 8 2.1C20 15.3 12 20 12 20z', 'They try equally hard.', 'Who writes first, answers, asks and is kind. This is Person B.', () => big(96, 'out of 100') + bars([['Writes first', 100], ['Quick replies', 81], ['Asks questions', 100], ['Warm words', 100]])],
  ['Hot and cold', 'M10 14V5.5a2 2 0 0 1 4 0V14a4 4 0 1 1-4 0zM12 10v7', 'It went cold on 16 March.', 'Three quiet weeks, then a warm return in April.', () => curve(HEAT, 8, 1.4, 'February', 'May')],
  ['Direction', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM15.2 8.8l-2 4.4-4.4 2 2-4.4z', 'Growing closer.', 'The last 24 days against everything before.', () => pairs([['Messages a day', '6.2', '9.3'], ['Warm messages', '61%', '64%'], ['Usual reply', '5.5 min', '5 min']])],
  ['Give and take', 'M4 9h13l-3.5-3.5M20 15H7l3.5 3.5', 'Neither carries it alone.', 'Person B’s part of the writing, asking and planning. Half would be even.', () => bars([['Messages', 48], ['Words', 54], ['Writes first', 56], ['Questions', 59], ['Suggests a plan', 69]], '%', 100)],
  ['Compatibility', 'M9 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM15 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z', 'They write alike.', 'Compares when, how fast, how long and how warmly two people write.', () => big(93, 'out of 100') + bars([['Same hours', 97], ['Same length', 77], ['Same warmth', 100], ['Same humour', 93]])],
  ['Crush score', 'M12 3.5l1.8 6.7 6.7 1.8-6.7 1.8L12 20.5l-1.8-6.7L3.5 12l6.7-1.8z', 'Sweet words both ways.', 'Just for fun: friends send hearts too.', () => talk([['Person A, 90 out of 100', 'Because you look beautiful in it'], ['Person B, 90 out of 100', 'You look so cute there 😍']])],
  ['Reply times', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.3l2.8 1.7', 'Person B answers first.', 'The average, without the long silences.', () => bars([['Person B', 6.9], ['Person A', 8.7]], ' min')],
  ['Active hours', 'M5 20v-6M9.7 20V9M14.3 20V4M19 20v-8', '9 pm is when it happens.', 'Almost half of all messages arrive between 8 and 11 pm.', hours],
  ['Tone of voice', 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3', 'Person A sounds playful.', 'Eight tones, from affectionate to distant, and how they change.', () => bars([['Playful', 17.7], ['Affectionate', 13.8], ['Caring', 12.1], ['Thankful', 2.8], ['Dry', 2]], '%')],
  ['Humour and banter', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM8 13a4 4 0 0 0 8 0zM8.5 9.2h1M14.5 9.2h1', 'They are funny together.', 'Who laughs, and who made them laugh.', () => big(95, 'out of 100') + bars([['Person A made Person B laugh', 53], ['Person B made Person A laugh', 63]])],
  ['Emoji', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9 10v.01M15 10v.01M8.5 14a4.2 4.2 0 0 0 7 0', 'Laughter, then hearts.', 'Every emoji is counted, by person and by month.', () => '<ul class="t-emoji"><li>😂<b>54</b></li><li>❤️<b>22</b></li><li>🤣<b>20</b></li></ul>'],
  ['Mood over time', 'M3 13h4l3-7 4 12 3-5h4', 'Late March was hard.', 'The mood of every week, as a computer reads it.', () => curve(MOOD, 7, 3.2, 'February', 'May')],
  ['Conversation score', 'M4 17a8 8 0 1 1 16 0M12 17l3.5-5', 'A healthy chat.', 'Warmth, quick replies, kind words, steady contact and shared talking.', () => big(83, 'out of 100') + bars([['Warm messages', 58], ['Quick replies', 87], ['Kind words', 100], ['Steady contact', 92], ['Shared talking', 98]])],
  ['Find any message', 'M4 5h16v11H10l-4 3.5V16H4zM8 9h8M8 12h5', 'It was the lake cafe.', 'Search by word, by person, by date or by meaning.', () => talk([['Person A', 'That new cafe by the <mark>lake</mark>'], ['Person B', 'Look, the <mark>lake</mark> cafe has a new menu']])],
  ['AI coach', 'M4 6h16v10h-7l-4 3.5V16H4zM12 8.2v3.6M10.2 10h3.6', '“How do I bring it up?”', 'A real AI answer. Nothing is sent to the AI until you agree.', () => '<blockquote>Pick a peaceful moment while things are going well. Focus on the future rather than blaming the past.</blockquote>'],
  ['Help me reply', 'M10 6L4 11.5 10 17M4.5 11.5H14a6 6 0 0 1 6 6', 'Three replies to choose from.', 'Say what you mean, choose a tone, change the words. These are real AI answers.', () => talk([['Person A', 'Are you free on Saturday?'], ['Person B could say', 'I’m away Saturday, how about Sunday?'], ['Or', 'Ah I’m away on Saturday, but Sunday works!']])],
  ['What comes next', 'M4 18l5-6 4 3 7-9M15.5 6H20v4.5', '48 to 89 messages next week.', 'The line of the last weeks, carried on. A guess, not a promise.', () => curve([74, 59, 56, 55, 53, 56, 6, 11, 11, 36, 60, 71, 63, 72], 13, 1.5, 'February', 'May')],
]; // prettier-ignore

export function setUpTells({ lenis }) {
  const section = document.querySelector('.tells');
  const board = section.querySelector('.board');
  const card = section.querySelector('.t-card');
  const lists = [...section.querySelectorAll('.t-list')];
  const narrow = matchMedia('(max-width: 1000px)');
  const buttons = TELLS.map(([name, icon], i) => {
    const row = document.createElement('li');
    row.innerHTML = `<button><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg><span>${name}</span></button>`;
    lists[i < TELLS.length / 2 ? 0 : 1].append(row);
    return row.firstChild;
  });
  let now = -1;

  // beside the lists on a computer, under the chosen name on a phone
  const place = () => {
    if (!narrow.matches) lists[0].after(card);
    else if (now >= 0) buttons[now].after(card);
  };
  const choose = (i) => {
    if (i === now) return;
    now = i;
    const [, , title, text, picture] = TELLS[i];
    buttons.forEach((b, n) => b.setAttribute('aria-pressed', n === i));
    const before = buttons[i].getBoundingClientRect().top;
    card.innerHTML = `<div><h3>${title}</h3><p>${text}</p>${picture()}</div>`;
    place();
    // the card left its old place: keep the name that was tapped under the finger
    const moved = buttons[i].getBoundingClientRect().top - before;
    if (narrow.matches && Math.abs(moved) > 1) lenis.scrollTo(window.scrollY + moved, { immediate: true, force: true });
  };
  let wait = 0;
  let aimed = -1;
  buttons.forEach((b, i) => {
    b.addEventListener('click', () => (clearTimeout(wait), choose(i)));
    // pointing is enough with a mouse, but not when it only passes by, or when the page moves under it
    b.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || narrow.matches || aimed === i || !(e.movementX || e.movementY)) return;
      aimed = i;
      wait = setTimeout(() => choose(i), 90);
    });
    b.addEventListener('pointerleave', () => {
      clearTimeout(wait);
      aimed = -1;
    });
  });
  narrow.addEventListener('change', place);
  choose(0);
  // the first picture draws itself when it comes into view
  board.classList.add('later');
  new IntersectionObserver(([e], me) => e.isIntersecting && (board.classList.remove('later'), me.disconnect()), {
    threshold: 0.25,
  }).observe(card);
  // for the questions further up: open one finding and go there
  return (name) => {
    const i = TELLS.findIndex(([n]) => n === name);
    choose(i);
    lenis.scrollTo(narrow.matches ? buttons[i] : board, { offset: -110, duration: 1.2 });
    buttons[i].focus({ preventScroll: true });
  };
}
