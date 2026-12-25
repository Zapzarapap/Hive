// Shared page chrome, navigation and item actions used by every view.
import { remindOf, whenText, isDue } from './reminders.js';
import * as db from './db.js';
import { whenText as calWhen } from './calendar/store.js';
import { h, icon, sheet, menu, toast, confirmSheet, fitSoon, TYPE_ICON, typeIcon, TYPE_NAME, GROUP_COLORS, COLOR_NAME, GROUP_SYMBOLS, symbolOf, glyph, relTime } from './ui.js';
import { CAT } from './categories.js';
import { archiveItem, unarchiveItem, waitingSheet, clearWaiting, waitBadge } from './hub.js';
import { nextStep, closeSheet } from './projects.js';
import { projectProgress, ring } from './features.js';
import { AREAS, areaOf, naturalArea, areaRoots } from './areas.js';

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
export const hrefFor = it => !it ? '#/' : it.type === 'group' ? `#/g/${it.id}` : it.type === 'board' && it.data?.main ? '#/a/notes' : `#/i/${it.id}`;
// the way up: parent group, else the item's area, else the overview
export const parentHref = it => it?.parent && db.get(it.parent) ? `#/g/${it.parent}` : !it || (it.type === 'board' && it.data?.main) ? '#/a/notes' : AREAS[naturalArea(it)].href;

export function displayTitle(it) {
  if (!it) return '';
  if (it.title?.trim()) return it.title.trim();
  if (it.type === 'note') {
    const line = (it.data.body || '').split('\n').find(l => l.trim());
    return line ? line.trim().slice(0, 80) : 'Neue Notiz';
  }
  return { list: 'Einkaufsliste', board: 'Quickies', group: 'Neue Gruppe' }[it.type] || 'Ohne Titel';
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
    return n ? `${n} ${n === 1 ? 'Quickie' : 'Quickies'}` : 'Leer';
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
// `tab`: the top page of a tab. On phones its large title shares one line with
// the actions; on desktop the title stands in the content (.area-head).
export function page({ back, title = '', actions = [], cls = '', tab = false }, ...content) {
  const compact = h('div', { class: 'topbar-title' }, title);
  const backBtn = back
    ? h('a', { class: 'back-btn', href: back.href, 'aria-label': 'Zurück', onclick: e => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); goBack(back.href); } }, icon('back', 22), h('span', { class: 'back-label' }, back.label))
    : tab ? h('h1', { class: 'tab-title' }, title) : h('span');
  const bar = h('header', { class: 'topbar' }, backBtn, compact, h('div', { class: 'topbar-actions' }, actions));
  const body = h('div', { class: 'page-body' }, content);
  const el = h('div', { class: 'page ' + (tab ? 'tab-page ' : '') + cls }, bar, body);
  return { el, bar, body, setTitle: t => { compact.textContent = t; } };
}

// Pages beside the tabs (settings, archive, review) lead back to the tab used last.
const TAB_HOME = { habits: ['#/habits', 'Habits'], cal: ['#/kalender', 'Kalender'], notes: ['#/a/notes', 'Notizen'], lists: ['#/a/lists', 'Einkaufslisten'], projects: ['#/a/projects', 'Projekte'], recipes: ['#/rezepte', 'Rezepte'] };
export function tabBack() {
  let key = null; try { key = localStorage.getItem('hive-tab'); } catch {}
  const [href, label] = TAB_HOME[key] || TAB_HOME.notes;
  return { href, label };
}

export function backFor(it) {
  const p = it?.parent && db.get(it.parent);
  if (p) return { href: hrefFor(p), label: displayTitle(p) };
  if (!it || (it.type === 'board' && it.data?.main)) return tabBack();
  const a = AREAS[naturalArea(it)];
  return { href: a.href, label: a.name };
}

export function crumbs(it) {
  // The back button already names the parent; crumbs only add value deeper down.
  const p = db.path(it.id);
  if (p.length < 2) return null;
  return h('nav', { class: 'crumbs' }, p.map((g, i) => [i ? h('span', { class: 'crumb-sep' }, '/') : null, h('a', { href: hrefFor(g) }, displayTitle(g))]));
}

export function iconBtn(name, label, onclick, cls = '') {
  return h('button', { class: 'icon-btn ' + cls, 'aria-label': label, title: label, onclick }, icon(name, 21));
}

// A large editable title. Saves debounced; Enter jumps to `onEnter`.
export function titleField(it, { placeholder, onEnter, cls = '' } = {}) {
  const ta = h('textarea', { class: 'title-input ' + cls, rows: 1, placeholder: placeholder || displayTitle({ ...it, title: '' }), value: it.title || '', spellcheck: false, enterKeyHint: 'next' });
  let t;
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; ta._fitW = ta.clientWidth; };
  ta.addEventListener('input', () => {
    fit();
    clearTimeout(t);
    t = setTimeout(() => db.update(it.id, { title: ta.value.replace(/\n/g, ' ') }), 250);
  });
  ta.addEventListener('blur', () => { clearTimeout(t); if ((db.get(it.id)?.title || '') !== ta.value) db.update(it.id, { title: ta.value }); });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.(); } });
  fitSoon(ta);
  new ResizeObserver(() => { if (ta._fitW !== ta.clientWidth) fitSoon(ta); }).observe(ta);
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
        ? h('span', { class: `row-icon g-${groupColor(it)}` }, glyph(it, 18))
        : h('span', { class: 'row-icon' }, icon(typeIcon(it), 18)),
      h('span', { class: 'row-main' },
        h('span', { class: 'row-title' }, it.type === 'group' ? prioBadge(it, 'in-row') : null, displayTitle(it)),
        h('span', { class: 'row-sub' }, remindBadge(it), calBadge(it), waitBadge(it, 'in-row'), preview(it))),
      meta));
  return el;
}

function remindBadge(it) {
  const r = remindOf(it.data);
  return r ? h('span', { class: 'remind-badge' + (isDue(r) ? ' due' : '') }, icon('bell', 12), whenText(r.at)) : null;
}

function calBadge(it) {
  const c = it.type === 'note' && it.data?.cal;
  return c ? h('span', { class: 'remind-badge' }, icon('cal', 12), calWhen({ ...c, kind: 'notiz' })) : null;
}

export function tile(g) {
  return h('a', { class: `tile g-${groupColor(g)}`, href: hrefFor(g), 'data-key': g.id },
    h('span', { class: 'tile-emoji' }, glyph(g, 22)),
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
  if (n) return h('span', { class: 'tile-next' }, icon('next', 12), n.p.text);
  const pr = projectProgress(g.id);
  return h('span', { class: 'tile-next none' }, pr.total && pr.pct >= 1 ? 'Alle Schritte erledigt' : 'Nächster Schritt fehlt');
}
function tileRing(g) {
  const pr = projectProgress(g.id);
  // a project without steps has no progress to show yet
  if (!pr.total) return null;
  return h('span', { class: 'tile-ring', title: `${Math.round(pr.pct * 100)} % erledigt` }, ring(pr.pct, 30, 3.5), h('span', {}, Math.round(pr.pct * 100)));
}

// ---------- creation ----------
const KINDS = {
  thought: { title: 'Quickie', desc: 'Nur eine Zeile, schnell notiert', icon: 'board' },
  note: { title: 'Notiz', desc: 'Titel und Text', icon: 'note' },
  checklist: { title: 'Checkliste', desc: 'Abhaken und wieder nutzen', icon: 'checklist' },
  list: { title: 'Einkaufsliste', desc: 'Sortiert sich von selbst', icon: 'cart' },
  project: { title: 'Projekt', desc: 'Schritte bis zum Ziel', icon: 'project' },
  group: { title: 'Gruppe', desc: 'Ordnet alles darunter', icon: 'folder' },
};

// What can be created where: the overview offers one of each area, an area
// only its own kinds, a project everything that belongs to a project.
export function kindsFor(parent, area) {
  const p = parent && db.get(parent);
  if (p?.data?.project) return ['note', 'checklist', 'list', 'group'];
  if (p) return AREAS[areaOf(p)].kinds;
  if (area && AREAS[area]?.kinds) return AREAS[area].kinds;
  return ['thought', 'note', 'checklist', 'list', 'project'];
}

export function createItem(type, parent, area) {
  if (type === 'thought') {
    if (location.hash === '#/a/notes') setTimeout(() => document.querySelector('.quick-input')?.focus(), 30);
    else { sessionStorage.setItem('focusQuick', '1'); go('#/a/notes'); }
    return null;
  }
  const props = {};
  // a project is a group that carries steps, status and a goal
  if (type === 'project') { type = 'group'; props.data = { project: true }; }
  // a checklist is a note whose points are reused again and again
  if (type === 'checklist') { type = 'note'; props.icon = 'checklist'; props.data = { body: '', points: [], checklist: true }; }
  if (type === 'group') {
    const used = new Set(db.all().filter(g => g.type === 'group').map(g => g.color));
    props.color = GROUP_COLORS.find(c => !used.has(c)) || GROUP_COLORS[Math.floor(Math.random() * GROUP_COLORS.length)];
    props.order = Date.now();
    if (!parent && !props.data?.project) props.area = AREAS[area]?.kinds ? area : 'notes';
  }
  const it = db.create(type, parent || null, props);
  sessionStorage.setItem('focusTitle', it.id);
  go(hrefFor(it));
  return it;
}

export function createSheet(parent, area) {
  const p = parent && db.get(parent);
  const kinds = kindsFor(parent, area);
  let s;
  s = sheet(h('div', {}, h('div', { class: 'create-grid' + (kinds.length < 4 ? ' few' : '') },
    kinds.map((t, i) => { const k = KINDS[t]; return h('button', { class: `create-card k-${t}`, style: { '--i': i }, onclick: () => { s.close(); createItem(t, parent, area); } },
      h('span', { class: 'create-icon' }, icon(k.icon, 22)),
      h('span', { class: 'create-title' }, t === 'group' && p ? 'Untergruppe' : k.title),
      h('span', { class: 'create-desc' }, k.desc)); }))),
  { title: p ? h('span', {}, 'Neu in ', h('b', {}, displayTitle(p))) : area && AREAS[area] ? h('span', {}, 'Neu in ', h('b', {}, AREAS[area].name)) : 'Neu anlegen', cls: 'create-sheet' });
}

// ---------- item actions ----------
function toggleChecklist(it) {
  const was = !!it.data?.checklist, icon0 = it.icon;
  const set = on => db.update(it.id, x => { x.data.checklist = on || undefined; x.icon = on ? (x.icon || 'checklist') : (x.icon === 'checklist' ? null : x.icon); });
  set(!was);
  toast(was ? 'Wieder eine normale Notiz' : 'Wird jetzt als Checkliste geführt', { label: 'Rückgängig', run: () => db.update(it.id, x => { x.data.checklist = was || undefined; x.icon = icon0; }) });
}

export function itemMenu(anchor, it, { onDeleted, extra = [] } = {}) {
  // the board behind the quickies is fixed: it can't be moved, archived or deleted
  if (it.type === 'board' && it.data?.main) return menu(anchor, [
    ...extra, extra.length ? '-' : null,
    { icon: 'pin', label: it.pinned ? 'Nicht mehr anheften' : 'Anheften', run: () => { db.update(it.id, { pinned: !it.pinned }); toast(it.pinned ? 'Nicht mehr angeheftet' : 'Angeheftet'); } },
    navigator.share
      ? { icon: 'share', label: 'Als Text teilen …', run: () => navigator.share({ title: displayTitle(it), text: toMarkdown(db.get(it.id)) }).catch(() => {}) }
      : { icon: 'copy', label: 'Als Text kopieren', run: async () => { await navigator.clipboard.writeText(toMarkdown(db.get(it.id))); toast('In die Zwischenablage kopiert'); } },
  ]);
  const proj = !!it.data?.project;
  menu(anchor, [
    // the three everyday actions side by side, the rest below
    { top: [
      { icon: 'pin', label: it.pinned ? 'Lösen' : 'Anheften', run: () => { db.update(it.id, { pinned: !it.pinned }); toast(it.pinned ? 'Nicht mehr angeheftet' : 'Angeheftet'); } },
      { icon: 'move', label: 'Verschieben', run: () => moveSheet(it) },
      navigator.share
        ? { icon: 'share', label: 'Teilen', run: () => navigator.share({ title: displayTitle(it), text: toMarkdown(db.get(it.id)) }).catch(() => {}) }
        : { icon: 'copy', label: 'Kopieren', run: async () => { await navigator.clipboard.writeText(toMarkdown(db.get(it.id))); toast('In die Zwischenablage kopiert'); } },
    ] },
    '-',
    ...extra, extra.length ? '-' : null,
    it.type === 'group' && { icon: 'palette', label: 'Symbol & Farbe …', run: () => appearanceSheet(it) },
    // a project shows status and priority on its page
    it.type === 'group' && !proj && { icon: 'flag', label: it.data?.prio ? `Priorität: ${PRIO[it.data.prio].label} …` : 'Priorität setzen …', run: () => prioMenu(anchor, it) },
    it.type === 'group' && { icon: 'project', label: proj ? 'In Gruppe umwandeln' : 'In Projekt umwandeln', run: () => { const was = !!it.data?.project; const set = v => db.update(it.id, x => { x.data ||= {}; x.data.project = v; }); set(!was); toast(was ? 'Wieder eine normale Gruppe' : 'Wird jetzt als Projekt geführt', { label: 'Rückgängig', run: () => set(was) }); } },
    it.type === 'note' && { icon: 'checklist', label: it.data?.checklist ? 'Keine Checkliste mehr' : 'Als Checkliste führen', run: () => toggleChecklist(it) },
    { icon: 'wait', label: it.data?.waiting ? `Wartet auf ${it.data.waiting.who || '…'} …` : 'Wartet auf …', run: () => waitingSheet(it) },
    '-',
    // notes are deleted, not archived; closing a project archives it
    it.archived ? { icon: 'restore', label: 'Aus dem Archiv holen', run: () => unarchiveItem(it) } : it.type === 'note' ? null : proj ? { icon: 'archive', label: 'Projekt abschließen …', run: () => closeSheet(it, onDeleted) } : { icon: 'archive', label: 'Archivieren', run: () => archiveItem(it) },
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

// Moving stays inside the item's area. Notes and lists may also go into a
// project, where they belong to that project.
export function moveSheet(it) {
  const isProj = it.type === 'group' && it.data?.project;
  const own = it.type === 'group' && !isProj ? areaOf(it) : naturalArea(it);
  const targets = it.type === 'group' ? [own] : own === 'projects' ? ['projects'] : [own, 'projects'];
  const blocked = new Set([it.id]);
  const groups = db.active().filter(g => g.type === 'group');
  const mark = id => groups.filter(g => g.parent === id).forEach(g => { blocked.add(g.id); mark(g.id); });
  if (it.type === 'group') mark(it.id);
  // groups take groups, projects only take what belongs to a project
  const accepts = g => it.type !== 'group' || !g.data?.project;
  const list = h('div', { class: 'move-list' });
  const pick = target => {
    const cur = db.get(it.id);
    const from = cur?.parent || null, fromArea = cur?.area;
    if (target === (cur?.parent || null)) { s.close(); return; }
    db.update(it.id, x => { x.parent = target; if (!target && x.type === 'group' && !x.data?.project) x.area = own; });
    s.close();
    toast(`Verschoben nach „${target ? displayTitle(db.get(target)) : AREAS[own].name}“`, { label: 'Rückgängig', run: () => db.update(it.id, x => { x.parent = from; x.area = fromArea; }) });
  };
  targets.forEach(area => {
    list.append(h('div', { class: 'move-area' }, AREAS[area].name));
    if (area === own) list.append(h('button', { class: 'move-row' + (!it.parent ? ' current' : ''), onclick: () => pick(null) }, h('span', { class: 'row-icon' }, icon(AREAS[area].icon, 17)), h('span', {}, 'Oberste Ebene')));
    const walk = (nodes, depth) => nodes.filter(g => g.type === 'group' && !blocked.has(g.id)).forEach(g => {
      if (accepts(g)) list.append(h('button', { class: 'move-row' + (it.parent === g.id ? ' current' : ''), style: { paddingLeft: 14 + depth * 22 + 'px' }, onclick: () => pick(g.id) },
        h('span', { class: `row-icon g-${groupColor(g)}` }, glyph(g, 16)), h('span', {}, displayTitle(g))));
      walk(db.children(g.id), depth + 1);
    });
    walk(areaRoots(area), 0);
  });
  const s = sheet(list, { title: `„${displayTitle(it)}“ verschieben` });
}

export function appearanceSheet(g) {
  let cur = db.get(g.id);
  const preview = h('div', { class: `appear-preview g-${groupColor(cur)}` }, h('span', { class: 'tile-emoji' }, glyph(cur, 22)), h('span', {}, displayTitle(cur)));
  const refresh = () => { cur = db.get(g.id); preview.className = `appear-preview g-${groupColor(cur)}`; preview.firstChild.replaceChildren(glyph(cur, 22)); colors.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c === groupColor(cur))); emojis.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.e === (symbolOf(cur) || ''))); };
  const colors = h('div', { class: 'swatches' }, GROUP_COLORS.map(c => h('button', { class: `swatch g-${c}`, 'data-c': c, 'aria-label': COLOR_NAME[c], title: COLOR_NAME[c], onclick: () => { db.update(g.id, { color: c }); refresh(); } })));
  const emojis = h('div', { class: 'emoji-grid' },
    h('button', { class: 'emoji-btn none', 'data-e': '', 'aria-label': 'Standard', onclick: () => { db.update(g.id, { icon: null }); refresh(); } }, icon(cur.data?.project ? 'project' : 'folder', 20)),
    GROUP_SYMBOLS.map((e, i) => h('button', { class: 'emoji-btn', 'data-e': e, 'aria-label': 'Symbol ' + (i + 1), onclick: () => { db.update(g.id, { icon: e }); refresh(); } }, icon(e, 20))));
  sheet(h('div', { class: 'appear' }, preview, h('div', { class: 'label' }, 'Farbe'), colors, h('div', { class: 'label' }, 'Symbol'), emojis), { title: 'Symbol & Farbe' });
  refresh();
}

// ---------- markdown ----------
export function toMarkdown(it, depth = 1) {
  if (!it) return '';
  const hd = '#'.repeat(Math.min(depth, 6)) + ' ';
  const out = [hd + displayTitle(it), ''];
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
