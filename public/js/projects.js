// Projects that carry themselves forward: a next step, a status, steps at a
// glance, a goal and a proper closing.
import * as db from './db.js';
import { h, icon, sheet, toast, menu, fill, haptic, popCheck, checkMark, flipSnapshot, flipPlay, autogrow } from './ui.js';
import { displayTitle, hrefFor, prioBadge } from './shell.js';
import { todayStr, projectProgress, realSteps, isHeading, ring, euro, parseNum } from './features.js';
import { archiveItem } from './hub.js';

export const STATUS = {
  active: { label: 'Aktiv', icon: 'play' },
  paused: { label: 'Pausiert', icon: 'pause' },
  someday: { label: 'Irgendwann', icon: 'moon' },
};
export const statusOf = g => (g?.data?.status in STATUS ? g.data.status : 'active');
export const isProject = g => g?.type === 'group' && !!g.data?.project;

export function activeProjects() {
  return db.active().filter(g => isProject(g) && statusOf(g) === 'active').sort(byPrio);
}
export function restingProjects() {
  return db.active().filter(g => isProject(g) && statusOf(g) !== 'active').sort(byPrio);
}
export function byPrio(a, b) { return (a.data?.prio || 9) - (b.data?.prio || 9) || (a.order ?? 0) - (b.order ?? 0); }

// nearest project at or above an item
export function projectOf(id) {
  let cur = db.get(id);
  const seen = new Set();
  while (cur && !seen.has(cur.id)) { if (isProject(cur)) return cur; seen.add(cur.id); cur = cur.parent ? db.get(cur.parent) : null; }
  return null;
}

// notes of a project in display order (archived content left out)
export function projectNotes(gid) {
  const out = [];
  // stable order: notes by creation, so steps don't jump around while editing
  const walk = pid => db.children(pid).sort((a, b) => (a.type === 'group') - (b.type === 'group') || a.created - b.created).forEach(c => { if (c.type === 'note') out.push(c); else if (c.type === 'group') walk(c.id); });
  walk(gid);
  return out;
}
export function openSteps(gid) {
  return projectNotes(gid).flatMap(note => realSteps(note.data.points || []).filter(p => !p.done).map(p => ({ note, p })));
}

// The project's next step: the one picked explicitly, otherwise simply the
// first open step, so a project with steps never shows "fehlt".
export function nextStep(g) {
  const n = g?.data?.next;
  const note = n && db.get(n.note);
  const pts = note?.data.points || [], i = pts.findIndex(x => x.id === n?.point), p = pts[i];
  if (p && !p.done && !db.isArchived(note.id)) {
    if (!isHeading(pts, i)) return { note, p };
    // picked before it got sub-steps: the first open one below it
    const lvl = p.level || 0, end = pts.findIndex((x, k) => k > i && x.text?.trim() && (x.level || 0) <= lvl);
    const sub = realSteps(pts.slice(i + 1, end < 0 ? undefined : end)).find(x => !x.done);
    if (sub) return { note, p: sub };
  }
  return g ? openSteps(g.id)[0] || null : null;
}
export function setNext(gid, noteId, pid, { quiet = false } = {}) {
  const before = db.get(gid)?.data.next || null;
  db.update(gid, g => { g.data.next = noteId ? { note: noteId, point: pid } : null; });
  if (!quiet) toast(noteId ? 'Als nächster Schritt gesetzt' : 'Nächster Schritt entfernt', { label: 'Rückgängig', run: () => db.update(gid, g => { g.data.next = before; }) });
}

// Called after a point was checked off anywhere in the app. If it was the
// project's next step, the following open step takes its place right away.
// `undo` (optional) reverts the check itself, for places where the done step
// disappears from view.
export function onPointDone(noteId, pid, { undo } = {}) {
  const g = projectOf(noteId);
  const plain = () => { if (undo) toast('Schritt erledigt', { label: 'Rückgängig', run: undo }); };
  if (!g) return plain();
  if (g.data.next?.point !== pid) {
    const nx = nextStep(g);
    if (g.data.next && nx?.p.id === g.data.next.point) return plain();
    // only when the checked step was the first open one does the next one change
    if (nx) {
      const notes = projectNotes(g.id).map(n => n.id);
      const ni = notes.indexOf(noteId), xi = notes.indexOf(nx.note.id);
      const pts = nx.note.data.points || [];
      const wasFirst = ni < xi || (ni === xi && pts.findIndex(p => p.id === pid) < pts.findIndex(p => p.id === nx.p.id));
      if (!wasFirst) return plain();
    }
    // no explicit pick: the first open step simply moves up
    if (nx) toast(`Weiter mit „${nx.p.text.slice(0, 40)}“`, undo ? { label: 'Rückgängig', run: undo } : { label: 'Ändern', run: () => pickNextSheet(g.id) });
    else toast(`Alle Schritte in „${displayTitle(g)}“ erledigt`, undo && { label: 'Rückgängig', run: undo });
    return;
  }
  const before = g.data.next;
  const rest = openSteps(g.id);
  const note = db.get(noteId);
  const pts = note?.data.points || [];
  const i = pts.findIndex(p => p.id === pid);
  const following = realSteps(pts.slice(i + 1)).find(p => !p.done) || rest[0]?.p;
  const fNote = following && (pts.includes(following) ? note : rest.find(r => r.p === following)?.note);
  db.update(g.id, x => { x.data.next = following ? { note: fNote.id, point: following.id } : null; });
  const revert = undo && { label: 'Rückgängig', run: () => { db.update(g.id, x => { x.data.next = before; }); undo(); } };
  if (following) toast(`Weiter mit „${following.text.slice(0, 40)}“`, revert || { label: 'Ändern', run: () => pickNextSheet(g.id) });
  else toast(`Alle Schritte in „${displayTitle(g)}“ erledigt`, revert);
}

export function pickNextSheet(gid) {
  const g = db.get(gid); if (!g) return;
  const steps = openSteps(gid);
  const curPid = nextStep(g)?.p.id;
  const input = h('input', { class: 'field', placeholder: 'Neuer Schritt …', enterKeyHint: 'done' });
  const s = sheet(h('div', { class: 'pick-next' },
    steps.length ? h('div', { class: 'pick-list' }, steps.map(({ note, p }) => h('button', { class: 'pick-row' + (curPid === p.id ? ' on' : ''), onclick: () => { setNext(gid, note.id, p.id); s.close(); } },
      icon('next', 16), h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, p.text), h('span', { class: 'row-sub' }, displayTitle(note)))))) : null,
    h('form', { class: 'pick-add', onsubmit: e => { e.preventDefault(); const t = input.value.trim(); if (!t) return; const r = addStep(gid, t); setNext(gid, r.note.id, r.p.id); s.close(); } }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Setzen'))),
  { title: `Nächster Schritt · ${displayTitle(g)}` });
  if (!steps.length) setTimeout(() => input.focus(), 60);
}

// The note that holds steps typed into the project's step card. Without own
// text it is shown only through that card, not as a second entry.
export const isStepsNote = n => n?.type === 'note' && n.title === 'Schritte' && !n.data.body?.trim() && isProject(db.get(n.parent));
// Where a point comes from, outside its project: the steps note says nothing
// on its own ("Schritte"), so it is named after its project.
export const pointHome = n => isStepsNote(n) ? db.get(n.parent) : n;
export const pointSource = n => displayTitle(pointHome(n));
// New steps go into the project's "Schritte" note (created on demand).
export function addStep(gid, text) {
  let note = db.children(gid).find(c => c.type === 'note' && c.title === 'Schritte');
  note ||= db.create('note', gid, { title: 'Schritte' });
  const p = { id: db.uid(), text, done: false, level: 0 };
  db.update(note.id, n => { n.data.points = [...(n.data.points || []), p]; });
  return { note: db.get(note.id), p };
}
export function setPoint(noteId, pid, fn) {
  db.update(noteId, n => { const p = (n.data.points || []).find(x => x.id === pid); if (p) fn(p); });
}
export function checkPoint(noteId, pid, done, opts) {
  setPoint(noteId, pid, p => { p.done = done; p.doneDay = done ? todayStr() : null; });
  if (done) onPointDone(noteId, pid, opts);
}

export function statusMenu(anchor, g) {
  const cur = statusOf(db.get(g.id));
  menu(anchor, Object.entries(STATUS).map(([k, v]) => ({ icon: v.icon, label: v.label, active: cur === k, run: () => {
    db.update(g.id, x => { x.data.status = k; });
    toast(k === 'active' ? 'Wieder aktiv' : k === 'paused' ? 'Pausiert' : 'Für irgendwann geparkt', { label: 'Rückgängig', run: () => db.update(g.id, x => { x.data.status = cur; }) });
  } })));
}

// ---------- the "Schritte" card on a project page ----------
// The headings above a step, outermost first, each with its sub-steps counted.
function headingsOf(pts, p) {
  const at = pts.indexOf(p), out = [];
  let lvl = p.level || 0;
  for (let i = at - 1; i >= 0 && lvl > 0; i--) {
    const l = pts[i].level || 0;
    if (l >= lvl || !pts[i].text?.trim()) continue;
    lvl = l;
    const end = pts.findIndex((x, k) => k > i && x.text?.trim() && (x.level || 0) <= l);
    const subs = realSteps(pts.slice(i + 1, end < 0 ? undefined : end));
    out.unshift({ p: pts[i], done: subs.filter(x => x.done).length, total: subs.length });
  }
  return out.map((x, depth) => ({ ...x, depth }));
}
export function stepsSection(gid) {
  const list = h('div', { class: 'steps-list' });
  const input = h('input', { class: 'steps-input', placeholder: 'Schritt hinzufügen …', enterKeyHint: 'done' });
  const foot = h('div', { class: 'steps-foot' });
  const el = h('section', { class: 'home-sec steps' },
    h('div', { class: 'steps-head' }, h('h2', { class: 'section-label' }, 'Schritte'), foot),
    h('div', { class: 'steps-card' }, list,
      h('form', { class: 'steps-add', onsubmit: e => {
        e.preventDefault(); const t = input.value.trim(); if (!t) return;
        addStep(gid, t);
        input.value = ''; refresh(true);
      } }, h('span', { class: 'add-plus' }, icon('plus', 17)), input)));
  function refresh(animate) {
    const g = db.get(gid); if (!g) return;
    const notes = projectNotes(gid);
    const nxPid = nextStep(g)?.p.id;
    const total = notes.reduce((n, x) => n + realSteps(x.data.points || []).length, 0);
    const open = openSteps(gid);
    foot.textContent = total ? `${total - open.length} von ${total} erledigt` : '';
    const snap = animate ? flipSnapshot(list) : null;
    const multi = new Set(open.map(o => o.note.id)).size > 1;
    let last = null, shown = new Set(), under = false;
    fill(list, open.length ? open.flatMap(({ note, p }) => {
      const head = multi && note.id !== last ? h('a', { class: 'steps-note', href: hrefFor(note), 'data-key': 'n-' + note.id }, displayTitle(note), icon('chevron', 12)) : null;
      if (note.id !== last) under = false;
      last = note.id;
      // the headings this step stands under, each shown once
      const above = headingsOf(note.data.points || [], p);
      const heads = above.filter(x => !shown.has(x.p.id)).map(x => { shown.add(x.p.id); return h('a', { class: 'step-head', href: hrefFor(note), 'data-key': 'g-' + x.p.id, style: { '--lvl': Math.min(x.depth, 3) } }, h('span', {}, x.p.text), h('small', {}, `${x.done} von ${x.total}`)); });
      const apart = under && !above.length;
      under = above.length > 0;
      const isNext = nxPid === p.id;
      const check = h('button', { class: 'check', role: 'checkbox', 'aria-checked': 'false', 'aria-label': p.text, onclick: () => {
        check.setAttribute('aria-checked', 'true'); row.classList.add('done'); haptic(10); popCheck(check);
        setTimeout(() => { checkPoint(note.id, p.id, true, { undo: () => { checkPoint(note.id, p.id, false); refresh(true); } }); refresh(true); }, 380);
      } }, checkMark());
      const row = h('div', { class: 'step-row' + (isNext ? ' is-next' : '') + (apart ? ' apart' : ''), 'data-key': p.id, style: { '--lvl': Math.min(Math.max(0, above.length - 1), 3) } },
        check,
        h('div', { class: 'step-text' },
          isNext ? h('button', { class: 'next-tag', 'aria-label': 'Als Nächstes, ändern', title: 'Nächsten Schritt ändern', onclick: () => pickNextSheet(gid) }, 'Als Nächstes', icon('caret', 11)) : null,
          h('a', { class: 'step-link', href: hrefFor(note) }, p.text)));
      return [head, heads, row];
    }) : total ? h('p', { class: 'steps-empty' }, 'Alle Schritte erledigt.') : null);
    if (snap) flipPlay(list, snap);
  }
  refresh();
  return { el, refresh: () => { if (!el.contains(document.activeElement) || document.activeElement === input) refresh(true); }, busy: () => document.activeElement === input && !!input.value };
}

// ---------- goal & closing ----------
export function goalSheet(g) {
  const cur = db.get(g.id);
  const input = h('textarea', { class: 'field', rows: 2, placeholder: 'z. B. Werkbank steht, ist geölt und der Schraubstock ist montiert', value: cur.data.goal || '' });
  const save = () => { db.update(g.id, x => { x.data.goal = input.value.trim() || null; }); s.close(); };
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); } });
  const s = sheet(h('div', { class: 'wait-sheet' },
    input,
    h('div', { class: 'row-actions' }, h('button', { class: 'btn primary', onclick: save }, 'Speichern'),
      cur.data.goal ? h('button', { class: 'btn ghost', onclick: () => { input.value = ''; save(); } }, 'Ziel entfernen') : null)),
  { title: 'Fertig, wenn …' });
  autogrow(input);
  setTimeout(() => input.focus(), 60);
}

export function closeSheet(g, after) {
  const cur = db.get(g.id);
  const pr = projectProgress(g.id);
  const mats = cur.data.materials || [];
  const cost = mats.reduce((s, m) => s + parseNum(m.qty || 1) * (Number(m.price) || 0), 0);
  const days = Math.max(1, Math.round((Date.now() - cur.created) / 864e5));
  const lessons = h('textarea', { class: 'field', rows: 3, placeholder: 'Was hat gut geklappt, was machst du nächstes Mal anders?', value: cur.data.lessons || '' });
  const open = openSteps(g.id).length;
  const s = sheet(h('div', { class: 'close-sheet' },
    h('div', { class: 'close-stats' },
      h('div', { class: 'cs' }, h('span', { class: 'cs-ring' }, ring(pr.pct, 44, 4), h('b', {}, Math.round(pr.pct * 100))), h('small', {}, `${pr.done} von ${pr.total} ${pr.total === 1 ? 'Schritt' : 'Schritten'}`)),
      cost ? h('div', { class: 'cs' }, h('b', { class: 'cs-big' }, euro(cost)), h('small', {}, 'Materialkosten')) : null,
      h('div', { class: 'cs' }, h('b', { class: 'cs-big' }, days), h('small', {}, days === 1 ? 'Tag' : 'Tage'))),
    cur.data.goal ? h('p', { class: 'close-goal' }, icon('check', 16), h('span', {}, h('b', {}, 'Fertig, wenn '), cur.data.goal)) : null,
    open ? h('p', { class: 'muted small' }, `${open} ${open === 1 ? 'Schritt ist' : 'Schritte sind'} noch offen und wandern mit ins Archiv.`) : null,
    h('label', { class: 'lbl' }, 'Merken fürs nächste Mal', lessons),
    h('button', { class: 'btn primary wide', onclick: () => {
      db.update(g.id, x => { x.data.lessons = lessons.value.trim() || null; x.data.closed = Date.now(); });
      s.close();
      archiveItem(db.get(g.id), after);
    } }, icon('archive', 18), 'Abschließen & archivieren')),
  { title: `„${displayTitle(cur)}“ abschließen` });
}
