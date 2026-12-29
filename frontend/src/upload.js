// The upload window: sends the chat to the backend and shows the first findings.
import { busiest, call, count, hourName, minutes, saved } from './api.js';
import { logo } from './logos.js';
import { route } from './phone.js';

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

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
  let chat = null; // { id, token, file, order }
  const old = saved.get(); // opened in this tab before a reload: a new upload replaces it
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
    show(chat ? 'found' : 'choose');
    if (!box.open) {
      box.showModal();
      onOpen();
    }
  };

  const remove = async () => {
    if (!chat) return;
    const { id, token } = chat;
    await call(`/api/chats/${id}`, { method: 'DELETE', token });
    chat = null;
    saved.clear();
  };

  async function investigate(file, order = 'auto', conversation) {
    job?.abort();
    const mine = (job = new AbortController());
    clearErrors();
    show('reading');
    try {
      chat ??= old && { ...old, file: null };
      await remove().catch(() => (chat = null)); // the old chat may have expired already
      const form = new FormData();
      form.append('file', file);
      form.append('date_order', order);
      // most apps write times in UTC: the hours should be the visitor's own
      form.append('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC');
      if (conversation) form.append('conversation', conversation);
      const info = await call('/api/chats', { method: 'POST', body: form, signal: mine.signal });
      if (info.choose) return choose(file, info.choose);
      chat = { id: info.chat_id, token: info.token, file, order: info.date_order };
      saved.set({ id: chat.id, token: chat.token });
      const get = (part) => call(`/api/chats/${chat.id}/${part}`, { token: chat.token, signal: mine.signal });
      const [people, activity] = await Promise.all([get('people'), get('activity')]);
      render(info, people, activity);
      show('found');
      $('[data-step=found] h2').focus();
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
            button.addEventListener('click', () => investigate(file, 'auto', o.key));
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

  function render(info, people, activity) {
    const date = (d) => day.format(new Date(`${String(d).slice(0, 10)}T00:00:00Z`));
    const n = info.participants.length;
    $('[data-step=found] .summary').textContent =
      `${count(info.message_count, 'message')} from ${count(n, 'person', 'people')}, ` +
      `${date(info.first_date)} to ${date(info.last_date)}.`;
    $('.dates').hidden = info.date_order_certain;

    const top = people.participants.slice(0, 5);
    const most = Math.max(...top.map((p) => p.percent), 1);
    $('.share').replaceChildren(
      ...top.map((p, i) => {
        const li = make('li', null, i ? '' : 'top');
        const bar = make('i');
        bar.style.setProperty('--w', p.percent / most);
        li.append(make('span', p.name), bar, make('b', `${Math.round(p.percent)}%`));
        return li;
      }),
    );

    const hours = Array(24).fill(0);
    for (const h of activity.by_hour) hours[h.hour] = h.messages;
    const [start] = busiest(hours);
    const hot = [start, (start + 1) % 24, (start + 2) % 24];
    const peak = `Busiest from ${hourName(start)} to ${hourName((start + 3) % 24)}`;
    $('.peak').textContent = peak;
    const high = Math.max(...hours, 1);
    $('.hours').setAttribute('aria-label', `Messages by hour of the day. ${peak}.`);
    $('.hours').replaceChildren(
      ...hours.map((v, i) => {
        const bar = make('i', null, hot.includes(i) ? 'hot' : '');
        bar.style.setProperty('--h', v / high);
        bar.title = `${hourName(i)}: ${count(v, 'message')}`;
        return bar;
      }),
    );

    const facts = [];
    const starter = [...people.conversation_starters].sort((a, b) => b.conversations - a.conversations)[0];
    if (starter) facts.push(['Starts most conversations', starter.user]);
    const quick = [...people.average_reply_minutes].filter((r) => r.minutes != null).sort((a, b) => a.minutes - b.minutes)[0]; // prettier-ignore
    if (quick) facts.push(['Replies fastest', `${quick.user}, ${minutes(quick.minutes)}`]); // prettier-ignore
    $('.facts').replaceChildren(
      ...facts.map(([k, v]) => {
        const row = make('div');
        row.append(make('dt', k), make('dd', v));
        return row;
      }),
    );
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
  $('[data-order]').addEventListener(
    'click',
    () => chat && investigate(chat.file, chat.order === 'mdy' ? 'dmy' : 'mdy'),
  );
  $('[data-again]').addEventListener('click', () => (clearErrors(), show('choose')));
  $('[data-delete]').addEventListener('click', async () => {
    try {
      await remove();
      box.close();
    } catch (error) {
      fail('found', error.message);
    }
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
  return open;
}
