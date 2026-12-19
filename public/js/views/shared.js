// Public view of a shared shopping list. Talks to the sync worker without a
// token; the share token in the link is the only credential.
import { h, icon, haptic, toast, flipSnapshot, flipPlay } from '../ui.js';
import { CATEGORIES, CAT, classify, parseEntry } from '../categories.js';

export function sharedView(token, base) {
  const url = base.replace(/\/+$/, '') + '/api/s/' + encodeURIComponent(token);
  let doc = null, timer = null, busy = false;

  const title = h('h1', { class: 'large-title' }, 'Einkaufsliste');
  const bar = h('div', { class: 'progress' }, h('div', { class: 'progress-fill' }));
  const progressText = h('span', { class: 'progress-text' });
  const input = h('input', { class: 'add-input', placeholder: 'Artikel hinzufügen …', enterKeyHint: 'done', autocomplete: 'off' });
  const addBox = h('form', { class: 'add-box', onsubmit: async e => {
    e.preventDefault();
    const raw = input.value.trim(); if (!raw) return;
    input.value = '';
    const items = raw.split(/\s*[,;]\s*/).filter(Boolean).map(p => { const { name, qty } = parseEntry(p); return { name, qty, cat: classify(name) }; });
    await send({ op: 'add', items });
  } }, h('span', { class: 'add-plus' }, icon('plus', 18)), input, h('button', { class: 'add-go', type: 'submit', 'aria-label': 'Hinzufügen' }, icon('check', 18)));
  input.addEventListener('focus', () => el.classList.add('adding'));
  input.addEventListener('blur', () => el.classList.remove('adding'));
  const sections = h('div', { class: 'shop' });
  const msg = h('div', { class: 'empty-hint' }, h('p', {}, 'Liste wird geladen …'));

  const el = h('div', { class: 'page list-page shared-page' },
    h('header', { class: 'topbar' }, h('span', { class: 'shared-badge' }, h('img', { src: 'icons/icon.svg', alt: '', width: 22, height: 22 }), 'Geteilte Liste'), h('span'), h('span')),
    h('div', { class: 'page-body' }, h('div', { class: 'list-wrap' },
      title, h('div', { class: 'progress-row' }, bar, progressText),
      h('div', { class: 'add-sticky' }, addBox), msg, sections,
      h('p', { class: 'about' }, 'Geteilt mit ', h('b', {}, 'Hive'), '. Änderungen sehen alle sofort.'))));

  async function load() {
    if (busy) return;
    try {
      const r = await fetch(url);
      if (r.status === 404) { msg.replaceChildren(h('p', {}, 'Diese Liste ist nicht mehr geteilt.')); sections.replaceChildren(); return; }
      if (!r.ok) throw new Error(r.status);
      doc = await r.json();
      render(true);
    } catch { msg.replaceChildren(h('p', {}, 'Keine Verbindung. Versuche es gleich nochmal.')); }
  }
  async function send(body) {
    busy = true;
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(r.status);
      doc = await r.json();
      render(true);
    } catch { toast('Konnte nicht gespeichert werden'); }
    finally { busy = false; }
  }
  function render(animate) {
    if (!doc) return;
    msg.hidden = true;
    title.textContent = doc.title || 'Einkaufsliste';
    document.title = title.textContent + ' · Hive';
    const items = doc.data?.items || [];
    const open = items.filter(i => !i.done), done = items.filter(i => i.done);
    const snap = animate ? flipSnapshot(sections) : null;
    const groups = CATEGORIES.map(c => ({ c, list: open.filter(i => (CAT[i.cat] ? i.cat : 'other') === c.id) })).filter(g => g.list.length);
    if (done.length) groups.push({ c: { id: 'done', name: 'Im Wagen', icon: '✓' }, list: done });
    sections.replaceChildren(...groups.map(g => h('section', { class: 'shop-sec' + (g.c.id === 'done' ? ' done-sec' : ''), 'data-key': 'sec-' + g.c.id },
      h('header', { class: 'shop-sec-head' }, h('span', { class: 'shop-sec-emoji' }, g.c.icon), h('span', {}, g.c.name), h('span', { class: 'shop-sec-count' }, g.list.length)),
      g.list.map(i => {
        const row = h('div', { class: 'shop-item' + (i.done ? ' done' : ''), 'data-key': i.id },
          h('div', { class: 'swipe-inner', onclick: () => { haptic(8); row.classList.toggle('done'); row.querySelector('.check').setAttribute('aria-checked', !i.done); send({ op: 'toggle', id: i.id, done: !i.done }); } },
            h('button', { class: 'check round', role: 'checkbox', 'aria-checked': !!i.done, 'aria-label': i.name }, h('svg:svg', { viewBox: '0 0 24 24', width: 14, height: 14 }, h('svg:path', { d: 'M5 12.5l4.5 4.5L19 7.5' }))),
            h('span', { class: 'shop-name' }, i.name), i.qty ? h('span', { class: 'qty' }, i.qty) : null));
        return row;
      }))));
    bar.firstChild.style.transform = `scaleX(${items.length ? done.length / items.length : 0})`;
    progressText.textContent = items.length ? (open.length ? `${done.length} von ${items.length}` : 'Alles im Wagen ✓') : '';
    if (!items.length) { msg.hidden = false; msg.replaceChildren(h('p', {}, 'Die Liste ist leer. Füge oben etwas hinzu.')); }
    if (snap) flipPlay(sections, snap);
  }
  load();
  timer = setInterval(() => { if (!document.hidden) load(); }, 8000);
  const vis = () => { if (!document.hidden) load(); };
  document.addEventListener('visibilitychange', vis);
  return { el, destroy() { clearInterval(timer); document.removeEventListener('visibilitychange', vis); } };
}
