// Projects that carry themselves forward: a next step, a status, steps at a
// glance, planning "Heute" in one sheet, a goal and a proper closing.
import * as db from './db.js';
import { h, icon, sheet, toast, menu, fill, haptic, popCheck, checkMark, flipSnapshot, flipPlay } from './ui.js';
import { displayTitle, hrefFor, prioBadge } from './shell.js';
import { todayStr, projectProgress, ring, euro, parseNum, saveAsTemplate } from './features.js';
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
  return projectNotes(gid).flatMap(note => (note.data.points || []).filter(p => !p.done && p.text?.trim()).map(p => ({ note, p })));
}

// The project's next step: the one picked explicitly, otherwise simply the
// first open step, so a project with steps never shows "fehlt".
export function nextStep(g) {
  const n = g?.data?.next;
  const note = n && db.get(n.note);
  const p = note?.data.points?.find(x => x.id === n.point);
  if (p && !p.done && !db.isArchived(note.id)) return { note, p };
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
  const following = pts.slice(i + 1).find(p => !p.done && p.text?.trim()) || rest[0]?.p;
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
  const input = h('input', { class: 'field', placeholder: 'Neuen Schritt eintippen …', enterKeyHint: 'done' });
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
    const nxPid = nextStep(g)?.p.id, explicit = !!g.data.next;
    const total = notes.reduce((n, x) => n + (x.data.points || []).filter(p => p.text?.trim()).length, 0);
    const open = openSteps(gid);
    foot.textContent = total ? `${total - open.length} von ${total} erledigt` : '';
    const snap = animate ? flipSnapshot(list) : null;
    const multi = new Set(open.map(o => o.note.id)).size > 1;
    let last = null;
    fill(list, open.length ? open.flatMap(({ note, p }) => {
      const head = multi && note.id !== last ? h('a', { class: 'steps-note', href: hrefFor(note), 'data-key': 'n-' + note.id }, displayTitle(note), icon('chevron', 12)) : null;
      last = note.id;
      const isNext = nxPid === p.id;
      const check = h('button', { class: 'check', role: 'checkbox', 'aria-checked': 'false', 'aria-label': p.text, onclick: () => {
        check.setAttribute('aria-checked', 'true'); row.classList.add('done'); haptic(10); popCheck(check);
        setTimeout(() => { checkPoint(note.id, p.id, true, { undo: () => { checkPoint(note.id, p.id, false); refresh(true); } }); refresh(true); }, 380);
      } }, checkMark());
      const row = h('div', { class: 'step-row' + (isNext ? ' is-next' : ''), 'data-key': p.id, style: { '--lvl': Math.min(p.level || 0, 3) } },
        check,
        h('a', { class: 'step-text', href: hrefFor(note) }, isNext ? h('span', { class: 'next-tag' }, 'Als Nächstes') : null, p.text),
        h('button', { class: 'step-btn' + (p.today && !p.done ? ' on' : ''), title: 'Für heute', 'aria-label': 'Für heute', onclick: () => { setPoint(note.id, p.id, x => { x.today = x.today ? null : todayStr(); }); toast(p.today ? 'Nicht mehr für heute' : 'Für heute vorgemerkt'); refresh(); } }, icon('sun', 16)),
        h('button', { class: 'step-btn next' + (isNext ? ' on' : ''), title: 'Als nächsten Schritt', 'aria-label': 'Als nächsten Schritt', onclick: () => { if (isNext && !explicit) return; setNext(gid, isNext ? null : note.id, p.id); refresh(true); } }, icon('next', 16)));
      return [head, row];
    }) : h('p', { class: 'steps-empty' }, total ? 'Alle Schritte erledigt.' : 'Noch keine Schritte.'));
    if (snap) flipPlay(list, snap);
  }
  refresh();
  return { el, refresh: () => { if (!el.contains(document.activeElement) || document.activeElement === input) refresh(true); }, busy: () => document.activeElement === input && !!input.value };
}

// ---------- plan "Heute" ----------
export function planTodaySheet() {
  const body = h('div', { class: 'plan' });
  const draw = () => {
    const t = todayStr();
    const projs = activeProjects();
    const inProj = new Set();
    const groups = projs.map(g => {
      const steps = openSteps(g.id); steps.forEach(s => inProj.add(s.note.id));
      const nx = nextStep(g)?.p.id;
      steps.sort((a, b) => (b.p.id === nx) - (a.p.id === nx));
      return { g, steps, nx };
    }).filter(x => x.steps.length);
    const other = db.active().filter(n => n.type === 'note' && !inProj.has(n.id) && !projectOf(n.id))
      .map(note => ({ note, steps: (note.data.points || []).filter(p => !p.done && p.text?.trim()) })).filter(x => x.steps.length);
    const prow = (note, p, isNext) => h('button', { class: 'plan-row' + (p.today ? ' on' : ''), onclick: () => {
      setPoint(note.id, p.id, x => { x.today = x.today ? null : t; }); haptic(6); draw();
    } }, h('span', { class: 'plan-sun' }, icon('sun', 16)),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, isNext ? h('span', { class: 'next-tag' }, 'Als Nächstes') : null, p.text), h('span', { class: 'row-sub' }, displayTitle(note))));
    const n = db.active().filter(x => x.type === 'note').reduce((s, x) => s + (x.data.points || []).filter(p => p.today && !p.done).length, 0);
    fill(body,
      groups.length || other.length ? h('p', { class: 'muted' }, n ? `${n} ${n === 1 ? 'Punkt' : 'Punkte'} für heute` : 'Noch nichts für heute') : null,
      groups.map(({ g, steps, nx }) => h('section', { class: 'plan-sec' },
        h('div', { class: 'plan-head' }, prioBadge(g, 'in-row'), displayTitle(g)),
        steps.slice(0, 8).map(({ note, p }) => prow(note, p, nx === p.id)))),
      other.length ? h('details', { class: 'plan-sec plan-more', open: !groups.length }, h('summary', {}, 'Weitere Notizen', h('small', {}, other.reduce((s, x) => s + x.steps.length, 0))),
        other.map(({ note, steps }) => steps.slice(0, 6).map(p => prow(note, p, false)))) : null,
      !groups.length && !other.length ? h('p', { class: 'rv-empty' }, 'Keine offenen Punkte. Lege in einer Notiz oder einem Projekt Schritte an.') : null);
  };
  draw();
  sheet(h('div', {}, body, h('div', { class: 'plan-foot' }, h('button', { class: 'btn primary wide', onclick: () => document.querySelector('.plan')?.closest('.overlay')?.querySelector('.backdrop')?.click() }, 'Fertig'))), { title: 'Heute planen', cls: 'plan-sheet' });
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
  setTimeout(() => input.focus(), 60);
}

export function closeSheet(g, after) {
  const cur = db.get(g.id);
  const pr = projectProgress(g.id);
  const mats = cur.data.materials || [];
  const cost = mats.reduce((s, m) => s + parseNum(m.qty || 1) * (Number(m.price) || 0), 0);
  const days = Math.max(1, Math.round((Date.now() - cur.created) / 864e5));
  const lessons = h('textarea', { class: 'field', rows: 3, placeholder: 'Was hat gut geklappt, was machst du nächstes Mal anders?', value: cur.data.lessons || '' });
  const asTpl = h('input', { type: 'checkbox' });
  const open = openSteps(g.id).length;
  const s = sheet(h('div', { class: 'close-sheet' },
    h('div', { class: 'close-stats' },
      h('div', { class: 'cs' }, h('span', { class: 'cs-ring' }, ring(pr.pct, 44, 4), h('b', {}, Math.round(pr.pct * 100))), h('small', {}, `${pr.done} von ${pr.total} ${pr.total === 1 ? 'Schritt' : 'Schritten'}`)),
      cost ? h('div', { class: 'cs' }, h('b', { class: 'cs-big' }, euro(cost)), h('small', {}, 'Materialkosten')) : null,
      h('div', { class: 'cs' }, h('b', { class: 'cs-big' }, days), h('small', {}, days === 1 ? 'Tag' : 'Tage'))),
    cur.data.goal ? h('p', { class: 'close-goal' }, icon('check', 16), h('span', {}, h('b', {}, 'Fertig, wenn '), cur.data.goal)) : null,
    open ? h('p', { class: 'muted small' }, `${open} ${open === 1 ? 'Schritt ist' : 'Schritte sind'} noch offen und wandern mit ins Archiv.`) : null,
    h('label', { class: 'lbl' }, 'Merken fürs nächste Mal', lessons),
    h('label', { class: 'check-line' }, asTpl, h('span', {}, 'Als Vorlage für ähnliche Projekte speichern')),
    h('button', { class: 'btn primary wide', onclick: () => {
      db.update(g.id, x => { x.data.lessons = lessons.value.trim() || null; x.data.closed = Date.now(); });
      s.close();
      if (asTpl.checked) saveAsTemplate(db.get(g.id));
      archiveItem(db.get(g.id), after);
    } }, icon('archive', 18), 'Abschließen & archivieren')),
  { title: `„${displayTitle(cur)}“ abschließen` });
}
