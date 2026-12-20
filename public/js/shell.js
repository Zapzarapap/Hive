// Shared page chrome, navigation and item actions used by every view.
import * as db from './db.js';
import { h, icon, sheet, menu, toast, confirmSheet, TYPE_ICON, TYPE_NAME, GROUP_COLORS, COLOR_NAME, GROUP_EMOJI, relTime } from './ui.js';
import { CAT } from './categories.js';
import { archiveItem, unarchiveItem, waitingSheet, clearWaiting, waitBadge } from './hub.js';
import { nextStep, statusOf, STATUS, statusMenu, closeSheet } from './projects.js';
import { allTemplates, instantiate, saveAsTemplate, deleteTemplate, projectProgress, ring } from './features.js';

export function go(hash, { replace = false } = {}) {
  if (replace) location.replace(hash); else location.hash = hash;
}
// Back links step back through history when the page we came from is the
// parent, so the browser's own back/forward buttons don't loop.
const navStack = [location.hash || '#/'];
addEventListener('hashchange', () => { const cur = location.hash || '#/'; if (navStack[navStack.length - 2] === cur) navStack.pop(); else navStack.push(cur); });
export function goBack(href) {
  if (navStack.length > 1 && navStack[navStack.length - 2] === href) history.back(); else go(href);
}
export const hrefFor = it => !it ? '#/' : it.type === 'group' ? `#/g/${it.id}` : `#/i/${it.id}`;
export const parentHref = it => it?.parent && db.get(it.parent) ? `#/g/${it.parent}` : '#/';

export function displayTitle(it) {
  if (!it) return '';
  if (it.title?.trim()) return it.title.trim();
  if (it.type === 'note') {
    const line = (it.data.body || '').split('\n').find(l => l.trim());
    return line ? line.trim().slice(0, 80) : 'Neue Notiz';
  }
  return { list: 'Einkaufsliste', board: 'Braindump', group: 'Neue Gruppe' }[it.type] || 'Ohne Titel';
}

export function preview(it) {
  if (it.type === 'note') {
    const lines = (it.data.body || '').split('\n').map(l => l.trim()).filter(Boolean);
    if (!it.title?.trim()) lines.shift();
    const pts = it.data.points || [];
    const done = pts.filter(p => p.done).length;
    const ptxt = pts.length ? `${done}/${pts.length} ${pts.length === 1 ? 'Punkt' : 'Punkte'}` : '';
    return [ptxt, lines[0]?.replace(/\[\[([^\]]+)\]\]/g, '$1') || (!pts.length ? 'Leer' : '')].filter(Boolean).join(' · ');
  }
  if (it.type === 'list') {
    const items = it.data.items || [];
    const open = items.filter(i => !i.done).length, done = items.length - open;
    if (!items.length) return 'Leer';
    if (!open) return 'Alles erledigt';
    return `${open} offen` + (done ? ` · ${done} im Wagen` : '');
  }
  if (it.type === 'board') {
    const n = (it.data.cards || []).length;
    return n ? `${n} ${n === 1 ? 'Gedanke' : 'Gedanken'}` : 'Leer';
  }
  if (it.type === 'group') {
    const kids = db.children(it.id);
    const pr = kids.filter(k => k.type === 'group' && k.data?.project).length;
    const g = kids.filter(k => k.type === 'group').length - pr, e = kids.length - g - pr;
    return [e && `${e} ${e === 1 ? 'Eintrag' : 'Einträge'}`, pr && `${pr} ${pr === 1 ? 'Projekt' : 'Projekte'}`, g && `${g} ${g === 1 ? 'Gruppe' : 'Gruppen'}`].filter(Boolean).join(' · ') || 'Leer';
  }
  return '';
}

export function groupColor(it) { return it?.color || 'stone'; }

// ---------- page chrome ----------
export function page({ back, title = '', actions = [], cls = '' }, ...content) {
  const compact = h('div', { class: 'topbar-title' }, title);
  const backBtn = back
    ? h('a', { class: 'back-btn', href: back.href, 'aria-label': 'Zurück', onclick: e => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); goBack(back.href); } }, icon('back', 22), h('span', { class: 'back-label' }, back.label))
    : h('span');
  const bar = h('header', { class: 'topbar' }, backBtn, compact, h('div', { class: 'topbar-actions' }, actions));
  const body = h('div', { class: 'page-body' }, content);
  const el = h('div', { class: 'page ' + cls }, bar, body);
  return { el, bar, body, setTitle: t => { compact.textContent = t; } };
}

export function backFor(it) {
  const p = it?.parent && db.get(it.parent);
  return { href: p ? hrefFor(p) : '#/', label: p ? displayTitle(p) : 'Übersicht' };
}

export function crumbs(it) {
  // The back button already names the parent; crumbs only add value deeper down.
  const p = db.path(it.id);
  if (p.length < 2) return null;
  return h('nav', { class: 'crumbs' }, p.map((g, i) => [i ? h('span', { class: 'crumb-sep' }, '/') : null, h('a', { href: hrefFor(g) }, g.icon ? g.icon + ' ' : '', displayTitle(g))]));
}

export function iconBtn(name, label, onclick, cls = '') {
  return h('button', { class: 'icon-btn ' + cls, 'aria-label': label, title: label, onclick }, icon(name, 21));
}

// A large editable title. Saves debounced; Enter jumps to `onEnter`.
export function titleField(it, { placeholder, onEnter, cls = '' } = {}) {
  const ta = h('textarea', { class: 'title-input ' + cls, rows: 1, placeholder: placeholder || displayTitle({ ...it, title: '' }), value: it.title || '', spellcheck: false, enterKeyHint: 'next' });
  let t;
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  ta.addEventListener('input', () => {
    fit();
    clearTimeout(t);
    t = setTimeout(() => db.update(it.id, { title: ta.value.replace(/\n/g, ' ') }), 250);
  });
  ta.addEventListener('blur', () => { clearTimeout(t); if ((db.get(it.id)?.title || '') !== ta.value) db.update(it.id, { title: ta.value }); });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.(); } });
  requestAnimationFrame(fit);
  new ResizeObserver(fit).observe(ta);
  ta.sync = v => { if (document.activeElement !== ta && ta.value !== (v || '')) { ta.value = v || ''; fit(); } };
  return ta;
}

// ---------- rows & tiles ----------
export function row(it, { time = false } = {}) {
  // Time only where recency is the point ("Zuletzt bearbeitet"); elsewhere it is noise.
  const meta = it.pinned || time ? h('span', { class: 'row-meta' }, it.pinned ? icon('pin', 14, 'row-pin') : null, time ? h('span', {}, relTime(it.updated)) : null) : null;
  const el = h('a', { class: `row t-${it.type}`, href: hrefFor(it), 'data-key': it.id },
    h('div', { class: 'swipe-bg archive' }, icon('archive', 20), h('span', {}, 'Archiv')),
    h('div', { class: 'swipe-inner' },
      it.type === 'group'
        ? h('span', { class: `row-icon g-${groupColor(it)}` }, it.icon || icon(it.data?.project ? 'project' : 'folder', 18))
        : h('span', { class: 'row-icon' }, icon(TYPE_ICON[it.type], 18)),
      h('span', { class: 'row-main' },
        h('span', { class: 'row-title' }, it.type === 'group' ? prioBadge(it, 'in-row') : null, displayTitle(it)),
        h('span', { class: 'row-sub' }, waitBadge(it, 'in-row'), preview(it))),
      meta));
  return el;
}

export function tile(g) {
  return h('a', { class: `tile g-${groupColor(g)}`, href: hrefFor(g), 'data-key': g.id },
    h('span', { class: 'tile-emoji' }, g.icon || icon(g.data?.project ? 'project' : 'folder', 22)),
    h('span', { class: 'tile-title' }, displayTitle(g)),
    h('span', { class: 'tile-sub' }, prioBadge(g, 'in-tile'), waitBadge(g, 'in-tile'), g.data?.project ? tileNext(g) : preview(g)),
    g.data?.project ? tileRing(g) : g.pinned ? icon('pin', 13, 'tile-pin') : null);
}

export const PRIO = { 1: { label: 'Hoch', short: 'P1' }, 2: { label: 'Mittel', short: 'P2' }, 3: { label: 'Niedrig', short: 'P3' } };
export function prioMenu(anchor, it) {
  const cur = db.get(it.id)?.data?.prio || null;
  const set = p => { db.update(it.id, x => { x.data ||= {}; x.data.prio = p; }); toast(p ? `Priorität ${PRIO[p].label}` : 'Keine Priorität', { label: 'Rückgängig', run: () => db.update(it.id, x => { x.data.prio = cur; }) }); };
  menu(anchor, [
    ...[1, 2, 3].map(p => ({ prio: p, label: PRIO[p].label, active: cur === p, run: () => set(p) })),
    '-',
    { icon: 'x', label: 'Keine Priorität', active: !cur, run: () => set(null) },
  ]);
}
export function prioBadge(g, cls = '') {
  const p = g.data?.prio;
  return p ? h('span', { class: `prio prio-${p} ${cls}`, title: `Priorität ${PRIO[p].label}` }, PRIO[p].short) : null;
}

function tileNext(g) {
  const n = nextStep(g);
  return n ? h('span', { class: 'tile-next' }, icon('next', 12), n.p.text) : h('span', { class: 'tile-next none' }, 'Nächster Schritt fehlt');
}
function tileRing(g) {
  const pr = projectProgress(g.id);
  return h('span', { class: 'tile-ring', title: `${Math.round(pr.pct * 100)} % erledigt` }, ring(pr.pct, 30, 3.5), h('span', {}, Math.round(pr.pct * 100)));
}

// ---------- creation ----------
const KINDS = [
  { type: 'note', title: 'Notiz', desc: 'Text und Punkte', icon: 'note' },
  { type: 'list', title: 'Einkaufsliste', desc: 'Sortiert sich von selbst', icon: 'cart' },
  { type: 'board', title: 'Braindump', desc: 'Pinnwand oder Liste', icon: 'board' },
  { type: 'project', title: 'Projekt', desc: 'Schritte bis zum Ziel', icon: 'project' },
  { type: 'group', title: 'Gruppe', desc: 'Ordnet alles darunter', icon: 'folder' },
];

export function createItem(type, parent) {
  const props = {};
  // a project is a group that carries steps, status and a goal
  if (type === 'project') { type = 'group'; props.data = { project: true }; }
  if (type === 'group') {
    const used = new Set(db.all().filter(g => g.type === 'group').map(g => g.color));
    props.color = GROUP_COLORS.find(c => !used.has(c)) || GROUP_COLORS[Math.floor(Math.random() * GROUP_COLORS.length)];
    props.order = Date.now();
  }
  const it = db.create(type, parent || null, props);
  sessionStorage.setItem('focusTitle', it.id);
  go(hrefFor(it));
  return it;
}

export function createSheet(parent) {
  const p = parent && db.get(parent);
  let s;
  s = sheet(h('div', {}, h('div', { class: 'create-grid' },
    KINDS.map((k, i) => h('button', { class: `create-card k-${k.type}`, style: { '--i': i }, onclick: () => { s.close(); createItem(k.type, parent); } },
      h('span', { class: 'create-icon' }, icon(k.icon, 22)),
      h('span', { class: 'create-title' }, k.title),
      h('span', { class: 'create-desc' }, k.desc)))),
  templateStrip(parent, () => s.close())),
  { title: p ? h('span', {}, 'Neu in ', h('b', {}, displayTitle(p))) : 'Neu anlegen', cls: 'create-sheet' });
}

function templateStrip(parent, close) {
  const ts = allTemplates();
  return h('div', { class: 'tpl' },
    h('div', { class: 'label' }, 'Aus Vorlage'),
    h('div', { class: 'tpl-list' }, ts.map(t => h('div', { class: 'tpl-item' },
      h('button', { class: 'tpl-btn', onclick: () => { close(); const it = instantiate(t.make(), parent); go(hrefFor(it)); toast(`„${t.title}“ angelegt`); } },
        h('span', { class: 'tpl-emoji' }, t.icon || icon(TYPE_ICON[t.kind] || 'template', 18)),
        h('span', { class: 'tpl-text' }, h('span', { class: 'tpl-title' }, t.title), h('span', { class: 'tpl-desc' }, t.desc))),
      !t.builtin && h('button', { class: 'icon-btn tpl-del', 'aria-label': 'Vorlage löschen', onclick: () => { close(); deleteTemplate(t); } }, icon('trash', 16))))));
}

// ---------- item actions ----------
export function itemMenu(anchor, it, { onDeleted, extra = [] } = {}) {
  menu(anchor, [
    ...extra, extra.length ? '-' : null,
    { icon: 'pin', label: it.pinned ? 'Nicht mehr anheften' : 'Anheften', run: () => { db.update(it.id, { pinned: !it.pinned }); toast(it.pinned ? 'Nicht mehr angeheftet' : 'Angeheftet'); } },
    { icon: 'move', label: 'Verschieben …', run: () => moveSheet(it) },
    it.type === 'group' && { icon: 'palette', label: 'Symbol & Farbe …', run: () => appearanceSheet(it) },
    it.type === 'group' && { icon: 'flag', label: it.data?.prio ? `Priorität: ${PRIO[it.data.prio].label} …` : 'Priorität setzen …', run: () => prioMenu(anchor, it) },
    it.data?.project && { icon: STATUS[statusOf(it)].icon, label: `Status: ${STATUS[statusOf(it)].label} …`, run: () => statusMenu(anchor, it) },
    it.data?.project && !it.archived && { icon: 'archive', label: 'Projekt abschließen …', run: () => closeSheet(it, onDeleted) },
    it.type === 'group' && { icon: 'project', label: it.data?.project ? 'Kein Projekt mehr' : 'Als Projekt führen', run: () => { const was = !!it.data?.project; const set = v => db.update(it.id, x => { x.data ||= {}; x.data.project = v; }); set(!was); toast(was ? 'Wieder eine normale Gruppe' : 'Wird jetzt als Projekt geführt', { label: 'Rückgängig', run: () => set(was) }); } },
    { icon: 'wait', label: it.data?.waiting ? `Wartet auf ${it.data.waiting.who || '…'} …` : 'Wartet auf …', run: () => waitingSheet(it) },
    { icon: 'template', label: 'Als Vorlage speichern …', run: () => saveAsTemplate(it) },
    navigator.share
      ? { icon: 'share', label: 'Als Text teilen …', run: () => navigator.share({ title: displayTitle(it), text: toMarkdown(db.get(it.id)) }).catch(() => {}) }
      : { icon: 'copy', label: 'Als Text kopieren', run: async () => { await navigator.clipboard.writeText(toMarkdown(db.get(it.id))); toast('In die Zwischenablage kopiert'); } },
    '-',
    it.archived ? { icon: 'restore', label: 'Aus dem Archiv holen', run: () => unarchiveItem(it) } : { icon: 'archive', label: 'Archivieren', run: () => archiveItem(it) },
    { icon: 'trash', label: 'Löschen', danger: true, run: () => deleteItem(it, onDeleted) },
  ]);
}

export async function deleteItem(it, after) {
  const kids = it.type === 'group' ? db.children(it.id).length : 0;
  if (kids && !(await confirmSheet(`„${displayTitle(it)}“ und alles darin löschen?`))) return;
  const ids = db.remove(it.id);
  toast(`${TYPE_NAME[it.type]} gelöscht`, { label: 'Rückgängig', run: () => db.restore(ids) });
  after?.();
}

export function moveSheet(it) {
  const groups = db.active().filter(g => g.type === 'group');
  const blocked = new Set([it.id]);
  const mark = id => groups.filter(g => g.parent === id).forEach(g => { blocked.add(g.id); mark(g.id); });
  if (it.type === 'group') mark(it.id);
  const list = h('div', { class: 'move-list' });
  const pick = target => {
    const from = db.get(it.id)?.parent || null;
    db.move(it.id, target); s.close();
    toast(`Verschoben nach „${target ? displayTitle(db.get(target)) : 'Übersicht'}“`, { label: 'Rückgängig', run: () => db.move(it.id, from) });
  };
  list.append(h('button', { class: 'move-row' + (!it.parent ? ' current' : ''), onclick: () => pick(null) }, h('span', { class: 'row-icon' }, icon('home', 17)), h('span', {}, 'Übersicht (ohne Gruppe)')));
  const walk = (pid, depth) => groups.filter(g => (g.parent || null) === pid).sort(db.sortItems).forEach(g => {
    if (blocked.has(g.id)) return;
    list.append(h('button', { class: 'move-row' + (it.parent === g.id ? ' current' : ''), style: { paddingLeft: 14 + depth * 22 + 'px' }, onclick: () => pick(g.id) },
      h('span', { class: `row-icon g-${groupColor(g)}` }, g.icon || icon(g.data?.project ? 'project' : 'folder', 16)), h('span', {}, displayTitle(g))));
    walk(g.id, depth + 1);
  });
  walk(null, 0);
  const s = sheet(list, { title: `„${displayTitle(it)}“ verschieben` });
}

export function appearanceSheet(g) {
  let cur = db.get(g.id);
  const preview = h('div', { class: `appear-preview g-${groupColor(cur)}` }, h('span', { class: 'tile-emoji' }, cur.icon || icon('folder', 22)), h('span', {}, displayTitle(cur)));
  const refresh = () => { cur = db.get(g.id); preview.className = `appear-preview g-${groupColor(cur)}`; preview.firstChild.replaceChildren(cur.icon || icon('folder', 22)); colors.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c === groupColor(cur))); emojis.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.e === (cur.icon || ''))); };
  const colors = h('div', { class: 'swatches' }, GROUP_COLORS.map(c => h('button', { class: `swatch g-${c}`, 'data-c': c, 'aria-label': COLOR_NAME[c], title: COLOR_NAME[c], onclick: () => { db.update(g.id, { color: c }); refresh(); } })));
  const emojis = h('div', { class: 'emoji-grid' },
    h('button', { class: 'emoji-btn none', 'data-e': '', onclick: () => { db.update(g.id, { icon: null }); refresh(); } }, icon('folder', 18)),
    GROUP_EMOJI.map(e => h('button', { class: 'emoji-btn', 'data-e': e, onclick: () => { db.update(g.id, { icon: e }); refresh(); } }, e)));
  const custom = h('input', { class: 'field emoji-custom', placeholder: 'Eigenes Emoji', maxLength: 8, oninput: e => { const v = [...new Intl.Segmenter().segment(e.target.value)].map(s => s.segment).pop(); if (v && /\p{Extended_Pictographic}/u.test(v)) { db.update(g.id, { icon: v }); refresh(); } } });
  sheet(h('div', { class: 'appear' }, preview, h('div', { class: 'label' }, 'Farbe'), colors, h('div', { class: 'label' }, 'Symbol'), emojis, custom), { title: 'Symbol & Farbe' });
  refresh();
}

// ---------- markdown ----------
export function toMarkdown(it, depth = 1) {
  if (!it) return '';
  const hd = '#'.repeat(Math.min(depth, 6)) + ' ';
  const out = [hd + (it.type === 'group' && it.icon ? it.icon + ' ' : '') + displayTitle(it), ''];
  if (it.type === 'note') {
    if (it.data.body?.trim()) out.push(it.data.body.trim(), '');
    (it.data.points || []).forEach(p => out.push(`${'  '.repeat(p.level || 0)}- [${p.done ? 'x' : ' '}] ${p.text}`));
  } else if (it.type === 'list') {
    const items = [...(it.data.items || [])].sort((a, b) => (CAT[a.cat]?.index ?? 99) - (CAT[b.cat]?.index ?? 99));
    let last;
    items.forEach(i => { if (i.cat !== last) { out.push('', `**${CAT[i.cat]?.name || 'Sonstiges'}**`); last = i.cat; } out.push(`- [${i.done ? 'x' : ' '}] ${i.qty ? i.qty + ' ' : ''}${i.name}`); });
  } else if (it.type === 'board') {
    (it.data.cards || []).forEach(c => out.push(`- ${c.text.replace(/\n/g, ' ')}`));
  } else if (it.type === 'group') {
    db.children(it.id).forEach(c => out.push(toMarkdown(c, depth + 1)));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

export function takeFocusFlag(id) {
  if (sessionStorage.getItem('focusTitle') === id) { sessionStorage.removeItem('focusTitle'); return true; }
  return false;
}
