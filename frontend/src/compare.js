// "Why ask ShadowTrace?": one card, other chat analysers on the left and ShadowTrace on the right.
// Only points where ShadowTrace is better, and no other names. What is said about others was true of similar websites
// when their price and privacy pages were read on CHECKED: read such pages again before changing it,
// and keep words like "often" where not every website does it.
import { make } from './phone.js';
import { PLANS } from './plans.js';

const CHECKED = '29 December 2026';
const selling = PLANS.some((p) => p.pay); // paid plans are open
const once = PLANS.find((p) => p.name === 'One case').price;

// [others, ShadowTrace]. A line with nothing about others says what ShadowTrace gives, not that others don't have it.
const POINTS = [
  ['A subscription, even for one answer', `One answer for ${once}, paid once`],
  !selling && ['Only a part of the report is free', 'The full report is free for now'],
  ['Chats are often kept for months', 'Your chat is gone after an hour without use'],
  ['An outside AI often writes the report', 'No outside AI unless you say yes'],
  ['LinkedIn and Google Chat rarely work', 'LinkedIn and Google Chat work too'],
  ['Often built for two people, not groups', 'Groups too: compare any two people'],
  ['', 'Red and green flags, with the messages'],
  ['', 'Interest level for each of you'],
  ['', 'Help with what to reply'],
].filter(Boolean);
const MARKS = ['M6 6l12 12M18 6L6 18', 'M4.5 12.5l5 5L19.5 7'];

export function setUpCompare() {
  const section = document.querySelector('.compare');
  section.querySelectorAll('ul').forEach((list, side) => {
    POINTS.forEach((point, n) => {
      if (!point[side]) return;
      const row = make('li', '');
      row.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="${MARKS[side]}"/></svg>`;
      row.append(make('span', '', point[side]));
      row.style.setProperty('--n', n);
      list.append(row);
    });
  });
  section.querySelector('small').textContent = `Compared with similar chat analysers on ${CHECKED}. Not all of them are the same.`; // prettier-ignore

  // the light runs round the card only while it is on the screen
  new IntersectionObserver(([e]) => section.classList.toggle('lit', e.isIntersecting)).observe(section.querySelector('.versus')); // prettier-ignore
  // the ticks are drawn once, when a reader gets to them
  new IntersectionObserver(([e], me) => e.isIntersecting && (section.classList.add('marked'), me.disconnect()), {
    threshold: 0.3,
  }).observe(section.querySelector('.ours'));
}
