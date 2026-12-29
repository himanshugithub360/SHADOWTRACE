// "What your conversations are telling you": two lists of findings around a card that shows the chosen one.
// Every result is the backend's own reading of public/sample-chat.txt. The AI answer is a real one from the same chat.
const HOURS = [24, 38, 14, 8, 4, 10, 20, 34, 33, 15, 30, 17, 50, 44, 52, 23, 23, 43, 45, 81, 104, 85, 53, 25];
const MOOD = [30, 16, 12, 14, 15, 16, 14, 16, 7, 12, 16, 18, 18, 16];

// ---- small pictures for the card
const big = (value, unit) => `<p class="t-big"><b>${value}</b> ${unit}</p>`;
const bars = (rows, unit = '') => {
  const most = Math.max(...rows.map((r) => r[1]));
  return `<ul class="t-bars">${rows.map(([name, n], i) => `<li style="--w:${n / most};--i:${i}"><span>${name}</span><i></i><b>${n}${unit}</b></li>`).join('')}</ul>`; // prettier-ignore
};
const talk = (rows) => `<ul class="t-talk">${rows.map(([who, text], i) => `<li style="--i:${i}"><b>${who}</b>${text}</li>`).join('')}</ul>`; // prettier-ignore
const hours = () => `<div class="t-hours">${HOURS.map((n, i) => `<i class="${i >= 19 && i < 22 ? 'top' : ''}" style="--h:${n / 104};--i:${i}"></i>`).join('')}</div><p class="t-ends"><span>Midnight</span><span>Noon</span><span>11 pm</span></p>`; // prettier-ignore
const mood = () => {
  const at = MOOD.map((v, i) => [(i / 13) * 300, 130 - v * 4]);
  const [x, y] = at[8];
  return `<svg class="t-line" viewBox="-8 0 316 140" aria-hidden="true"><path class="base" d="M0 130H300"/><path pathLength="1" class="run" d="M${at.map((p) => p.join(' ')).join('L')}"/><circle cx="${x}" cy="${y}" r="7"/></svg><p class="t-ends"><span>February</span><span>April</span></p>`; // prettier-ignore
};

// [name, icon, title, sentence, picture]
const TELLS = [
  ['Reply times', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.3l2.8 1.7', 'Ayush answers first.', 'Vasu takes more than twice as long.', () => bars([['Ayush', 4.7], ['HR', 7], ['Vasu', 11.1]], ' min')],
  ['Active hours', 'M5 20v-6M9.7 20V9M14.3 20V4M19 20v-8', '8 pm is when it happens.', '31% of all messages arrive between 7 and 10 pm.', hours],
  ['Conversation score', 'M4 17a8 8 0 1 1 16 0M12 17l3.5-5', 'A healthy chat.', 'Warmth, quick replies, kind words, steady contact and shared talking.', () => big(75, 'out of 100') + bars([['Warm messages', 30], ['Quick replies', 87], ['Kind words', 100], ['Steady contact', 100], ['Shared talking', 96]])],
  ['Who starts', 'M5 21V4M5 5h12l-2.5 4L17 13H5', 'Vasu gets it going.', 'Counted each time someone writes after a long silence.', () => bars([['Vasu', 95], ['HR', 60], ['Ayush', 54]])],
  ['Mood over time', 'M3 13h4l3-7 4 12 3-5h4', 'One week stands out.', 'The mood dips at the end of March, then climbs back.', mood],
  ['Feelings', 'M12 20S4 15.3 4 9.7A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 8 2.1C20 15.3 12 20 12 20z', 'Mostly excited.', 'The strongest feeling in each message, as a computer reads it.', () => bars([['Excited', 49], ['Happy', 25], ['Neutral', 23], ['Sad', 3]], '%')],
  ['Ask the detective', 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.3 15.3L20.5 20.5', '“Where do they want to travel?”', 'A real AI answer. Nothing is sent to the AI until you agree.', () => '<blockquote>HR initially voted for Goa, but Ayush pushed back, calling it “too crowded” and proposing Manali instead.</blockquote>'],
  ['Share of the talking', 'M12 4a8 8 0 1 0 8 8h-8zM15 3.6A8 8 0 0 1 20.4 9H15z', 'Nobody is left out.', 'Vasu writes a little more, but all three take part.', () => bars([['Vasu', 37], ['HR', 33], ['Ayush', 30]], '%')],
  ['Favourite words', 'M5 7V5h14v2M12 5v14M9 19h6', '“Leave” comes up 61 times.', 'The bigger the word, the more often it is said.', () => `<p class="t-words">${[['leave', 61], ['time', 32], ['found', 54], ['bus', 34], ['hotel', 49], ['cafe', 31], ['trip', 37], ['drive', 32], ['tomorrow', 31]].map(([w, n], i) => `<span style="--s:${(n - 31) / 30};--i:${i}">${w}</span>`).join(' ')}</p>`],
  ['Emoji', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9 10v.01M15 10v.01M8.5 14a4.2 4.2 0 0 0 7 0', 'One emoji says it all.', 'Only three different ones are used in the whole chat.', () => '<ul class="t-emoji"><li>😂<b>51</b></li><li>😊<b>25</b></li><li>👍<b>22</b></li></ul>'],
  ['Topics', 'M4 6h16M4 12h10M4 18h13', 'It keeps coming back to the trip.', 'Messages about the same thing are grouped by a computer.', () => bars([['Trip, crowded, leave', 249], ['Bus, tomorrow, late', 166], ['Place, weekend, hotel', 137], ['Cafe, meet, plan', 134], ['Time, change, dinner', 131]])],
  ['Unkind words', 'M12 3.5l7 2.8v5c0 4.4-3 7.4-7 9.2-4-1.8-7-4.8-7-9.2v-5zM9 12l2.2 2.2L15.2 10', 'Nobody is being unkind.', 'Checked for insults and threats. A word list does this, so it can miss sarcasm.', () => big(0, 'of 875 messages')],
  ['The biggest day', 'M5 6h14v14H5zM5 10.5h14M9 3.5V7M15 3.5V7', '14 February, 21 messages.', 'More than on any other day. It began like this.', () => talk([['Ayush', 'Actually, what about Sunday instead?'], ['HR', 'Leave it with me'], ['Vasu', 'Who is free tonight?']])],
  ['Find any message', 'M4 5h16v11H10l-4 3.5V16H4zM8 9h8M8 12h5', 'Two messages say “Goa”.', 'Search by word, by person, by date or by meaning.', () => talk([['HR', 'Yes! I vote <mark>Goa</mark>'], ['Ayush', '<mark>Goa</mark> is too crowded, what about Manali?']])],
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
  buttons.forEach((b, i) => {
    b.addEventListener('click', () => (clearTimeout(wait), choose(i)));
    // pointing is enough with a mouse, but not when it only passes by
    b.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && !narrow.matches) wait = setTimeout(() => choose(i), 90);
    });
    b.addEventListener('pointerleave', () => clearTimeout(wait));
  });
  narrow.addEventListener('change', place);
  choose(0);
  // the first picture draws itself when it comes into view
  board.classList.add('later');
  new IntersectionObserver(([e], me) => e.isIntersecting && (board.classList.remove('later'), me.disconnect()), {
    threshold: 0.25,
  }).observe(card);
}
