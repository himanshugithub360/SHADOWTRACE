// The sections that explain why somebody needs this: the reread, the questions, the prices, and the button on phones.
import { make } from './phone.js';
import { PLANS } from './plans.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function setUpSell({ lenis, openTell, openUpload }) {
  // ---- the same messages three times: as you read them, what is missing, what the pattern says
  const reread = document.querySelector('.reread');
  const parts = [...reread.querySelectorAll('.rr-words > div')];
  const step = (n) => {
    if (reread.dataset.step === String(n)) return;
    reread.dataset.step = n;
    parts.forEach((el, i) => (el.inert = !calm.matches && i !== n));
  };
  const follow = () => {
    const box = reread.getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight) return;
    const p = -box.top / Math.max(box.height - innerHeight, 1);
    step(calm.matches || p > 0.6 ? 2 : p > 0.26 ? 1 : 0);
  };
  step(calm.matches ? 2 : 0);
  addEventListener('scroll', follow, { passive: true });
  follow();

  // ---- a question leads to the finding that answers it
  for (const b of document.querySelectorAll('[data-tell]')) b.addEventListener('click', () => openTell(b.dataset.tell));

  // ---- prices
  const pay = document.querySelector('.pay');
  const choose = (plan) => {
    if (!('pay' in plan)) return openUpload();
    if (plan.pay) return location.assign(plan.pay);
    pay.querySelector('h2').textContent = `${plan.name} opens soon`;
    pay.showModal();
    lenis.stop();
  };
  pay.addEventListener('close', () => lenis.start());
  pay.addEventListener('click', (e) => {
    if (e.target !== pay && !e.target.closest('button')) return;
    pay.close();
    if (e.target.closest('[data-free]')) openUpload();
  });
  document.querySelector('.plans').append(
    ...PLANS.map((plan) => {
      const button = make('button', plan.best ? 'btn main' : 'btn dark', plan.button);
      button.addEventListener('click', () => choose(plan));
      const price = make('p', 'price', make('b', '', plan.price), make('span', '', plan.per));
      const card = make('li', plan.best ? 'best' : '', make('h3', '', plan.name), make('p', 'line', plan.line), price, button, make('ul', '', ...plan.gets.map((t) => make('li', '', t)))); // prettier-ignore
      if (plan.best) card.prepend(make('em', '', plan.best));
      return card;
    }),
  );

  // ---- phones: the upload button stays at hand between the story and the last picture
  const quick = document.querySelector('.quick');
  const from = document.querySelector('.doubts');
  const until = document.querySelector('.pricing');
  const near = () => {
    const on = from.getBoundingClientRect().top < innerHeight * 0.5 && until.getBoundingClientRect().top > innerHeight * 0.7;
    quick.classList.toggle('on', on);
    quick.inert = !on;
  }; // prettier-ignore
  addEventListener('scroll', near, { passive: true });
  near();
}
