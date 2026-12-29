// The guide "how to get a chat out": a drawn phone (or laptop) that plays every tap, app by app, until the file is in ShadowTrace.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const make = (tag, className, ...inside) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...inside);
  return el;
};

// A step: [what to do, ...frames]. A frame: [kind, title, rows]. The row starting with * is the one to tap;
// "> " marks the chosen format or a ticked box. 'dots' and 'name' are the chat with that part to tap.
const upload = (file) => [
  'Upload the file here',
  ['send', file, ['*Choose the file']],
  ['files', file, ['*' + file]],
  ['read', file],
  ['found'],
];
const meta = (app, last) => [
  [`In ${app}, open Settings, then Accounts Center`, ['list', 'Settings', ['*Accounts Center', 'Notifications', 'Privacy', 'Blocked', 'Help']]],
  [
    'Open Your information and permissions, then ask for a download',
    ['list', 'Accounts Center', ['Personal details', 'Password and security', '*Your information and permissions', 'Ad preferences']],
    ['list', 'Your information', ['*Export your information', 'Search history']],
  ],
  ['Choose only Messages, and JSON as the format', ['list', 'Your download', ['> Messages', 'Date range: all time', '*Format: HTML']], ['sheet', 'Format', ['HTML', '*JSON']]],
  upload(last),
]; // prettier-ignore
const GUIDES = {
  android: [
    ['Open the chat and tap the three dots', ['dots']],
    [
      'Tap More, then Export chat',
      ['options', '', ['View contact', 'Search', 'Mute notifications', '*More']],
      ['options', '', ['Report', 'Clear chat', '*Export chat', 'Add shortcut']],
    ],
    ['Choose Without media', ['sheet', 'Include media?', ['*Without media', 'Include media']]],
    upload('WhatsApp Chat with Group chat.txt'),
  ],
  iphone: [
    ['Open the chat and tap its name', ['name']],
    ['Scroll down and tap Export Chat', ['list', 'Group chat', ['Search', 'Mute', 'Add to Favourites', '*Export Chat', 'Clear Chat']]],
    ['Choose Without Media', ['sheet', 'Export Chat', ['Attach Media', '*Without Media']]],
    upload('WhatsApp Chat - Group chat.zip'),
  ],
  instagram: meta('Instagram', 'instagram-messages.zip'),
  messenger: meta('Messenger', 'facebook-messages.zip'),
  snapchat: [
    ['Open Settings, then My Data', ['list', 'Settings', ['Notifications', 'Password', 'Privacy', '*My Data']]],
    ['Choose your chat history and include JSON files', ['list', 'My Data', ['> Chat history', '*Include JSON files']]],
    ['Send the request and wait for Snapchat’s message', ['list', 'My Data', ['> Chat history', '> Include JSON files', '*Submit']], ['wait', 'My Data', ['Your export is being prepared']]],
    upload('mydata.zip'),
  ],
  linkedin: [
    ['Open Settings, then Data privacy', ['list', 'Settings', ['Account preferences', 'Sign in and security', 'Visibility', '*Data privacy', 'Notifications']]],
    ['Tap Get a copy of your data', ['list', 'Data privacy', ['Manage your data', '*Get a copy of your data', 'Search history']]],
    ['Choose a download that includes messages', ['list', 'Get a copy', ['Connections', '*Messages']], ['list', 'Get a copy', ['Connections', '> Messages', '*Request archive']]],
    upload('messages.csv'),
  ],
  telegram: [
    ['On a computer, open the chat in Telegram Desktop and click the three dots', ['dots']],
    ['Click Export chat history', ['options', '', ['Search', 'Mute notifications', '*Export chat history', 'Clear history']]],
    ['Untick photos and choose JSON as the format', ['sheet', 'Chat export settings', ['Photos: off', 'Format: JSON', '*Export']]],
    upload('result.json'),
  ],
  google: [
    ['Open takeout.google.com', ['list', 'Google Takeout', ['*Select data to include', 'Your exports']]],
    ['Deselect all, then tick only Google Chat', ['list', 'Select data', ['Calendar', 'Drive', '*Google Chat']]],
    ['Create the export and wait for the email', ['list', 'Create a new export', ['> Google Chat', 'Export once', '*Create export']], ['wait', 'Google Takeout', ['Your export is being prepared']]],
    upload('takeout.zip'),
  ],
}; // prettier-ignore
const HINTS = {
  whatsapp: 'Ready in seconds.',
  instagram: 'Instagram prepares the file and tells you when it’s ready. That can take a while.',
  messenger: 'Encrypted chats have their own download: Messenger on a computer, Privacy & safety, End-to-end encrypted chats, Message storage.',
  snapchat: 'The file only holds messages Snapchat still has, mostly the ones you saved.',
  linkedin: 'LinkedIn emails you when the file is ready, usually within a day.',
  telegram: 'Ready as soon as the export finishes. The phone app can’t export.',
  google: 'Google emails you when the file is ready. Work and school chats may not be included.',
}; // prettier-ignore

// ---- drawing one screen
const svg = (path, box = 24) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', `0 0 ${box} ${box}`);
  const p = document.createElementNS(el.namespaceURI, 'path');
  p.setAttribute('d', path);
  el.append(p);
  return el;
};
const ICONS = [
  [/search/i, 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5 20 20'],
  [/notif|mute/i, 'M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10 21h4'],
  [/privacy|password|security|sign in/i, 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3'],
  [/clear|blocked|report/i, 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13'],
  [/export|copy|archive|download|submit|request/i, 'M12 15V4M8 8l4-4 4 4M5 14v6h14v-6'],
  [/chat|messages/i, 'M4 5h16v11H10l-5 4v-4H4z'],
  [/date|calendar|once/i, 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4'],
  [/json|format|file|html|drive|data|information/i, 'M7 3h7l4 4v14H7zM10 12h5M10 16h5'],
  [/account|personal|contact|connections|visib/i, 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 21a7.5 7.5 0 0 1 15 0'],
  [/./, 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 11v5M12 8v.1'],
];
const BACK = 'M15 5l-7 7 7 7';
const FILE = 'M7 3h7l4 4v14H7zM10 12h5M10 16h5';
// messages in each hour of the sample chat
const HOURS = [24, 38, 14, 8, 4, 10, 20, 34, 33, 15, 30, 17, 50, 44, 52, 23, 23, 43, 45, 81, 104, 85, 53, 25];

const row = (text, icon) => {
  const target = text[0] === '*';
  const on = text[0] === '>';
  const label = text.replace(/^(\*|> )/, '');
  const el = make('span', `row${target ? ' hit' : ''}${on ? ' on' : ''}`);
  if (icon) el.append(svg(ICONS.find(([test]) => test.test(label))[1]));
  el.append(make('span', '', label));
  if (icon) el.append(svg(on ? 'M5 12.5l4.5 4.5L19 7.5' : 'M9 5l7 7-7 7'));
  return el;
};
const status = () => {
  const el = make('div', 'status', make('span', '', '9:41'));
  el.append(svg('M3 20v-4M8 20v-8M13 20V8M18 20V4'), svg('M3 10a13 13 0 0 1 18 0M6.5 13.5a8 8 0 0 1 11 0M10 17a3 3 0 0 1 4 0'));
  el.append(make('i', 'battery'));
  return el;
}; // prettier-ignore
const top = (title, hit) => {
  const bar = make('div', 'bar', svg(BACK));
  if (hit !== undefined) {
    const faces = make('em', '', make('i', '', 'A'), make('i', '', 'H'), make('i', '', 'A'));
    bar.append(faces, make('b', hit === 'name' ? 'hit' : '', title, make('small', '', 'Person A, Person B, Person C')));
    bar.append(make('span', `dots${hit === 'dots' ? ' hit' : ''}`, make('i'), make('i'), make('i')));
  } else bar.append(make('b', '', title));
  return bar;
};
const chatScreen = (hit) => {
  const talk = make('div', 'talk', make('small', '', '1 March'));
  const said = [
    ['Person A', 'Shall we plan a trip for the long weekend?', '19:58'],
    ['Person B', 'Yes! I vote Goa', '20:01'],
    ['Person C', 'Goa is too crowded, what about Manali?', '20:03'],
    ['', 'Manali sounds lovely', '20:04'],
    ['Person B', 'Fine. I’ll book the bus', '20:06'],
  ];
  said.forEach(([who, text, at], i) => {
    const p = make('p', who ? who.at(-1).toLowerCase() : 'me');
    if (who) p.append(make('b', '', who));
    p.append(text, make('time', '', at));
    p.style.animationDelay = `${i * 70}ms`;
    talk.append(p);
  });
  return [top('Group chat', hit), talk, make('div', 'write', make('span', '', 'Message'), svg('M4 12l16-8-5 16-3-7z'))];
};
const site = (...inside) => [make('div', 'address', 'ShadowTrace'), make('div', 'site', ...inside)];
const SCREENS = {
  list: (title, rows) => {
    const me = make('div', 'me-card', make('i', '', 'A'), make('b', '', 'Person A', make('small', '', 'Your account')));
    return [top(title), ...(title === 'Settings' ? [me] : []), make('div', 'rows', ...rows.map((r) => row(r, true)))];
  },
  wait: (title, [line]) => [
    top(title),
    make('div', 'waiting', make('i'), make('b', '', line), make('small', '', 'We’ll tell you when it’s ready')),
  ],
  send: (file, [button]) =>
    site(
      make('b', 'big', 'Upload a chat'),
      make('div', 'slot', svg(FILE), make('span', 'hit', button.slice(1))),
      make('small', '', 'Held in memory only. Never saved to disk.'),
    ),
  read: (file) =>
    site(
      make('b', 'big', 'Reading the chat'),
      make('div', 'slot full', svg(FILE), make('span', '', file), make('div', 'load', make('i'))),
      make('small', '', '875 messages, three people'),
    ),
  found: () => {
    const most = Math.max(...HOURS);
    const bars = HOURS.map((n, h) => {
      const bar = make('i', h >= 19 && h < 22 ? 'top' : '');
      bar.style.height = `${(n / most) * 100}%`;
      bar.style.animationDelay = `${h * 25}ms`;
      return bar;
    });
    const fact = (name, value) => make('div', 'fact', make('span', '', name), make('b', '', value));
    return site(
      make('b', 'big', 'First findings'),
      make('small', '', 'Busiest from 7 pm to 10 pm'),
      make('div', 'hours', ...bars),
      fact('Starts the most', 'Person A'),
      fact('Replies fastest', 'Person C'),
    );
  },
};

// the same steps in words, for the upload window
export const isApple = /iPhone|iPad/.test(navigator.userAgent);
export const route = (app) => ({
  steps: GUIDES[app === 'whatsapp' ? (isApple ? 'iphone' : 'android') : app].slice(0, -1).map(([text]) => text),
  hint: HINTS[app],
});

// ---- playing it
export function setUpPhone() {
  const how = document.querySelector('.how');
  const device = how.querySelector('.device');
  const glass = device.querySelector('.glass');
  const finger = make('div', 'finger', svg('M5 3l14 9-6.5 1.3L9.5 19.5z'));
  const steps = [...how.querySelectorAll('.steps button')];
  const apps = [...how.querySelectorAll('[data-app]')];
  const kinds = [...how.querySelectorAll('[data-kind]')];
  const pause = how.querySelector('[data-play]');
  let app = 'whatsapp';
  let kind = isApple ? 'iphone' : 'android';
  let step = 0;
  let frame = 0;
  let playing = !calm.matches; // goes on to the next step by itself
  let seen = false;
  let base = ''; // the full screen now showing
  let timers = [];
  glass.append(finger);

  const guide = () => GUIDES[app === 'whatsapp' ? kind : app];
  const later = (ms, job) => timers.push(setTimeout(job, ms));
  const halt = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const label = () => {
    pause.textContent = playing ? 'Pause' : 'Play';
  };

  // the full screen a frame belongs to: menus and sheets lie on top of the one before them
  const under = (atStep, atFrame) => {
    const frames = guide()[atStep];
    const [picture, title, rows] = frames[atFrame + 1];
    if (['dots', 'name', 'options'].includes(picture)) return ['chat', () => chatScreen(picture)];
    if (picture !== 'sheet' && picture !== 'files')
      return [`${atStep}.${atFrame}`, () => SCREENS[picture](title, rows)];
    return atFrame ? under(atStep, atFrame - 1) : under(atStep - 1, guide()[atStep - 1].length - 2);
  };
  const draw = () => {
    const [picture, title = '', rows = []] = guide()[step][frame + 1];
    const over = ['options', 'sheet', 'files'].includes(picture);
    const [name, content] = under(step, frame);
    const key = `${app} ${kind} ${name}`;
    let screen = glass.querySelector('.screen:not(.old)');
    if (key !== base) {
      const old = screen;
      const theme = app === 'whatsapp' && kind === 'iphone' ? 'whatsapp ios' : app;
      screen = make('div', `screen ${step === 3 ? 'ours' : theme}`, status(), ...content());
      finger.before(screen);
      if (old) {
        old.classList.add('old');
        setTimeout(() => old.remove(), 450);
      }
      base = key;
    }
    screen.querySelector('.over')?.remove();
    for (const x of screen.querySelectorAll('.hit')) {
      if (over) x.classList.remove('hit');
      x.classList.remove('down');
    }
    screen.querySelector('.dots')?.classList.toggle('hit', picture === 'dots');
    if (!over && name === 'chat') screen.querySelector('.bar b').classList.toggle('hit', picture === 'name');
    if (over) {
      const box = make('div', 'box');
      if (title) box.append(make('b', '', picture === 'files' ? 'Recent files' : title));
      box.append(...rows.map((r) => row(r, picture === 'files')));
      screen.append(make('div', `over ${picture}`, box));
    }
  };

  // where the target sits on the glass, measured before the phone is tilted
  const aim = () => {
    let el = glass.querySelector('.screen:not(.old) .hit');
    if (!el) return false;
    let x = el.offsetWidth * (el.offsetWidth > 120 ? 0.62 : 0.5);
    let y = el.offsetHeight / 2;
    for (; el && el !== glass; el = el.offsetParent) {
      x += el.offsetLeft;
      y += el.offsetTop;
    }
    finger.style.transform = `translate(${x}px, ${y}px)`;
    return true;
  };

  const next = (byHand) => {
    const last = frame + 2 >= guide()[step].length;
    if (last && !playing && !byHand) return;
    if (last) step = (step + 1) % steps.length;
    frame = last ? 0 : frame + 1;
    show();
  };
  const press = (byHand) => {
    halt();
    finger.classList.add('press');
    glass.querySelector('.screen:not(.old) .hit')?.classList.add('down');
    later(330, () => next(byHand));
  };
  const show = () => {
    halt();
    const now = guide();
    steps.forEach((b, i) => {
      b.querySelector('span').textContent = now[i][0];
      if (i === step) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    for (const b of apps) b.setAttribute('aria-pressed', b.dataset.app === app);
    for (const b of kinds) b.setAttribute('aria-pressed', b.dataset.kind === kind);
    how.querySelector('.kinds').hidden = app !== 'whatsapp';
    how.querySelector('.hint').textContent = HINTS[app];
    device.classList.toggle('laptop', app === 'telegram' || app === 'google');
    label();
    if (calm.matches) frame = now[step].length - 2; // no motion: straight to the end of the step
    draw();
    finger.classList.remove('press');
    const target = glass.querySelector('.screen:not(.old) .hit');
    finger.classList.toggle('away', !target);
    if (!seen || calm.matches) return;
    if (!target) return later(frame + 2 >= now[step].length ? 3200 : 1900, () => next());
    later(420, aim);
    later(1500, () => press());
  };

  new IntersectionObserver(
    ([e]) => {
      seen = e.isIntersecting;
      if (seen) show();
      else halt();
    },
    { threshold: 0.35 },
  ).observe(device);
  steps.forEach((b, i) => b.addEventListener('click', () => ((playing = false), (step = i), (frame = 0), show())));
  const choose = () => ((step = 0), (frame = 0), (playing = !calm.matches), show());
  for (const b of kinds) b.addEventListener('click', () => ((kind = b.dataset.kind), choose()));
  for (const b of apps) b.addEventListener('click', () => ((app = b.dataset.app), choose()));
  pause.hidden = calm.matches;
  pause.addEventListener('click', () => {
    playing = !playing;
    if (playing) show();
    else (halt(), label());
  });
  // visitors can tap the phone themselves
  glass.addEventListener('click', (e) => {
    if (!e.target.closest('.hit') || calm.matches) return;
    aim();
    press(true);
  });
  // it turns a little towards the pointer
  how.querySelector('.guide').addEventListener('pointermove', (e) => {
    if (calm.matches || e.pointerType === 'touch') return;
    const r = device.parentElement.getBoundingClientRect();
    device.style.setProperty('--y', `${((e.clientX - r.left - r.width / 2) / innerWidth) * 26}deg`);
    device.style.setProperty('--x', `${((r.top + r.height / 2 - e.clientY) / innerHeight) * 14}deg`);
  });
  show();
}
