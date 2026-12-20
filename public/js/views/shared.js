// Public view of a shared shopping list. Talks to the sync worker without a
// token; the share token in the link is the only credential.
import { h, icon, haptic, toast, flipSnapshot, flipPlay, emptyState, checkMark } from '../ui.js';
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
    const items = raw.split(/\s*[,;]\s*|\s+und\s+/i).filter(Boolean).map(p => { const { name, qty } = parseEntry(p); return { name, qty, cat: classify(name) }; });
    if (!(await send({ op: 'add', items }))) input.value = raw;
  } }, h('span', { class: 'add-plus' }, icon('plus', 18)), input, h('button', { class: 'add-go', type: 'submit', 'aria-label': 'Hinzufügen' }, icon('check', 18)));
  input.addEventListener('focus', () => el.classList.add('adding'));
  input.addEventListener('blur', () => el.classList.remove('adding'));
  const sections = h('div', { class: 'shop' });
  const msg = h('div', { class: 'shared-msg' }, h('div', { class: 'skel', 'aria-label': 'Liste wird geladen', role: 'status' }, h('div', { class: 'skel-card' }), h('div', { class: 'skel-card' })));
  const retry = { label: 'Erneut versuchen', icon: 'sync', run: () => { msg.replaceChildren(h('p', { class: 'muted', style: { textAlign: 'center', padding: '40px 0' } }, 'Wird geladen …')); load(); } };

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
      if (r.status === 404) { doc = null; msg.hidden = false; msg.replaceChildren(emptyState({ icon: 'link', title: 'Nicht mehr geteilt', text: 'Der Link wurde beendet. Bitte frag nach einem neuen.', plain: true })); sections.replaceChildren(); return; }
      if (!r.ok) throw new Error(r.status);
      doc = await r.json();
      render(true);
    } catch {
      if (doc) return; // keep showing the last good state; polling retries quietly
      msg.hidden = false;
      msg.replaceChildren(emptyState({ icon: 'cloud', title: 'Keine Verbindung', text: 'Die Liste konnte nicht geladen werden. Prüfe dein Netz.', action: retry, plain: true }));
    }
  }
  async function send(body) {
    busy = true;
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(r.status);
      doc = await r.json();
      render(true);
      return true;
    } catch { toast(navigator.onLine ? 'Konnte nicht gespeichert werden' : 'Offline – Änderung nicht gespeichert'); render(false); return false; }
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
    if (done.length) groups.push({ c: { id: 'done', name: 'Im Wagen', icon: icon('check', 16) }, list: done });
    sections.replaceChildren(...groups.map(g => h('section', { class: 'shop-sec' + (g.c.id === 'done' ? ' done-sec' : ''), 'data-key': 'sec-' + g.c.id },
      h('header', { class: 'shop-sec-head' }, h('span', { class: 'shop-sec-emoji', 'aria-hidden': 'true' }, icon(g.c.icon, 16)), h('span', {}, g.c.name), h('span', { class: 'shop-sec-count' }, g.list.length)),
      h('div', { class: 'shop-card' }, g.list.map(i => {
        const row = h('div', { class: 'shop-item' + (i.done ? ' done' : ''), 'data-key': i.id },
          h('div', { class: 'swipe-inner', onclick: () => { haptic(8); row.classList.toggle('done'); row.querySelector('.check').setAttribute('aria-checked', !i.done); send({ op: 'toggle', id: i.id, done: !i.done }); } },
            h('button', { class: 'check round', role: 'checkbox', 'aria-checked': !!i.done, 'aria-label': i.name }, checkMark()),
            h('span', { class: 'shop-name' }, i.name), i.qty ? h('span', { class: 'qty' }, i.qty) : null));
        return row;
      })))));
    bar.firstChild.style.transform = `scaleX(${items.length ? done.length / items.length : 0})`;
    progressText.textContent = items.length ? (open.length ? `${done.length} von ${items.length}` : 'Alles im Wagen') : '';
    el.classList.toggle('all-done', items.length > 0 && !open.length);
    if (!items.length) { msg.hidden = false; msg.replaceChildren(emptyState({ icon: 'cart', text: 'Die Liste ist leer. Füge oben etwas hinzu.', plain: true })); }
    if (snap) flipPlay(sections, snap);
  }
  load();
  timer = setInterval(() => { if (!document.hidden) load(); }, 8000);
  const vis = () => { if (!document.hidden) load(); };
  document.addEventListener('visibilitychange', vis);
  return { el, destroy() { clearInterval(timer); document.removeEventListener('visibilitychange', vis); } };
}
