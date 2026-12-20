// Templates, project progress, the "Heute" focus list and list sharing.
import * as db from './db.js';
import * as sync from './sync.js';
import { h, icon, sheet, toast, confirmSheet } from './ui.js';
import { classify } from './categories.js';

// ---------- dates ----------
export const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------- Heute ----------
// A note point flagged for today stays on "Heute" until it is done (unfinished
// points carry over). Points finished today stay visible, crossed out.
export function todayPoints() {
  const t = todayStr();
  const out = [];
  for (const n of db.active()) {
    if (n.type !== 'note') continue;
    for (const p of n.data.points || []) {
      if (!p.today) continue;
      if (p.done ? p.doneDay === t : p.today <= t) out.push({ note: n, p });
    }
  }
  return out.sort((a, b) => (a.p.done - b.p.done) || a.p.today.localeCompare(b.p.today));
}
export function setPointDone(noteId, pid, done) {
  db.update(noteId, it => { const p = (it.data.points || []).find(x => x.id === pid); if (p) { p.done = done; p.doneDay = done ? todayStr() : null; } });
}
export function toggleToday(noteId, pid) {
  let on;
  db.update(noteId, it => { const p = (it.data.points || []).find(x => x.id === pid); if (p) { p.today = p.today ? null : todayStr(); on = !!p.today; } });
  return on;
}

// ---------- projects ----------
function descendants(id) {
  const out = [];
  // archived sub-items drop out, like everywhere else in a project
  const walk = pid => db.all().filter(i => i.parent === pid && !i.archived).forEach(c => { out.push(c); walk(c.id); });
  walk(id);
  return out;
}
export function projectProgress(gid) {
  let done = 0, total = 0;
  for (const it of descendants(gid)) {
    if (it.type !== 'note') continue;
    for (const p of it.data.points || []) { if (!p.text?.trim()) continue; total++; if (p.done) done++; }
  }
  // progress = steps only; material and cuts keep their own counters
  return { done, total, pct: total ? done / total : 0 };
}
export function ring(pct, size = 40, stroke = 4) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const s = h('svg:svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: 'ring' + (pct >= 1 ? ' full' : '') });
  s.append(
    h('svg:circle', { cx: size / 2, cy: size / 2, r, class: 'ring-bg', 'stroke-width': stroke }),
    h('svg:circle', { cx: size / 2, cy: size / 2, r, class: 'ring-fg', 'stroke-width': stroke, 'stroke-dasharray': c, 'stroke-dashoffset': c * (1 - pct), transform: `rotate(-90 ${size / 2} ${size / 2})` }));
  return s;
}
export const euro = n => (Number(n) || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
export const parseNum = v => { const n = parseFloat(String(v).replace(/\s|€/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

// ---------- templates ----------
const pts = list => list.map(([text, level = 0]) => ({ id: db.uid(), text, level, done: false }));
const BUILTIN = [
  { id: 'b-wood', title: 'Holzprojekt', icon: 'wood', desc: 'Projekt mit Plan und Materialliste', kind: 'group',
    make: () => ({ type: 'group', title: 'Neues Holzprojekt', icon: 'wood', data: { project: true, showMaterials: true, materials: [] },
      children: [{ type: 'note', title: 'Plan', data: { body: 'Maße, Holzart, Idee …', points: pts([['Planung', 0], ['Maße festlegen', 1], ['Skizze machen', 1], ['Bau', 0], ['Zuschnitt', 1], ['Verleimen', 1], ['Schleifen', 1], ['Oberfläche ölen', 1]]) } },
        { type: 'board', title: 'Ideen & Inspiration', data: { cards: [], view: 'grid' } }] }) },
  { id: 'b-pack', title: 'Packliste', icon: 'suitcase', desc: 'Für Urlaub und Ausflüge', kind: 'note',
    make: () => ({ type: 'note', title: 'Packliste', data: { body: '', points: pts([['Kleidung', 0], ['T-Shirts', 1], ['Hosen', 1], ['Unterwäsche & Socken', 1], ['Regenjacke', 1], ['Bad', 0], ['Zahnbürste & Zahnpasta', 1], ['Duschgel', 1], ['Technik', 0], ['Ladekabel', 1], ['Powerbank', 1], ['Dokumente', 0], ['Ausweis', 1], ['Krankenkassenkarte', 1]]) } }) },
  { id: 'b-shop', title: 'Wocheneinkauf', icon: 'cart', desc: 'Grundzutaten für die Woche', kind: 'list',
    make: () => ({ type: 'list', title: 'Wocheneinkauf', data: { items: ['Milch', 'Eier', 'Brot', 'Butter', 'Bananen', 'Äpfel', 'Tomaten', 'Nudeln', 'Käse', 'Joghurt'].map((name, i) => ({ id: db.uid(), name, qty: '', cat: classify(name), done: false, added: Date.now() + i })) } }) },
];

function snapshot(it) {
  const node = { type: it.type, title: it.title, icon: it.icon, color: it.color, data: structuredClone(it.data) };
  if (it.type === 'note') node.data.points = (node.data.points || []).map(p => ({ ...p, done: false, today: null }));
  if (it.type === 'list') node.data.items = (node.data.items || []).map(i => ({ ...i, done: false }));
  if (it.type === 'list') delete node.data.share;
  if (it.type === 'group') {
    node.data.materials = (node.data.materials || []).map(m => ({ ...m, bought: false }));
    node.children = db.children(it.id).map(snapshot);
  }
  return node;
}
function freshIds(node) {
  const d = node.data || {};
  (d.points || []).forEach(p => { p.id = db.uid(); });
  (d.items || []).forEach(i => { i.id = db.uid(); });
  (d.cards || []).forEach(c => { c.id = db.uid(); });
  (d.materials || []).forEach(m => { m.id = db.uid(); });
}
export function instantiate(node, parent) {
  const n = structuredClone(node);
  freshIds(n);
  const it = db.create(n.type, parent || null, { title: n.title || '', icon: n.icon || null, color: n.color || (n.type === 'group' ? 'amber' : null), data: n.data || {} });
  (n.children || []).forEach(c => instantiate(c, it.id));
  return it;
}
export function userTemplates() { return db.allRaw().filter(i => i.type === 'template' && !i.deleted).sort((a, b) => a.title.localeCompare(b.title)); }
export function allTemplates() {
  return [...BUILTIN.map(b => ({ ...b, builtin: true })), ...userTemplates().map(t => ({ id: t.id, title: t.title, icon: t.icon || null, desc: 'Eigene Vorlage', kind: t.data.kind, make: () => t.data.node }))];
}
export function saveAsTemplate(it) {
  const name = h('input', { class: 'field', value: it.title || '', placeholder: 'Name der Vorlage' });
  const s = sheet(h('form', { class: 'edit-item', onsubmit: e => {
    e.preventDefault();
    const title = name.value.trim() || 'Vorlage';
    db.create('template', null, { title, icon: it.icon || null, data: { kind: it.type, node: snapshot(db.get(it.id)) } });
    s.close(); toast(`Vorlage „${title}“ gespeichert`);
  } }, h('p', { class: 'muted', style: { margin: '0 0 12px' } }, 'Inhalt wird übernommen, Häkchen werden zurückgesetzt.'), h('div', { class: 'edit-row' }, name), h('button', { class: 'btn primary', type: 'submit' }, 'Als Vorlage speichern')), { title: 'Vorlage speichern', cls: 'small' });
  setTimeout(() => { name.focus(); name.select(); }, 300);
}
export async function deleteTemplate(t) {
  if (await confirmSheet(`Vorlage „${t.title}“ löschen?`)) db.remove(t.id);
}

// ---------- sharing ----------
function api(path, opts = {}) {
  const c = sync.config();
  return fetch(c.url.replace(/\/+$/, '') + path, { ...opts, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + c.token, ...(opts.headers || {}) } });
}
export function shareLink(token) {
  const c = sync.config();
  return `${location.origin}${location.pathname}#/s/${token}~${encodeURIComponent(c.url.replace(/\/+$/, ''))}`;
}
export async function shareSheet(it) {
  const c = sync.config();
  if (!c.url || !c.token) { toast('Zum Teilen braucht es den Sync', { label: 'Einrichten', run: () => { location.hash = '#/settings'; } }); return; }
  let token = db.get(it.id)?.data.share;
  const body = h('div', { class: 'share' });
  const s = sheet(body, { title: 'Liste teilen', cls: 'small' });
  const attempt = async () => {
    body.replaceChildren(h('p', { class: 'muted' }, 'Link wird erstellt …'));
    try {
      await sync.syncNow();
      if (!token) {
        const r = await api('/api/share', { method: 'POST', body: JSON.stringify({ id: it.id }) });
        if (!r.ok) throw new Error(r.status === 401 ? 'Schlüssel abgelehnt' : 'Server antwortet mit ' + r.status);
        token = (await r.json()).token;
        db.update(it.id, x => { x.data.share = token; });
      }
      return true;
    } catch (e) {
      const offline = !navigator.onLine || e instanceof TypeError;
      body.replaceChildren(h('div', { class: 'share-error' },
        h('p', { class: 'muted' }, offline ? 'Keine Verbindung zum Sync-Server. Prüfe dein Netz und versuche es noch einmal.' : `Teilen hat nicht geklappt (${e.message}).`),
        h('button', { class: 'btn', onclick: async () => { if (await attempt()) showLink(); } }, icon('sync', 18), 'Erneut versuchen')));
      return false;
    }
  };
  if (await attempt()) showLink();
  function showLink() {
    const url = shareLink(token);
    const field = h('input', { class: 'field', value: url, readOnly: true, onclick: e => e.target.select() });
    body.replaceChildren(
      h('p', { class: 'muted' }, 'Jeder mit diesem Link kann die Liste sehen, abhaken und Artikel ergänzen. Änderungen landen direkt bei dir.'),
      field,
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn primary', onclick: async () => { if (navigator.share) navigator.share({ title: it.title || 'Einkaufsliste', url }).catch(() => {}); else { await navigator.clipboard.writeText(url); toast('Link kopiert'); } } }, icon(navigator.share ? 'share' : 'copy', 18), navigator.share ? 'Link senden' : 'Link kopieren'),
        navigator.share ? h('button', { class: 'btn', onclick: async () => { await navigator.clipboard.writeText(url); toast('Link kopiert'); } }, icon('copy', 18), 'Kopieren') : null),
      h('button', { class: 'btn ghost danger-text', onclick: async () => {
        await api('/api/share/' + token, { method: 'DELETE' }).catch(() => {});
        db.update(it.id, x => { delete x.data.share; });
        s.close(); toast('Link deaktiviert');
      } }, 'Teilen beenden'));
  }
}
