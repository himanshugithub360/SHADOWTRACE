// The upload window: sends the chat to the backend, then opens its story.
import { call, count, saved } from './api.js';
import { logo } from './logos.js';
import { route } from './phone.js';

const make = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text; // names come from the file: never as HTML
  if (className) el.className = className;
  return el;
};

export function setUpUpload({ onOpen, onClose }) {
  const box = document.querySelector('dialog.case');
  const $ = (q) => box.querySelector(q);
  const input = $('input[type=file]');
  const drop = $('.drop');
  let job = null;

  // what is being worked out while the visitor waits
  const doing = $('.doing');
  const WORK = ['Who is in this chat', 'Who writes first', 'Who lets it wait', 'Which hours you share'];
  let turn = 0;
  const work = (on) => {
    clearInterval(turn);
    if (!on) return;
    let i = 0;
    doing.textContent = WORK[0];
    turn = setInterval(() => (doing.textContent = WORK[++i % WORK.length]), 1600);
  };

  const show = (step) => {
    work(step === 'reading');
    box.dataset.at = step;
    for (const el of box.querySelectorAll('[data-step]')) el.hidden = el.dataset.step !== step;
    box.scrollTop = 0;
  };
  const fail = (step, message) => {
    show(step);
    const p = $(`[data-step=${step}] .error`);
    p.textContent = message;
    p.hidden = false;
  };
  const clearErrors = () => box.querySelectorAll('.error').forEach((p) => (p.hidden = true));

  const open = () => {
    clearErrors();
    $('[data-back]').hidden = !saved.get();
    show('choose');
    if (!box.open) {
      box.showModal();
      onOpen();
    }
  };

  // a new upload replaces the chat that is open in this tab
  const remove = async () => {
    const old = saved.get();
    if (!old) return;
    saved.clear();
    await call(`/api/chats/${old.id}`, { method: 'DELETE', token: old.token }).catch(() => {}); // it may have expired already
  };

  async function investigate(file, conversation) {
    job?.abort();
    const mine = (job = new AbortController());
    clearErrors();
    show('reading');
    try {
      const form = new FormData();
      form.append('file', file);
      // most apps write times in UTC: the hours should be the visitor's own
      form.append('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC');
      if (conversation) form.append('conversation', conversation);
      const info = await call('/api/chats', { method: 'POST', body: form, signal: mine.signal });
      if (info.choose) return choose(file, info.choose);
      await remove();
      saved.set({ id: info.chat_id, token: info.token });
      if (!mine.signal.aborted) location.assign('/report.html'); // starts with the story, then the dashboard
    } catch (error) {
      if (mine.signal.aborted) return;
      fail('choose', error.message);
    }
  }

  // the file holds several conversations: the visitor picks one
  function choose(file, options) {
    const find = $('.find');
    const list = () =>
      $('.chats').replaceChildren(
        ...options
          .filter((o) => o.name.toLowerCase().includes(find.value.trim().toLowerCase()))
          .map((o) => {
            const button = make('button');
            button.append(make('b', o.name), make('span', count(o.messages, 'message'))); // prettier-ignore
            button.addEventListener('click', () => investigate(file, o.key));
            const li = make('li');
            li.append(button);
            return li;
          }),
      );
    find.value = '';
    find.hidden = options.length < 8;
    find.oninput = list;
    list();
    show('pick');
    $('[data-step=pick] h2').focus();
  }

  async function sample(e) {
    const pair = e.currentTarget.dataset.sample === 'pair';
    const [file, name] = pair ? ['sample-pair.txt', 'Sample chat.txt'] : ['sample-chat.txt', 'Sample group chat.txt'];
    open();
    show('reading');
    try {
      const res = await fetch(`/${file}`);
      if (!res.ok) throw new Error('The sample chat could not be loaded.');
      await investigate(new File([await res.blob()], name, { type: 'text/plain' }));
    } catch (error) {
      fail('choose', error.message);
    }
  }

  const pick = (file) => {
    if (!file) return;
    if (!/\.(txt|zip|json|csv)$/i.test(file.name))
      return fail('choose', 'Choose the .txt, .zip, .json or .csv file that your chat app made.');
    investigate(file);
  };

  document.querySelectorAll('[data-upload]').forEach((b) => b.addEventListener('click', open));
  document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', sample));
  // ---- the app the chat is in now: its steps in words
  const from = [...box.querySelectorAll('[data-from]')];
  let app = 'whatsapp';
  const leave = (b) => {
    app = b.dataset.from;
    for (const x of from) x.setAttribute('aria-pressed', x === b);
    const { steps, hint } = route(app);
    $('.route b').textContent = `${b.title}.`;
    $('.route span').textContent = hint;
    $('.route ol').replaceChildren(...steps.map((text) => make('li', text)));
  };
  for (const b of from) {
    b.append(logo(b.dataset.from));
    b.addEventListener('click', () => leave(b));
  }
  leave(from[0]);
  // the torch over the folder follows the mouse
  drop.addEventListener('pointermove', (e) => {
    const area = drop.getBoundingClientRect();
    drop.style.setProperty('--x', `${e.clientX - area.left}px`);
    drop.style.setProperty('--y', `${e.clientY - area.top}px`);
  });
  input.addEventListener('change', () => {
    pick(input.files[0]);
    input.value = '';
  });
  for (const type of ['dragover', 'dragleave', 'drop'])
    box.addEventListener(type, (e) => {
      e.preventDefault(); // a file dropped beside the box must not replace the page
      drop.classList.toggle('over', type === 'dragover');
      if (type === 'drop' && !$('[data-step=choose]').hidden) pick(e.dataTransfer.files[0]);
    });
  $('[data-guide]').addEventListener('click', () => {
    document.querySelector(`.how [data-app="${app}"]`).click();
    box.close();
  });
  $('.close').addEventListener('click', () => box.close());
  box.addEventListener('click', (e) => e.target === box && box.close());
  box.addEventListener('close', () => {
    work(false);
    if (!$('[data-step=reading]').hidden) job?.abort();
    onClose();
  });
  // back from the report: the page may return as it was left, still reading
  addEventListener('pageshow', (e) => e.persisted && box.open && box.close());
  return open;
}
