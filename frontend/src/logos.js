// Small logos of the chat apps for the Platforms list: [tile colour, drawing on a 24 x 24 grid].
const LOGOS = {
  whatsapp: ['#3f9d6a', '<path d="M4.6 19.4l1.1-3.9a7.7 7.7 0 1 1 2.9 2.8z" fill="none" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.1 7.9c.3-.3.8-.3 1 .1l.8 1.7c.1.3 0 .6-.6 1.2.7 1.4 1.6 2.3 3 2.9.7-.8.9-.9 1.2-.8l1.7.9c.3.2.4.5.3.8-.3 1.1-1.4 1.7-2.5 1.5-3.2-.6-5.7-3-6.1-5.9-.1-.9.4-1.8 1.2-2.4z" fill="#fff"/>'],
  instagram: ['linear-gradient(35deg, #c9777f, #b5528a 50%, #7557b0)', '<g fill="none" stroke="#fff" stroke-width="1.7"><rect x="5" y="5" width="14" height="14" rx="4.2"/><circle cx="12" cy="12" r="3.4"/></g><circle cx="16" cy="8" r="1.05" fill="#fff"/>'],
  messenger: ['linear-gradient(35deg, #3f74d1, #8a63c4)', '<path d="M12 4.3c-4.5 0-7.9 3.2-7.9 7.4 0 2.2 1 4.1 2.6 5.4V20l2.5-1.4c.9.3 1.8.4 2.8.4 4.5 0 7.9-3.2 7.9-7.3S16.5 4.3 12 4.3z" fill="#fff"/><path d="M7.2 14l3.6-3.8 2.3 1.9 3.7-1.9-3.6 3.8-2.3-1.9z" fill="#5a6ccc"/>'],
  snapchat: ['#e6d873', '<path d="M12 4.2c2.6 0 4.2 1.9 4.2 4.4v1.9c.5.2 1-.2 1.4.1.5.5-.2 1.1-1.3 1.6.5 1.6 1.6 2.7 3.1 3.1.1.8-1 1.1-2 1.3-.2.4-.1.9-.6 1-.7.1-1.4-.2-2.2.2-.8.5-1.5 1.1-2.6 1.1s-1.8-.6-2.6-1.1c-.8-.4-1.5-.1-2.2-.2-.5-.1-.4-.6-.6-1-1-.2-2.1-.5-2-1.3 1.5-.4 2.6-1.5 3.1-3.1-1.1-.5-1.8-1.1-1.3-1.6.4-.3.9.1 1.4-.1V8.6c0-2.5 1.6-4.4 4.2-4.4z" fill="#fff" stroke="#14181f" stroke-width="1.1" stroke-linejoin="round"/>'],
  linkedin: ['#2f6ca8', '<g fill="#fff"><circle cx="7.3" cy="7" r="1.7"/><path d="M5.9 10h2.8v8.5H5.9zM10.7 10h2.7v1.2c.5-.8 1.4-1.4 2.7-1.4 2.4 0 3.2 1.5 3.2 3.8v4.9h-2.8v-4.5c0-1.1-.3-1.9-1.3-1.9-1.2 0-1.7.9-1.7 2.1v4.3h-2.8z"/></g>'],
  telegram: ['#4595c6', '<path d="M19 5.5L4.2 11.3c-.7.3-.7.9 0 1.1l3.7 1.2 1.4 4.4c.2.6.7.7 1.1.3l2.1-2 3.9 2.9c.6.4 1.1.2 1.2-.5l2.5-12c.2-.9-.4-1.5-1.1-1.2z" fill="#fff"/><path d="M8.3 13.5l8-5-5.9 6.1-.4 2.6" fill="none" stroke="#4595c6" stroke-width="1.2" stroke-linejoin="round"/>'],
  google: ['#f1f3f7', '<g fill="none" stroke-width="3"><path d="M6 13.5V8a2 2 0 0 1 2-2h5" stroke="#4a7fd0"/><path d="M13 6h3a2 2 0 0 1 2 2v2.5" stroke="#c9606a"/><path d="M18 10.5V14a2 2 0 0 1-2 2h-3.5" stroke="#dcc458"/><path d="M12.5 16H9.3L6 18.7v-5.2" stroke="#4c9f72" stroke-linejoin="round"/></g>'],
}; // prettier-ignore

export function logo(app) {
  const [tile, drawing] = LOGOS[app];
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('aria-hidden', 'true');
  el.style.background = tile;
  el.innerHTML = drawing;
  return el;
}
