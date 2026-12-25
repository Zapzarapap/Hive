import * as db from '../db.js';
import { linksSection } from '../hub.js';
import { projectOf, setNext, onPointDone, nextStep } from '../projects.js';
import { photosSection, pickPhotos } from '../photos.js';
import { linkCards } from '../links.js';
import { h, icon, autogrow, debounce, haptic, flipSnapshot, flipPlay, relTime, toast, popCheck, checkMark, animate } from '../ui.js';
import { todayStr } from '../features.js';
import { bellChip, reminderSheet, remindOf } from '../reminders.js';
import { page, backFor, crumbs, iconBtn, titleField, itemMenu, go, parentHref, takeFocusFlag, displayTitle } from '../shell.js';
import { noteCalButton } from '../calendar/views.js';
import { isQuickieNote, noteToCard } from './board.js';

const MAX_LEVEL = 4;

export function noteView(item) {
  const id = item.id;
  let pts = structuredClone(item.data.points || []);
  let focusedId = null;

  const save = debounce(() => db.update(id, it => { it.data.points = pts; }), 300);
  const saveBody = debounce(v => db.update(id, it => { it.data.body = v; }), 300);

  const more = iconBtn('more', 'Mehr', e => itemMenu(e.currentTarget, db.get(id), { onDeleted: () => go(parentHref(item), { replace: true }) }));
  const bellBtn = iconBtn('bell', 'Erinnern', () => remindNote(), 'bell-btn');
  const pg = page({ back: backFor(item), actions: [bellBtn, more], cls: 'note-page' });
  const noteBell = bellChip(remindOf(item.data), () => remindNote(), 'note-remind');
  const syncBell = () => { const r = remindOf(db.get(id)?.data); noteBell.sync(r); bellBtn.classList.toggle('on', !!r); };
  const calBtn = noteCalButton(id);
  function remindNote() {
    const it = db.get(id); if (!it) return;
    reminderSheet({ subject: displayTitle(it), current: it.data.remind, onSet: ms => { db.update(id, x => { if (ms) x.data.remind = { at: ms }; else delete x.data.remind; }); syncBell(); } });
  }

  const title = titleField(item, { placeholder: 'Titel', onEnter: () => (isCl() ? (pts.length ? focusPoint(pts[0].id) : addPoint(0, 0)) : body.focus()) });
  pg.setTitle(displayTitle(item));
  title.addEventListener('input', () => pg.setTitle(title.value.trim() || displayTitle({ ...db.get(id), title: '' })));
  const body = autogrow(h('textarea', { class: 'note-body', placeholder: 'Schreib los …', value: item.data.body || '', rows: 1 }));
  body.addEventListener('input', () => saveBody(body.value));
  body.addEventListener('blur', () => { saveBody.flush(); webLinks.refresh(); });
  const webLinks = linkCards(() => [body.value, ...pts.map(p => p.text)]);
  const refreshWeb = debounce(() => webLinks.refresh(), 700);
  body.addEventListener('input', refreshWeb);

  const list = h('div', { class: 'outline' });
  const count = h('span', { class: 'section-count' });
  const addBtn = h('button', { class: 'add-point', onclick: () => addPoint(pts.length, pts.at(-1)?.level || 0) }, icon('plus', 18), 'Punkt');
  const stamp = h('div', { class: 'stamp' });
  const links = linksSection(id);
  const photos = photosSection(id);
  const photoBtn = h('button', { class: 'add-point add-photo', onclick: () => pickPhotos(id) }, icon('camera', 18), 'Foto');

  // a note is title + text; points only appear in projects or where they already exist
  const pointsBox = h('div', { class: 'note-points' },
    h('div', { class: 'section-head' }, h('span', { class: 'section-label' }, 'Punkte'), count),
    list, h('div', { class: 'note-adds' }, addBtn, photoBtn));
  // checklists: reusable, can be reset, remember when they were last complete
  const isCl = () => !!db.get(id)?.data.checklist;
  const lastDone = h('span', { class: 'cl-last' });
  const resetBtn = h('button', { class: 'link-btn cl-reset', onclick: () => resetChecklist() }, icon('reset', 15), 'Zurücksetzen');
  const clBar = h('div', { class: 'cl-bar' }, lastDone, resetBtn);
  pointsBox.append(clBar);
  const syncRich = () => {
    const cl = isCl();
    pointsBox.hidden = !cl && !pts.length && !projectOf(id);
    pg.el.classList.toggle('plain-note', pointsBox.hidden);
    pg.el.classList.toggle('is-checklist', cl);
    body.placeholder = cl ? 'Notiz zur Liste (optional)' : 'Schreib los …';
    clBar.hidden = !cl || !pts.length;
    const ld = db.get(id)?.data.lastDone;
    lastDone.textContent = ld ? 'Zuletzt komplett ' + relTime(ld, { inline: true }) : 'Noch nie komplett erledigt';
    resetBtn.hidden = !pts.some(p => p.done);
  };
  function resetChecklist() {
    const before = structuredClone(pts);
    pts.forEach(p => { p.done = false; p.doneDay = null; });
    renderPoints({ animate: false }); save();
    haptic(8);
    toast('Liste zurückgesetzt', { label: 'Rückgängig', run: () => { pts = before; renderPoints(); save(); } });
  }
  pg.body.append(
    h('div', { class: 'note-wrap' },
      crumbs(item), title, h('div', { class: 'note-chips' }, calBtn, noteBell), body, webLinks, photos, pointsBox, links, stamp));

  // ---- floating toolbar for outline editing ----
  const bar = h('div', { class: 'edit-bar' },
    tb('outdent', 'Ausrücken', () => shift(-1)),
    tb('indent', 'Einrücken', () => shift(1)),
    tb('up', 'Nach oben', () => moveBy(-1)),
    tb('down', 'Nach unten', () => moveBy(1)),
    tb('next', 'Als nächsten Schritt des Projekts', () => markNext(), 'tb-next'),
    tb('bell', 'An diesen Punkt erinnern', () => remindPoint(focusedId), 'tb-bell'),
    tb('trash', 'Punkt löschen', () => deleteFocused()),
    h('button', { class: 'edit-bar-done', 'aria-label': 'Fertig', onpointerdown: e => { e.preventDefault(); document.activeElement?.blur(); } }, icon('check', 18), h('span', {}, 'Fertig')));
  function tb(ic, label, fn, cls = '') { return h('button', { class: 'icon-btn ' + cls, 'aria-label': label, title: label, onpointerdown: e => { e.preventDefault(); fn(); } }, icon(ic, 20)); }
  pg.el.append(bar);
  const vv = window.visualViewport;
  const placeBar = () => { if (!vv) return; const off = innerHeight - vv.height - vv.offsetTop; bar.style.transform = `translateY(${-Math.max(0, off)}px)`; };
  vv?.addEventListener('resize', placeBar); vv?.addEventListener('scroll', placeBar);

  const idx = pid => pts.findIndex(p => p.id === pid);
  const rowEl = pid => list.querySelector(`[data-key="${pid}"]`);
  function focusPoint(pid, at = 'end') {
    const ta = rowEl(pid)?.querySelector('textarea');
    if (!ta) return;
    ta.focus({ preventScroll: false });
    const pos = at === 'end' ? ta.value.length : at === 'start' ? 0 : at;
    ta.setSelectionRange(pos, pos);
  }

  // empty points are just placeholders while typing, they don't count
  function syncCount() {
    const real = pts.filter(p => p.text.trim()), done = real.filter(p => p.done).length;
    count.textContent = real.length ? `${done} von ${real.length}` : '';
    count.style.setProperty('--p', real.length ? done / real.length : 0);
  }

  function renderPoints({ animate = false } = {}) {
    const snap = animate ? flipSnapshot(list) : null;
    syncCount();
    const existing = new Map([...list.children].map(el => [el.dataset.key, el]));
    const proj = projectOf(id), nx = proj && nextStep(proj), nextPid = nx?.note.id === id ? nx.p.id : null;
    const frag = [];
    pts.forEach(p => {
      let el = existing.get(p.id);
      if (!el) el = pointRow(p); else existing.delete(p.id);
      el.style.setProperty('--lvl', p.level || 0);
      el.classList.toggle('done', !!p.done);
      el.classList.toggle('is-next', p.id === nextPid && !p.done);
      const ta = el.querySelector('textarea');
      if (document.activeElement !== ta && ta.value !== p.text) { ta.value = p.text; ta.fit(); }
      el.querySelector('.check').setAttribute('aria-checked', !!p.done);
      el.bell.sync(p.done ? null : remindOf(p));
      frag.push(el);
    });
    existing.forEach(el => el.remove());
    frag.forEach((el, i) => { if (list.children[i] !== el) list.insertBefore(el, list.children[i] || null); });
    if (snap) flipPlay(list, snap);
    list.classList.toggle('empty', !pts.length);
    syncRich();
    refreshWeb();
  }

  function pointRow(p) {
    const ta = autogrow(h('textarea', { rows: 1, value: p.text, placeholder: 'Punkt', enterKeyHint: 'next' }));
    const check = h('button', { class: 'check', role: 'checkbox', 'aria-label': 'Erledigt', onclick: () => toggle(p.id) }, checkMark());
    const nx = h('span', { class: 'point-next', title: 'Nächster Schritt' }, icon('next', 14));
    const bell = bellChip(null, () => remindPoint(p.id), 'point-remind');
    const el = h('div', { class: 'point', 'data-key': p.id }, check, ta, nx, bell);
    el.bell = bell;
    ta.addEventListener('focus', () => { focusedId = p.id; syncNextBtn(); el.classList.add('focused'); pg.el.classList.add('editing-points'); placeBar(); });
    ta.addEventListener('blur', () => { el.classList.remove('focused'); setTimeout(() => { if (!list.contains(document.activeElement)) { pg.el.classList.remove('editing-points'); focusedId = null; } }, 0); });
    ta.addEventListener('input', () => { const i = idx(p.id); if (i >= 0 && pts[i].text !== ta.value) { const had = !!pts[i].text.trim(); pts[i].text = ta.value.replace(/\n/g, ' '); save(); if (had !== !!pts[i].text.trim()) syncCount(); } });
    ta.addEventListener('keydown', e => onKey(e, p.id, ta));
    ta.addEventListener('paste', e => {
      const text = e.clipboardData.getData('text');
      if (!text.includes('\n')) return;
      e.preventDefault();
      const lines = text.split(/\r?\n/).map(l => l.replace(/^\s*([-*•]|\d+[.)]|\[[ x]\])\s*/i, '').trim()).filter(Boolean);
      let i = idx(p.id);
      const lvl = pts[i].level || 0;
      if (!pts[i].text) { pts[i].text = lines.shift() || ''; ta.value = pts[i].text; }
      const added = lines.map(t => ({ id: db.uid(), text: t, done: false, level: lvl }));
      pts.splice(i + 1, 0, ...added);
      renderPoints({ animate: true }); save();
      if (added.length) focusPoint(added.at(-1).id);
    });
    return el;
  }

  function onKey(e, pid, ta) {
    const i = idx(pid);
    if (i < 0) return;
    const p = pts[i];
    const atStart = ta.selectionStart === 0 && ta.selectionEnd === 0;
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (!p.text && p.level > 0) { shift(-1); return; }
      if (!p.text && i === pts.length - 1) { ta.blur(); removeAt(i, false); return; }
      const tail = ta.value.slice(ta.selectionEnd);
      p.text = ta.value.slice(0, ta.selectionStart);
      ta.value = p.text;
      addPoint(i + 1, p.level, tail, 'start');
    } else if (e.key === 'Backspace' && atStart) {
      if (p.level > 0) { e.preventDefault(); shift(-1); return; }
      if (i === 0 && p.text) return;
      e.preventDefault();
      const prev = pts[i - 1];
      if (!prev) { removeAt(i, false); body.focus(); return; }
      const pos = prev.text.length;
      prev.text += p.text;
      removeAt(i, false);
      renderPoints(); save();
      focusPoint(prev.id, pos);
    } else if (e.key === 'Tab') {
      e.preventDefault(); shift(e.shiftKey ? -1 : 1);
    } else if (e.key === 'ArrowUp' && (e.altKey || atStart)) {
      e.preventDefault(); e.altKey ? moveBy(-1) : pts[i - 1] && focusPoint(pts[i - 1].id);
    } else if (e.key === 'ArrowDown' && (e.altKey || ta.selectionStart === ta.value.length)) {
      e.preventDefault(); e.altKey ? moveBy(1) : pts[i + 1] && focusPoint(pts[i + 1].id);
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault(); toggle(pid);
    }
  }

  function addPoint(at, level, text = '', caret = 'end') {
    const p = { id: db.uid(), text, done: false, level };
    pts.splice(at, 0, p);
    renderPoints({ animate: true }); save();
    focusPoint(p.id, caret);
  }
  // deleting from the toolbar removes the whole block and can be undone
  function deleteFocused() {
    const i = idx(focusedId); if (i < 0) return;
    const before = structuredClone(pts);
    const n = blockEnd(i) - i;
    if (n > 1) { pts.splice(i + 1, n - 1); }
    const hadText = before.slice(i, i + n).some(p => p.text.trim());
    removeAt(i, true);
    if (hadText) toast(n > 1 ? `${n} Punkte gelöscht` : 'Punkt gelöscht', { label: 'Rückgängig', run: () => { pts = before; renderPoints({ animate: true }); save(); save.flush(); } });
  }
  function removeAt(i, refocus) {
    const [p] = pts.splice(i, 1);
    const el = rowEl(p.id);
    renderPoints({ animate: true }); save();
    if (refocus) { const n = pts[i] || pts[i - 1]; n ? focusPoint(n.id) : document.activeElement?.blur(); }
    el?.remove();
  }
  // a point "block" = the point plus its deeper descendants that follow it
  function blockEnd(i) { let j = i + 1; while (j < pts.length && pts[j].level > pts[i].level) j++; return j; }
  function shift(d) {
    const i = idx(focusedId); if (i < 0) return;
    const maxLvl = i === 0 ? 0 : Math.min(MAX_LEVEL, pts[i - 1].level + 1);
    const nl = Math.max(0, Math.min(maxLvl, pts[i].level + d));
    const delta = nl - pts[i].level;
    if (!delta) return;
    const end = blockEnd(i);
    for (let j = i; j < end; j++) pts[j].level = Math.max(0, Math.min(MAX_LEVEL, pts[j].level + delta));
    haptic(5);
    renderPoints({ animate: true }); save();
    // the indent itself changes padding instantly; the rows glide there on the compositor
    const px = delta * (parseFloat(getComputedStyle(list.firstElementChild).getPropertyValue('--indent')) || 26);
    pts.slice(i, end).forEach(p => { const el = rowEl(p.id); if (el) animate(el, [{ transform: `translate3d(${-px}px,0,0)` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.25,1.1,.4,1)' }); });
  }
  function moveBy(d) {
    const i = idx(focusedId); if (i < 0) return;
    const end = blockEnd(i);
    const block = pts.slice(i, end);
    if (d < 0) {
      let j = i - 1; if (j < 0) return;
      while (j > 0 && pts[j].level > block[0].level) j--;
      pts.splice(i, block.length); pts.splice(j, 0, ...block);
    } else {
      if (end >= pts.length) return;
      const nextEnd = blockEnd(end);
      pts.splice(i, block.length); pts.splice(nextEnd - block.length, 0, ...block);
    }
    const keep = focusedId;
    renderPoints({ animate: true }); save();
    focusPoint(keep);
  }
  function remindPoint(pid) {
    const p = pts[idx(pid)]; if (!p) return;
    const refocus = document.activeElement?.closest?.('.point') ? pid : null;
    reminderSheet({ subject: p.text || 'Punkt', current: p.remind, onSet: ms => {
      const q = pts[idx(pid)]; if (!q) return;
      if (ms) q.remind = { at: ms }; else delete q.remind;
      renderPoints(); save(); save.flush();
    } });
    if (refocus) document.activeElement?.blur();
  }
  function syncNextBtn() {
    bar.querySelector('.tb-bell').classList.toggle('on', !!remindOf(pts[idx(focusedId)]));
    const i = idx(focusedId);
    const proj = projectOf(id);
    const nb = bar.querySelector('.tb-next');
    nb.hidden = !proj;
    nb.classList.toggle('on', !!proj && i >= 0 && nextStep(proj)?.p.id === pts[i].id);
  }
  function markNext() {
    const i = idx(focusedId); const proj = projectOf(id); if (i < 0 || !proj) return;
    save.flush();
    const on = nextStep(proj)?.p.id === pts[i].id;
    if (on && !proj.data.next) return;
    setNext(proj.id, on ? null : id, pts[i].id);
    renderPoints(); syncNextBtn();
  }
  function toggle(pid) {
    const i = idx(pid); if (i < 0) return;
    pts[i].done = !pts[i].done;
    pts[i].doneDay = pts[i].done ? todayStr() : null;
    // checking a parent checks its children too
    const end = blockEnd(i);
    for (let j = i + 1; j < end; j++) pts[j].done = pts[i].done;
    if (pts[i].done) haptic(10);
    renderPoints(); save();
    if (pts[i].done) { save.flush(); onPointDone(id, pid); }
    if (pts[i].done && isCl() && pts.every(p => p.done || !p.text.trim())) {
      db.update(id, it => { it.data.lastDone = Date.now(); });
      syncRich();
      toast('Alles abgehakt', { label: 'Zurücksetzen', run: resetChecklist });
    }
    const el = rowEl(pid);
    if (pts[i].done && el) popCheck(el.querySelector('.check'));
  }

  function refreshStamp() { const it = db.get(id); if (it) stamp.textContent = 'Zuletzt bearbeitet ' + relTime(it.updated, { inline: true }); }

  renderPoints();
  refreshStamp();
  syncBell();
  photoBtn.hidden = db.photos(id).length > 0;
  if (takeFocusFlag(id)) setTimeout(() => title.focus(), 380);
  else if (sessionStorage.getItem('focusBody') === id) { sessionStorage.removeItem('focusBody'); setTimeout(() => body.focus(), 380); }

  return {
    el: pg.el,
    update() {
      const it = db.get(id);
      if (!it) return;
      title.sync(it.title);
      syncRich();
      syncBell(); calBtn.sync();
      if (document.activeElement !== body && body.value !== (it.data.body || '')) { body.value = it.data.body || ''; body.fit(); }
      if (!list.contains(document.activeElement)) { pts = structuredClone(it.data.points || []); renderPoints({ animate: true }); }
      refreshStamp();
      links.refresh(); photos.refresh(); photoBtn.hidden = db.photos(id).length > 0;
    },
    onLocal: debounce(() => { refreshStamp(); links.refresh(); photos.refresh(); photoBtn.hidden = db.photos(id).length > 0; }, 200),
    destroy() {
      save.flush(); saveBody.flush(); vv?.removeEventListener('resize', placeBar); vv?.removeEventListener('scroll', placeBar);
      // only a title left: back up to the quickies (after the next page is in place, so it sees the change)
      setTimeout(() => { const it = db.get(id); if (isQuickieNote(it)) { noteToCard(it); toast('Als Quickie abgelegt'); } });
    },
  };
}
