// The upload window: sends the chat to the backend and shows the first findings.
const API = import.meta.env.VITE_API_URL ?? '';
const number = new Intl.NumberFormat('en');
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

async function call(path, { token, ...options } = {}) {
  let res;
  try {
    res = await fetch(API + path, { ...options, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('ShadowTrace can’t be reached. Check your connection and try again.');
  }
  if (res.status === 204) return null;
  const body = await res.json().catch(() => null);
  if (res.ok && body) return body;
  if (typeof body?.detail === 'string') throw new Error(body.detail);
  throw new Error('ShadowTrace isn’t answering right now. Please try again in a few minutes.');
}

const hourName = (h) => (h % 24 === 0 ? 'midnight' : h === 12 ? 'noon' : `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`);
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
  let job = null;

  const show = (step) => {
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
  };

  async function investigate(file, order = 'auto', conversation) {
    job?.abort();
    const mine = (job = new AbortController());
    clearErrors();
    show('reading');
    try {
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
            button.append(make('b', o.name), make('span', `${number.format(o.messages)} ${o.messages === 1 ? 'message' : 'messages'}`)); // prettier-ignore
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
    $('.summary').textContent =
      `${number.format(info.message_count)} messages from ${number.format(n)} ${n === 1 ? 'person' : 'people'}, ` +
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
    const three = hours.map((v, i) => v + hours[(i + 1) % 24] + hours[(i + 2) % 24]);
    const start = three.indexOf(Math.max(...three));
    const hot = [start, (start + 1) % 24, (start + 2) % 24];
    const peak = `Busiest from ${hourName(start)} to ${hourName((start + 3) % 24)}`;
    $('.peak').textContent = peak;
    const high = Math.max(...hours, 1);
    $('.hours').setAttribute('aria-label', `Messages by hour of the day. ${peak}.`);
    $('.hours').replaceChildren(
      ...hours.map((v, i) => {
        const bar = make('i', null, hot.includes(i) ? 'hot' : '');
        bar.style.setProperty('--h', v / high);
        bar.title = `${hourName(i)}: ${number.format(v)} messages`;
        return bar;
      }),
    );

    const facts = [];
    const starter = [...people.conversation_starters].sort((a, b) => b.conversations - a.conversations)[0];
    if (starter) facts.push(['Starts most conversations', starter.user]);
    const quick = [...people.average_reply_minutes].filter((r) => r.minutes != null).sort((a, b) => a.minutes - b.minutes)[0]; // prettier-ignore
    if (quick) facts.push(['Replies fastest', `${quick.user}, ${quick.minutes < 1 ? 'under a minute' : `about ${Math.round(quick.minutes)} min`}`]); // prettier-ignore
    $('.facts').replaceChildren(
      ...facts.map(([k, v]) => {
        const row = make('div');
        row.append(make('dt', k), make('dd', v));
        return row;
      }),
    );
  }

  async function sample() {
    open();
    show('reading');
    try {
      const res = await fetch('/sample-chat.txt');
      if (!res.ok) throw new Error('The sample chat could not be loaded.');
      await investigate(new File([await res.blob()], 'sample-chat.txt', { type: 'text/plain' }));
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
  $('[data-guide]').addEventListener('click', () => box.close());
  $('.close').addEventListener('click', () => box.close());
  box.addEventListener('click', (e) => e.target === box && box.close());
  box.addEventListener('close', () => {
    if (!$('[data-step=reading]').hidden) job?.abort();
    onClose();
  });
  return open;
}
