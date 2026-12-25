// Small DOM toolkit: element builder, icons, overlays, motion helpers.

export function h(tag, props = {}, ...kids) {
  const el = tag.includes(':') ? document.createElementNS('http://www.w3.org/2000/svg', tag.split(':')[1]) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) sk.startsWith('--') ? el.style.setProperty(sk, sv) : (el.style[sk] = sv);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && !(el instanceof SVGElement) && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true && !k.startsWith('aria-') ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const P = {
  // categories
  produce: 'M4.5 19.5 13 8.5a3.54 3.54 0 0 1 5 5zM15.5 6.5 17 3.5M17.5 8.5l3-1.5M16.5 7.5 19 5M9.5 13.5l1.5 1.5M7.5 16.5l1 1',
  bakery: 'M5.5 18.5a2.5 2.5 0 0 1 0-3.5L15 5.5a2.5 2.5 0 0 1 3.5 3.5L9 18.5a2.5 2.5 0 0 1-3.5 0zM10 11l2 2M13 8l2 2M7 14l2 2',
  meat: 'M3 12c2.5-4 6-5.5 9.5-5.5S18 9 19.5 12c-1.5 3-3.5 5.5-7 5.5S5.5 16 3 12zM19.5 12 21.5 9v6zM8 11.5h.01',
  dairy: 'M7.5 8.5 9.5 4h5l2 4.5V20a.5.5 0 0 1-.5.5H8a.5.5 0 0 1-.5-.5zM7.5 8.5h9M9.5 4V2.5h5V4M10.5 13h3',
  pantry: 'M8 3.5h8v3H8zM7 6.5h10a1 1 0 0 1 1 1V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V7.5a1 1 0 0 1 1-1zM9 12.5h6',
  spices: 'M8.5 9.5 9.5 5h5l1 4.5M8.5 9.5h7l1 9.5a1.5 1.5 0 0 1-1.5 1.5H9a1.5 1.5 0 0 1-1.5-1.5zM11 7h.01M13 7h.01M10.5 3h3',
  frozen: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6.5l2.5-2M9.5 19.5 12 17.5l2.5 2',
  sweets: 'M8.5 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M8.7 11 4.5 8.5v7l4.2-2.5M15.3 11l4.2-2.5v7l-4.2-2.5',
  drinks: 'M10 2.5h4M10.5 2.5v4l-2 3V20a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1V9.5l-2-3v-4M8.5 13h7',
  care: 'M8 10.5h8a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1zM10 10.5v-3h4v3M12 7.5v-3H9M10 15.5h4',
  household: 'M9 9.5h5l1.5 3V20a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-7.5zM10 9.5V6h3v3.5M13 6h3l1.5 2M19 4.5h.01M20.5 7h.01',
  bag: 'M5.5 8h13l-1 12.5h-11zM9 8V6.5a3 3 0 0 1 6 0V8',
  // group symbols
  wood: 'M3.5 7.5h17v4h-17zM3.5 12.5h17v4h-17zM7 9.5h3M13 14.5h4',
  hammer: 'M14 9.5 5.2 18.3a1.5 1.5 0 0 0 2.1 2.1L16 11.7M11.5 6.5 14 4l6 6-2.5 2.5z',
  saw: 'M12 3.5 14 6l3-.5.5 3 2.5 2-2.5 2-.5 3-3-.5-2 2.5-2-2.5-3 .5-.5-3L3.5 12 6 10l.5-3 3 .5zM10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  wrench: 'M15 4.5a4.5 4.5 0 0 0-4.3 5.8L4 17a2.1 2.1 0 0 0 3 3l6.7-6.7A4.5 4.5 0 0 0 19.5 9l-2.8 2.8-2.5-.5-.5-2.5L16.5 6A4.5 4.5 0 0 0 15 4.5z',
  sprout: 'M12 21v-9M12 12c0-4 3-6.5 7.5-6.5 0 4.5-3 6.5-7.5 6.5zM12 14.5C12 11 9.5 9 5 9c0 3.5 2.5 5.5 7 5.5',
  bulb: 'M9.5 18h5M10.5 21h3M8.5 14.5a6 6 0 1 1 7 0c-.8.6-1 1.3-1 2V18h-5v-1.5c0-.7-.2-1.4-1-2z',
  book: 'M4.5 18.5v-13a2 2 0 0 1 2-2h13v15h-13a2 2 0 0 0 0 4h13v-4',
  palette: 'M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.4-1.2-1.8-1.2-3 0-1 .8-1.8 1.8-1.8h2.1A4 4 0 0 0 20.5 10c0-3.6-3.8-6.5-8.5-6.5zM7.5 11.5h.01M9.5 7.5h.01M14.5 7.5h.01',
  music: 'M9 17.5v-12l10-2v12M4 17.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M14 15.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  pan: 'M3.5 11.5h13v1a5.5 5.5 0 0 1-5.5 5.5H9a5.5 5.5 0 0 1-5.5-5.5zM16.5 12.5h4M8 8.5c0-1 1-1.5 1-2.5M12 8.5c0-1 1-1.5 1-2.5',
  plane: 'M21 3.5 3 10.5l7 3 3 7zM10 13.5 14.5 9',
  tent: 'M3 20.5h18M12 4 3.5 20.5M12 4l8.5 16.5M12 13l-3 7.5M12 13l3 7.5',
  bike: 'M2 17.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M15 17.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M5.5 17.5l4-7h6l3 7M9.5 10.5 8 7.5H6M15.5 10.5 14 7.5h2.5M12 17.5l-2.5-7',
  car: 'M4.5 16.5v-4l2-5h11l2 5v4zM4.5 16.5V19h3v-2.5M16.5 16.5V19h3v-2.5M4.5 12.5h15M7.5 14.5h.01M16.5 14.5h.01',
  briefcase: 'M3.5 7.5h17v12h-17zM9 7.5V5h6v2.5M3.5 12.5h17',
  suitcase: 'M5 7.5h14v12H5zM9 7.5V5h6v2.5M8.5 7.5v12M15.5 7.5v12',
  gift: 'M4 9.5h16v3H4zM5.5 12.5v8h13v-8M12 9.5v11M12 9.5C10.5 6.5 7 6 7 8s3 1.5 5 1.5zM12 9.5c1.5-3 5-3.5 5-1.5s-3 1.5-5 1.5',
  heart: 'M12 20s-7.5-4.5-7.5-10A4.2 4.2 0 0 1 12 7.5 4.2 4.2 0 0 1 19.5 10c0 5.5-7.5 10-7.5 10z',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z',
  dumbbell: 'M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11',
  paw: 'M12 13.5c-2.5 0-4.5 2.5-4.5 4.5 0 1.5 1.5 2 2.5 1.5s1.3-.6 2-.6 1 .1 2 .6 2.5 0 2.5-1.5c0-2-2-4.5-4.5-4.5zM4.5 10.5a1.5 1.8 0 1 0 3 0 1.5 1.8 0 1 0-3 0M8.5 6.5a1.5 1.8 0 1 0 3 0 1.5 1.8 0 1 0-3 0M12.5 6.5a1.5 1.8 0 1 0 3 0 1.5 1.8 0 1 0-3 0M16.5 10.5a1.5 1.8 0 1 0 3 0 1.5 1.8 0 1 0-3 0',
  game: 'M7 8.5h10a4 4 0 0 1 4 4V14a3 3 0 0 1-5.5 1.7L14.5 14h-5l-1 1.7A3 3 0 0 1 3 14v-1.5a4 4 0 0 1 4-4zM7.5 11v3M6 12.5h3M15.5 12h.01M17.5 13.5h.01',
  bolt: 'M13 3 5 13.5h6L10 21l8-10.5h-6z',
  pinmark: 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11zM9.5 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',

  cal: 'M5.5 5.5h13A1.5 1.5 0 0 1 20 7v11.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5V7a1.5 1.5 0 0 1 1.5-1.5zM4 10h16M8.5 3.5v4M15.5 3.5v4',
  due: 'M6 21V4M6 4.5h11.5l-2.5 4 2.5 4H6',
  cake: 'M5 20.5v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M3.5 20.5h17M5 16c1.2 1.2 2.3 1.2 3.5 0s2.3-1.2 3.5 0 2.3 1.2 3.5 0 2.3-1.2 3.5 0M12 11.5v-3M12 5.8V4',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  back: 'M15 5l-7 7 7 7',
  chevron: 'M9 6l6 6-6 6',
  folder: 'M3.5 7.5A2 2 0 0 1 5.5 5.5h3.6l2 2h7.4a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
  note: 'M7 3.5h7l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5zM14 3.5V8h4.5M8.5 12.5h7M8.5 16h5',
  cart: 'M3 4h2.2l2.3 10.6a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6.2M9.5 20a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1zM17 20a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1z',
  board: 'M4 4.5h7v7H4zM13 4.5h7v4.5h-7zM13 11h7v8.5h-7zM4 13.5h7v6H4z',
  checklist: 'M5 4.5h3.5a1 1 0 0 1 1 1V9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1zM5 14h3.5a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V15a1 1 0 0 1 1-1zM5.3 16.8l1.2 1.2 2.2-2.4M13 7.2h7M13 16.8h7',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5s1.1-6.1 3.4-8.5z',
  grid: 'M5.5 4.5h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM14.5 4.5h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM5.5 13.5h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM14.5 13.5h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
  list: 'M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  pin: 'M9 4h6l-1 5 3 3v1.5H7V12l3-3zM12 13.5V20',
  trash: 'M4.5 7h15M10 11v6M14 11v6M6 7l1 12a1.5 1.5 0 0 0 1.5 1.4h7a1.5 1.5 0 0 0 1.5-1.4L18 7M9 7V4.5h6V7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  x: 'M6 6l12 12M18 6L6 18',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0',
  widget: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h16v7H4z',
  indent: 'M4 6h16M10 12h10M10 18h10M4 10l3 2-3 2',
  outdent: 'M4 6h16M10 12h10M10 18h10M7 10l-3 2 3 2',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  caret: 'M6 9.5l6 6 6-6',
  keyboard: 'M4.5 6.5h15a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16V8a1.5 1.5 0 0 1 1.5-1.5zM7 10.5h.01M10.3 10.5h.01M13.7 10.5h.01M17 10.5h.01M8 14h8',
  move: 'M3.5 7.5A2 2 0 0 1 5.5 5.5h3.6l2 2h7.4a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM10 13.5h5M13 11l2.5 2.5L13 16',
  download: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  upload: 'M12 16V5M7 9.5l5-5 5 5M5 20h14',
  copy: 'M9 9h10v11H9zM15 9V4H5v11h4',
  cloud: 'M7 18.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.3-1.6A4.5 4.5 0 0 0 7 18.5z',
  sync: 'M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4',
  home: 'M4 10.5L12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-5v6h-4A1.5 1.5 0 0 1 4 19z',
  project: 'M12 3.2l7.6 4.4v8.8L12 20.8l-7.6-4.4V7.6zM8.8 12.2l2.2 2.2 4.2-4.4',
  sparkle: 'M12 3.5l1.6 4.9 4.9 1.6-4.9 1.6L12 16.5l-1.6-4.9L5.5 10l4.9-1.6zM18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
  palette: 'M12 3.5a8.5 8.5 0 0 0 0 17c1 0 1.5-.7 1.5-1.4 0-.9-.8-1.3-.8-2.2 0-1 .8-1.6 1.8-1.6h2a4 4 0 0 0 4-4c0-4.3-3.8-7.8-8.5-7.8zM7.5 12h.01M9.5 8h.01M14.5 8h.01',
  type: 'M5 7V5h14v2M12 5v14M9 19h6',
  share: 'M12 15V4M8 8l4-4 4 4M6 12v6.5A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5V12',
  rename: 'M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 7.5l3 3',
  inbox: 'M4 13.5l2.5-8h11l2.5 8V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19zM4 13.5h4.5l1 2h5l1-2H20',
  template: 'M5 4.5h9l5 5v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1zM14 4.5V9.5h5M8 13h8M8 16.5h5',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.5 12h2M19.5 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  coins: 'M12 6c4.1 0 7.5-1.1 7.5-2.5S16.1 1 12 1 4.5 2.1 4.5 3.5 7.9 6 12 6zM4.5 3.5v5C4.5 9.9 7.9 11 12 11s7.5-1.1 7.5-2.5v-5',
  flag: 'M5 21V4.5M5 4.5h11l-2 4 2 4H5',
  play: 'M8 5.5v13l10-6.5z',
  pause: 'M8.5 5.5v13M15.5 5.5v13',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z',
  next: 'M5 12h12M13 7l5 5-5 5',
  camera: 'M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2.5h6L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 10a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z',
  ruler: 'M3.5 16.5 16.5 3.5l4 4-13 13zM7 13l2 2M10 10l2 2M13 7l2 2',
  target: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11.5v1',
  archive: 'M3.5 5.5h17v4h-17zM5 9.5V18a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18V9.5M10 13h4',
  wait: 'M7 3.5h10M7 20.5h10M8 3.5v3.2a4 4 0 0 0 1.6 3.2L12 12l-2.4 2.1A4 4 0 0 0 8 17.3v3.2M16 3.5v3.2a4 4 0 0 1-1.6 3.2L12 12l2.4 2.1a4 4 0 0 1 1.6 3.2v3.2',
  review: 'M4 19.5V5a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 5v14.5M4 19.5h16M8 15l2.5-3 2.5 2 3-4.5',
  restore: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5',
  arrowUpRight: 'M7 17L17 7M8.5 7H17v8.5',
  tag: 'M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.1 6.1a1.5 1.5 0 0 1-2.1 0zM8 8h.01',
  dice: 'M6 3.5h12A2.5 2.5 0 0 1 20.5 6v12a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V6A2.5 2.5 0 0 1 6 3.5zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8',
  minus: 'M5 12h14',
  printer: 'M7 8.5V3.5h10v5M7 17.5H5A1.5 1.5 0 0 1 3.5 16v-6A1.5 1.5 0 0 1 5 8.5h14a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-2M7 14h10v6.5H7z',
  reset: 'M4 12a8 8 0 1 0 2.3-5.7L4 8.6M4 4v4.6h4.6',
  habit: 'M20 12a8 8 0 1 1-2.6-5.9M20 4.5V9h-4.5M8.5 12.3l2.5 2.5 5-5.3',
  chart: 'M4.5 20h15M7 16.5V12M12 16.5V6.5M17 16.5V9.5',
  counter: 'M6 4.5h12a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5zM12 8.5v7M8.5 12h7',
};

export function icon(name, size = 20, cls = '') {
  const s = h('svg:svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'ic ' + (name === 'more' ? 'ic-more ' : '') + cls, 'aria-hidden': 'true' });
  s.append(h('svg:path', { d: P[name] || P.note }));
  return s;
}

export const TYPE_ICON = { group: 'folder', note: 'note', list: 'cart', board: 'board' };
// the line icon for an entry's kind; checklists are notes but read as lists
export const typeIcon = it => (it?.type === 'note' && it.data?.checklist ? 'checklist' : TYPE_ICON[it?.type] || 'note');
export const TYPE_NAME = { group: 'Gruppe', note: 'Notiz', list: 'Einkaufsliste', board: 'Quickies' };

export const GROUP_COLORS = ['clay', 'amber', 'olive', 'sage', 'teal', 'sky', 'iris', 'plum', 'rose', 'stone'];
export const COLOR_NAME = { clay: 'Ton', amber: 'Honig', olive: 'Oliv', sage: 'Salbei', teal: 'Petrol', sky: 'Himmel', iris: 'Iris', plum: 'Pflaume', rose: 'Rosé', stone: 'Stein' };
export const GROUP_SYMBOLS = ['wood', 'hammer', 'saw', 'wrench', 'ruler', 'home', 'sprout', 'bulb', 'book', 'palette', 'music', 'pan', 'cart', 'plane', 'tent', 'bike', 'car', 'briefcase', 'coins', 'gift', 'heart', 'star', 'dumbbell', 'paw', 'game', 'camera', 'bolt', 'pinmark', 'target', 'project'];
// Older data stored emoji as group symbols; show them as the matching line icon.
const LEGACY = { '🪵': 'wood', '🔨': 'hammer', '🪚': 'saw', '🏡': 'home', '🏠': 'home', '🌱': 'sprout', '💡': 'bulb', '🧠': 'bulb', '📚': 'book', '🎨': 'palette', '🎸': 'music', '🍳': 'pan', '🛒': 'cart', '✈': 'plane', '🏕': 'tent', '🚲': 'bike', '🚗': 'car', '💼': 'briefcase', '💰': 'coins', '🎁': 'gift', '❤': 'heart', '🐾': 'paw', '🏋': 'dumbbell', '🎮': 'game', '📷': 'camera', '🧶': 'star', '⚡': 'bolt', '🔧': 'wrench', '🗂': 'folder', '📌': 'pinmark', '⭐': 'star', '🧳': 'suitcase', '🛍': 'bag' };
export function symbolOf(it) {
  const v = it?.icon;
  if (!v) return null;
  if (P[v]) return v;
  return LEGACY[v.replace(/[\uFE0F\u200D]/g, '')] || LEGACY[[...v][0]] || null;
}
// the symbol of a group, note or template, falling back to its type icon
export function glyph(it, size = 18, fallback) {
  return icon(symbolOf(it) || fallback || (it?.data?.project ? 'project' : it?.type === 'group' ? 'folder' : TYPE_ICON[it?.type] || 'folder'), size);
}

// ---- text helpers ----
// inline: the form that follows a verb ("Zuletzt bearbeitet um 14:05", "… am Montag")
export function relTime(ts, { inline = false } = {}) {
  const d = Date.now() - ts;
  if (d < 60e3) return 'gerade eben';
  if (d < 3600e3) return `vor ${Math.floor(d / 60e3)} Min.`;
  const date = new Date(ts), now = new Date();
  const on = inline ? 'am ' : '';
  if (date.toDateString() === now.toDateString()) return (inline ? 'um ' : '') + date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (date.toDateString() === y.toDateString()) return 'gestern';
  if (d < 6 * 864e5) return on + date.toLocaleDateString('de-DE', { weekday: 'long' });
  return on + date.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}
// Fitting many textareas at once (a note with many points) is batched: all
// writes, then all reads, then all writes, so it costs one layout, not one each.
const fitQueue = new Set();
let fitFrame = 0;
function fitBatch() {
  fitFrame = 0;
  const els = [...fitQueue].filter(t => t.isConnected);
  fitQueue.clear();
  els.forEach(t => { t.style.height = 'auto'; });
  const hs = els.map(t => { t._fitW = t.clientWidth; return t.scrollHeight; });
  els.forEach((t, i) => { t.style.height = hs[i] + 'px'; });
}
export function fitSoon(ta) { fitQueue.add(ta); fitFrame ||= requestAnimationFrame(fitBatch); }
export function autogrow(ta) {
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; ta._fitW = ta.clientWidth; };
  ta.addEventListener('input', fit);
  ta.fit = fit;
  fitSoon(ta);
  // refit only when the width changed (rotation, sidebar), never for its own height
  new ResizeObserver(() => { if (ta._fitW !== ta.clientWidth) fitSoon(ta); }).observe(ta);
  return ta;
}

export function debounce(fn, ms) {
  let t = null, last = [];
  const d = (...a) => { last = a; clearTimeout(t); t = setTimeout(() => { t = null; fn(...last); }, ms); };
  d.flush = () => { if (t === null) return; clearTimeout(t); t = null; fn(...last); };
  return d;
}

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const haptic = (ms = 8) => { try { navigator.vibrate?.(ms); } catch {} };
// Element.animate that honours prefers-reduced-motion (still resolves .finished).
export function animate(el, frames, opts) {
  return el.animate(frames, reduced() ? { ...(typeof opts === 'number' ? { duration: opts } : opts), duration: 1, delay: 0 } : opts);
}
// Checkbox confirmation: a short spring pop that explains "this is done now".
export function popCheck(el) { if (el) animate(el, [{ transform: 'scale(.8)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 280, easing: 'cubic-bezier(.25,1.1,.4,1)' }); }
export const CHECK_PATH = 'M5 12.5l4.5 4.5L19 7.5';
export function checkMark() { return h('svg:svg', { viewBox: '0 0 24 24', width: 14, height: 14 }, h('svg:path', { d: CHECK_PATH })); }

// Consistent empty / error state block.
export function emptyState({ icon: ic, title, text, action, plain = false }) {
  return h('div', { class: 'empty-state' + (plain ? ' plain' : '') },
    ic ? h('div', { class: 'empty-emoji' }, icon(ic, 24)) : null,
    title ? h('h3', {}, title) : null,
    text ? h('p', {}, text) : null,
    action ? h('button', { class: 'btn', onclick: action.run }, action.icon ? icon(action.icon, 18) : null, action.label) : null);
}

// ---- FLIP: animate keyed children from their old positions ----
export function flipSnapshot(container) {
  const m = new Map();
  if (!container.isConnected) return m;
  container.querySelectorAll('[data-key]').forEach(el => m.set(el.dataset.key, el.getBoundingClientRect()));
  return m;
}
export function flipPlay(container, snap) {
  // a first build off-screen arrives with the page's own transition: no second entrance per row
  if (reduced() || !container.isConnected) return;
  container.querySelectorAll('[data-key]').forEach(el => {
    const old = snap.get(el.dataset.key);
    const now = el.getBoundingClientRect();
    if (!old) {
      el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      return;
    }
    const dx = old.left - now.left, dy = old.top - now.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.25,1.1,.4,1)' });
  });
}

// ---- toast ----
let toastEl, toastClose;
export function toast(msg, action) {
  toastEl?.remove();
  const el = h('div', { class: 'toast', role: 'status' }, h('span', {}, msg));
  if (action) el.append(h('button', { class: 'toast-btn', onclick: () => { action.run(); close(); } }, action.label));
  document.body.append(el);
  toastEl = el;
  requestAnimationFrame(() => el.classList.add('in'));
  const t = setTimeout(close, action ? 5000 : Math.min(5000, 2200 + msg.length * 30));
  function close() { clearTimeout(t); el.classList.remove('in'); el.classList.add('out'); setTimeout(() => el.remove(), 300); if (toastEl === el) toastEl = toastClose = null; }
  toastClose = close;
}

// ---- overlays: bottom sheet (mobile) / dialog (desktop) ----
const stack = [];
export function sheet(content, { title, onClose, cls = '' } = {}) {
  const prevFocus = document.activeElement;
  // a sheet is the next step: a lingering toast would sit on top of its fields
  toastClose?.();
  const backdrop = h('div', { class: 'backdrop' });
  const panel = h('div', { class: 'sheet ' + cls, role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'sheet-grab' }),
    title && h('div', { class: 'sheet-title' }, title),
    content);
  const wrap = h('div', { class: 'overlay' }, backdrop, panel);
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('in'));
  const api = {
    el: panel,
    close() {
      if (api.closed) return; api.closed = true;
      wrap.classList.remove('in'); wrap.classList.add('out');
      stack.splice(stack.indexOf(api), 1);
      setTimeout(() => wrap.remove(), 340);
      onClose?.();
      if (prevFocus && document.contains(prevFocus) && !matchMedia('(pointer: coarse)').matches) prevFocus.focus?.({ preventScroll: true });
    },
  };
  backdrop.addEventListener('click', api.close);
  // keyboard users land inside the dialog and Tab stays there
  panel.tabIndex = -1;
  setTimeout(() => { if (!api.closed && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true }); }, 90);
  panel.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = [...panel.querySelectorAll('button, a[href], input, textarea, select, [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  // drag-to-dismiss from the grab handle
  let y0 = null, dy = 0;
  panel.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !e.target.closest('.sheet-grab, .sheet-title')) return;
    y0 = e.clientY; panel.setPointerCapture(e.pointerId); panel.style.transition = 'none';
  });
  panel.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); panel.style.transform = `translateY(${dy}px)`; });
  panel.addEventListener('pointerup', () => {
    if (y0 == null) return; y0 = null; panel.style.transition = ''; panel.style.transform = '';
    if (dy > 90) api.close(); dy = 0;
  });
  stack.push(api);
  return api;
}
export function closeTopOverlay() { const t = stack[stack.length - 1]; if (t) { t.close(); return true; } return false; }

// ---- popover menu anchored to an element ----
export function menu(anchor, entries) {
  document.querySelector('.menu-wrap')?.remove();
  const list = h('div', { class: 'menu', role: 'menu' });
  for (const e of entries) {
    if (!e) continue;
    if (e === '-') { list.append(h('div', { class: 'menu-sep' })); continue; }
    if (e.custom) { list.append(e.custom); continue; }
    if (e.top) { list.append(h('div', { class: 'menu-top' }, e.top.map(t => h('button', { class: 'menu-tool', role: 'menuitem', onclick: () => { close(); t.run(); } }, icon(t.icon, 20), h('span', {}, t.label))))); continue; }
    list.append(h('button', { class: 'menu-item' + (e.danger ? ' danger' : '') + (e.active ? ' active' : ''), role: 'menuitem', onclick: () => { close(); e.run(); } },
      e.prio ? h('span', { class: 'prio prio-' + e.prio }, 'P' + e.prio) : e.icon ? icon(e.icon, 18) : null,
      h('span', {}, e.label),
      e.active ? icon('check', 16, 'menu-check') : null));
  }
  const wrap = h('div', { class: 'menu-wrap' }, list);
  const shield = h('div', { class: 'menu-shield', onpointerdown: ev => { ev.preventDefault(); close(); } });
  wrap.prepend(shield);
  document.body.append(wrap);
  const r = anchor.getBoundingClientRect();
  const mw = list.offsetWidth, mh = list.offsetHeight;
  let left = Math.min(Math.max(8, r.right - mw), innerWidth - mw - 8);
  let top = r.bottom + 6;
  if (top + mh > innerHeight - 12) {
    // flip above the anchor only if there is more room there; otherwise use all space below
    if (r.top - 6 > innerHeight - r.bottom - 6) top = Math.max(12, r.top - mh - 6);
    list.style.maxHeight = (top > r.top ? innerHeight - top - 12 : r.top - 6 - top) + 'px';
  }
  list.style.left = left + 'px'; list.style.top = top + 'px';
  list.style.transformOrigin = `${r.left + r.width / 2 - left}px ${top > r.top ? 0 : mh}px`;
  requestAnimationFrame(() => wrap.classList.add('in'));
  const onKey = ev => {
    if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); close(); return; }
    // arrow keys walk the items like a native menu; Tab leaves it
    const items = [...list.querySelectorAll('button:not(:disabled)')];
    const i = items.indexOf(document.activeElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[ev.key];
    if (to !== undefined && items.length) { ev.preventDefault(); items[(to + items.length) % items.length].focus({ preventScroll: false }); }
    else if (ev.key === 'Tab') { ev.preventDefault(); close(); }
  };
  document.addEventListener('keydown', onKey, true);
  function close() {
    if (wrap.classList.contains('out')) return;
    document.removeEventListener('keydown', onKey, true); wrap.classList.remove('in'); wrap.classList.add('out'); setTimeout(() => wrap.remove(), 200);
    // keyboard users continue where they opened the menu
    if (list.contains(document.activeElement) && document.contains(anchor) && !matchMedia('(pointer: coarse)').matches) anchor.focus({ preventScroll: true });
  }
  list.querySelector('button')?.focus({ preventScroll: true });
  return { close };
}

// ---- swipe-to-delete on rows ----
export function swipeable(row, { onDelete, onComplete } = {}) {
  const inner = row.querySelector('.swipe-inner') || row;
  let x0, y0, dx = 0, active = false, decided = false, id = null;
  row.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || e.target.closest('input, textarea, [contenteditable="true"]')) return;
    x0 = e.clientX; y0 = e.clientY; dx = 0; active = true; decided = false; id = e.pointerId;
  });
  row.addEventListener('pointermove', e => {
    if (!active || e.pointerId !== id) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!decided) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      decided = true;
      if (Math.abs(my) > Math.abs(mx) || (mx > 0 && !onComplete)) { active = false; return; }
      row.setPointerCapture(id);
      row.classList.add('swiping');
    }
    dx = mx > 0 && !onComplete ? 0 : mx;
    const w = row.offsetWidth;
    const resist = Math.abs(dx) > w * .35 ? Math.sign(dx) * (w * .35 + (Math.abs(dx) - w * .35) * .5) : dx;
    inner.style.transform = `translateX(${resist}px)`;
    const armed = dx < -w * .3;
    if (armed !== row.classList.contains('arm-delete')) { row.classList.toggle('arm-delete', armed); if (armed) haptic(6); }
    row.classList.toggle('arm-complete', dx > w * .25);
    row.style.setProperty('--swipe', Math.min(1, Math.abs(dx) / (w * .3)));
  });
  const end = () => {
    if (!active) return; active = false;
    const w = row.offsetWidth;
    row.classList.remove('swiping');
    if (decided && dx < -w * .3 && onDelete) {
      haptic(12);
      inner.style.transition = 'transform .22s cubic-bezier(.5,0,.75,0)';
      inner.style.transform = `translateX(${-w}px)`;
      animate(row, [{ height: row.offsetHeight + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 220, delay: 140, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' })
        .finished.then(() => onDelete());
      return;
    }
    if (decided && dx > w * .25 && onComplete) { haptic(); onComplete(); }
    inner.style.transition = 'transform .4s cubic-bezier(.25,1.1,.4,1)';
    inner.style.transform = '';
    row.classList.remove('arm-delete', 'arm-complete');
    setTimeout(() => { inner.style.transition = ''; }, 420);
    if (decided) { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; row.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => row.removeEventListener('click', stop, { capture: true }), 50); }
  };
  row.addEventListener('pointerup', end);
  row.addEventListener('pointercancel', end);
}

export function confirmSheet(text, okLabel = 'Löschen') {
  return new Promise(res => {
    let done = false;
    const s = sheet(h('div', { class: 'confirm' },
      h('p', {}, text),
      h('div', { class: 'confirm-actions' },
        h('button', { class: 'btn', onclick: () => { done = true; s.close(); res(false); } }, 'Abbrechen'),
        h('button', { class: 'btn danger', onclick: () => { done = true; s.close(); res(true); } }, okLabel))),
      { onClose: () => { if (!done) res(false); }, cls: 'small' });
  });
}

export function download(name, text, type = 'text/plain') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// replaceChildren that skips null/false and flattens arrays
export function fill(el, ...kids) {
  el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false).map(k => (k instanceof Node ? k : document.createTextNode(String(k)))));
  return el;
}
