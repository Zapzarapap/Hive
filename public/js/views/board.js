import * as db from '../db.js';
import { linksSection, ideaToProject, findByTitle, isRipe, backlinks } from '../hub.js';
import { h, icon, autogrow, debounce, haptic, swipeable, toast, flipSnapshot, flipPlay, menu, emptyState, relTime } from '../ui.js';
import { todayStr } from '../features.js';
import { bellChip, reminderSheet, remindOf } from '../reminders.js';
import { page, backFor, crumbs, iconBtn, titleField, itemMenu, go, parentHref, takeFocusFlag, displayTitle, hrefFor } from '../shell.js';
import { braindump, ensureBraindump } from '../areas.js';

// Quickies: entries that are only a title. They sit as compact tiles (two per
// row, newest first) at the top of Notizen. As soon as text stands below the
// first line, a quickie becomes a note; a top-level note that loses its text
// becomes a quickie again. Stored as cards of the one hidden board.

export const tagsOf = text => [...new Set([...(text || '').matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)].map(m => m[1].toLowerCase()))];
function fillTagged(el, text) {
  el.replaceChildren();
  const re = /(^|\s)(#[\p{L}\p{N}_-]+)|\[\[([^[\]\n]{1,120})\]\]|(https?:\/\/[^\s<>"'`\]]+)/gu;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m[4]) {
      const u = m[4].replace(/[.,;:!?)]+$/, '');
      let label = u; try { const x = new URL(u); label = x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname.replace(/\/$/, '') : ''); } catch {}
      // tiles are narrow: a long address shrinks to its site so it never breaks mid-word
      const [site, ...path] = label.split('/');
      const shown = label.length > 24 || !path.length ? [site] : [site + '/', h('wbr'), path.join('/')];
      el.append(text.slice(last, m.index), h('a', { class: 'dt-url', href: u, target: '_blank', rel: 'noopener noreferrer' }, ...shown));
      last = m.index + u.length;
      re.lastIndex = last;
      continue;
    }
    if (m[3]) {
      el.append(text.slice(last, m.index), h('span', { class: 'wikilink' + (findByTitle(m[3]) ? '' : ' missing'), 'data-name': m[3] }, m[3]));
      last = m.index + m[0].length;
      continue;
    }
    const start = m.index + m[1].length;
    el.append(text.slice(last, start), h('span', { class: 'tag' }, m[2]));
    last = start + m[2].length;
  }
  el.append(text.slice(last));
}

function grew(c, before) {
  if (!c || c.text.trim().length <= (before || '').trim().length) return;
  const d = todayStr();
  if (c.grownDay === d) return;
  c.grown = (c.grown || 0) + 1; c.grownDay = d;
}
const ripeMark = () => h('span', { class: 'ripe', title: 'Diese Idee reift' }, icon('sprout', 12), 'reift');

// ---------- quickie <-> note ----------
// The id travels along, so two devices converting the same entry end up
// with one note (or one quickie), not two.
const IDEA_KEYS = ['kept', 'grown', 'grownDay', 'seen', 'seenAt'];
export function splitText(text) {
  const lines = (text || '').replace(/\r/g, '').split('\n');
  return { title: lines[0].trim(), body: lines.slice(1).join('\n').replace(/^(\s*\n)+/, '').trimEnd() };
}
export const hasBody = text => !!splitText(text).body.trim();

export function cardToNote(c) {
  const { title, body } = splitText(c.text);
  const idea = Object.fromEntries(IDEA_KEYS.filter(k => c[k] != null).map(k => [k, c[k]]));
  const at = c.created || Date.now();
  return db.create('note', null, { id: c.id, title, created: at, order: at,
    data: { body, points: [], ...(c.remind && { remind: c.remind }), ...(Object.keys(idea).length && { idea }) } });
}

// a top-level note that is only a title, with nothing else hanging on it
export function isQuickieNote(n) {
  if (!n || n.type !== 'note' || n.parent || n.archived || n.deleted || n.pinned) return false;
  const d = n.data || {};
  if (!n.title?.trim() || d.body?.trim() || (d.points || []).length || d.checklist || d.share || d.cal) return false;
  if (db.photos(n.id).length || db.all().some(i => i.parent === n.id)) return false;
  // something links to it by name: a quickie can't be a link target
  return !backlinks(n).length;
}
export function noteToCard(n) {
  const bd = ensureBraindump();
  const card = { id: n.id, text: n.title.trim(), created: n.created || Date.now(), ...(n.data.remind && { remind: n.data.remind }), ...(n.data.idea || {}) };
  db.update(bd.id, it => { it.data.cards = [...(it.data.cards || []).filter(c => c.id !== card.id), card]; });
  db.remove(n.id);
  return card;
}

// Puts every entry where it belongs. Runs at start and after a sync.
// Title-only notes turn into quickies once (the first start of this
// version); after that only when you leave a note, never under your hands.
export function classify({ skip } = {}) {
  let n = 0;
  const bd = braindump();
  const editingTile = document.activeElement?.closest?.('.dump-tile');
  if (bd && !editingTile) {
    const long = (bd.data.cards || []).filter(c => hasBody(c.text));
    if (long.length) {
      long.forEach(cardToNote);
      const ids = new Set(long.map(c => c.id));
      db.update(bd.id, it => { it.data.cards = (it.data.cards || []).filter(c => !ids.has(c.id)); });
      n += long.length;
    }
  }
  if (!db.getMeta('quickies-merged')) {
    db.all().filter(x => x.id !== skip && isQuickieNote(x)).forEach(x => { noteToCard(x); n++; });
    db.setMeta('quickies-merged', Date.now());
  }
  return n;
}

// ---------- the quickies block ----------
// Quick input (sticky) with the tag bar, and the tiles below it. The tag
// filter is shared with the notes of the same page (noteTags / onFilter).
const QUICK_MAX = 4;
export function quickiesBlock({ noteTags = () => [], onFilter = () => {} } = {}) {
  let cards = structuredClone(braindump()?.data.cards || []);
  const fKey = 'notes-filter';
  let { tag: activeTag = null, sort: sortMode = 'new' } = JSON.parse(localStorage.getItem(fKey) || '{}');
  const saveFilter = () => localStorage.setItem(fKey, JSON.stringify({ tag: activeTag, sort: sortMode }));
  let editing = null, dirty = false, expanded = false;

  const write = debounce(() => { dirty = false; const b = ensureBraindump(); db.update(b.id, it => { it.data.cards = cards; }); }, 350);
  const save = () => { dirty = true; write(); };
  save.flush = () => write.flush();
  const find = cid => cards.find(c => c.id === cid);

  const quick = autogrow(h('textarea', { class: 'quick-input', rows: 1, placeholder: 'Schnell notieren …', enterKeyHint: 'send', 'aria-label': 'Schnell notieren' }));
  quick.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    let t = quick.value.trim(); if (!t) return;
    if (activeTag && !tagsOf(t).includes(activeTag)) t += ' #' + activeTag;
    quick.value = ''; quick.fit();
    haptic(6);
    if (hasBody(t)) {
      const note = cardToNote({ id: db.uid(), text: t, created: Date.now() });
      toast('Als Notiz abgelegt', { label: 'Öffnen', run: () => go(hrefFor(note)) });
      return;
    }
    cards.push({ id: db.uid(), text: t, created: Date.now() });
    save();
    render(true);
  });
  const tagBar = h('div', { class: 'tag-bar' });
  const box = h('div', { class: 'quick-box' }, quick, tagBar);
  const grid = h('div', { class: 'dump dump-grid quick-grid' });
  const count = h('span', { class: 'quick-count' });
  const hint = h('p', { class: 'quick-hint' }, 'Nur eine Zeile wird ein Quickie. Steht Text darunter, wird daraus eine Notiz.');
  const setSort = m => { sortMode = m; saveFilter(); render(true); };
  const more = h('button', { class: 'icon-btn quick-more', 'aria-label': 'Quickies sortieren', title: 'Quickies sortieren', onclick: e => menu(e.currentTarget, [
    { icon: 'clock', label: 'Neueste zuerst', active: sortMode !== 'tag', run: () => setSort('new') },
    { icon: 'tag', label: 'Nach Tag gruppieren', active: sortMode === 'tag', run: () => setSort('tag') },
  ]) }, icon('more', 20));
  // only the newest few, so the notes below stay in reach
  const all = h('button', { class: 'quick-all', onclick: () => { expanded = !expanded; render(true); } });
  const sec = h('section', { class: 'home-sec quick-sec' }, h('div', { class: 'quick-head' }, h('h2', { class: 'section-label' }, 'Quickies', count), more), grid, all);

  function renderTags() {
    const counts = new Map();
    const add = t => counts.set(t, (counts.get(t) || 0) + 1);
    cards.forEach(c => tagsOf(c.text).forEach(add));
    noteTags().forEach(ts => ts.forEach(add));
    if (activeTag && !counts.has(activeTag)) { activeTag = null; saveFilter(); onFilter(activeTag); }
    const tags = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!tags.length) { tagBar.replaceChildren(); tagBar.hidden = true; return; }
    tagBar.hidden = false;
    const pick = t => { activeTag = activeTag === t ? null : t; saveFilter(); render(true); onFilter(activeTag); };
    tagBar.replaceChildren(
      h('button', { class: 'tag-chip' + (!activeTag ? ' on' : ''), onclick: () => pick(null) }, 'Alle'),
      ...tags.map(([t, n]) => h('button', { class: 'tag-chip' + (activeTag === t ? ' on' : ''), onclick: () => pick(t) }, '#' + t, h('span', {}, n))));
  }

  function render(animate) {
    const snap = animate ? flipSnapshot(grid) : null;
    renderTags();
    let sorted = [...cards].sort((a, b) => (b.created || 0) - (a.created || 0));
    if (activeTag) sorted = sorted.filter(c => tagsOf(c.text).includes(activeTag));
    const groupOf = c => tagsOf(c.text)[0] || null;
    const grouped = sortMode === 'tag' && !activeTag;
    if (grouped) sorted.sort((a, b) => { const ga = groupOf(a), gb = groupOf(b); return ga === gb ? 0 : !ga ? 1 : !gb ? -1 : ga.localeCompare(gb); });
    const n = sorted.length;
    if (!expanded) sorted = sorted.filter((c, i) => i < QUICK_MAX || c.id === editing);
    all.hidden = n <= QUICK_MAX;
    all.textContent = expanded ? 'Weniger anzeigen' : `Alle ${n} Quickies anzeigen`;
    const existing = new Map([...grid.children].filter(el => el.dataset.key && !el.dataset.key.startsWith('h-')).map(el => [el.dataset.key, el]));
    grid.querySelectorAll('.dump-sec').forEach(el => el.remove());
    let lastGroup;
    const els = sorted.flatMap(c => {
      const out = [];
      if (grouped) {
        const g = groupOf(c);
        if (g !== lastGroup) { out.push(h('div', { class: 'dump-sec', 'data-key': 'h-' + (g || '~') }, g ? '#' + g : 'Ohne Tag')); lastGroup = g; }
      }
      let el = existing.get(c.id);
      if (!el) el = tileEl(c); else existing.delete(c.id);
      el.sync(c);
      out.push(el);
      return out;
    });
    existing.forEach(el => el.remove());
    els.forEach((el, i) => { if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i] || null); });
    sec.hidden = !sorted.length;
    hint.hidden = cards.length > 0;
    count.textContent = n;
    if (snap) flipPlay(grid, snap);
  }

  function tileEl(c) {
    const text = h('div', { class: 'dt-text' });
    const when = h('span', { class: 'dt-when' });
    const ripe = ripeMark();
    const bell = bellChip(null, () => remind(c.id));
    // iPhone: a tap on a tool must not first close the edit (the blur would hide the tools
    // before the click arrives). The press keeps the focus; the action runs on the click,
    // or shortly after release should the click get lost on the way.
    const tool = (ic, label, run) => {
      let armed = false, late = null;
      const fire = () => { clearTimeout(late); armed = false; document.activeElement?.blur?.(); run(); };
      return h('button', { class: 'icon-btn', type: 'button', 'aria-label': label, title: label,
        onpointerdown: e => { e.preventDefault(); armed = true; },
        onmousedown: e => e.preventDefault(),
        onpointerup: () => { if (armed) { clearTimeout(late); late = setTimeout(() => armed && fire(), 350); } },
        onpointercancel: () => { armed = false; clearTimeout(late); },
        onclick: e => { e.stopPropagation(); if (armed || e.detail === 0) fire(); } }, icon(ic, 17));
    };
    const tools = h('div', { class: 'dt-tools' },
      tool('bell', 'Erinnern', () => remind(c.id)),
      tool('note', 'Text dazuschreiben', () => toNote(c.id)),
      tool('project', 'Zum Projekt machen', () => toProject(c.id)),
      tool('trash', 'Löschen', () => removeCard(c.id)));
    const el = h('div', { class: 'dump-tile', 'data-key': c.id, tabindex: 0 }, text, h('div', { class: 'dt-foot' }, ripe, bell, when, tools));
    let ta = null;
    el.addEventListener('click', e => {
      if (ta || e.target.closest('.dt-tools, .dt-url, .remind-chip')) return;
      const wl = e.target.closest('.wikilink');
      const target = wl && findByTitle(wl.dataset.name);
      if (target) { go(hrefFor(target)); return; }
      startEdit();
    });
    el.addEventListener('keydown', e => { if (!ta && e.key === 'Enter') { e.preventDefault(); startEdit(); } });
    function startEdit() {
      const x = find(c.id); if (!x) return;
      editing = c.id;
      const before = x.text;
      ta = autogrow(h('textarea', { class: 'dt-input', rows: 2, value: x.text }));
      text.replaceWith(ta);
      el.classList.add('editing');
      ta.addEventListener('input', () => { const y = find(c.id); if (y) { y.text = ta.value; save(); } });
      ta.addEventListener('keydown', e => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); el.focus({ preventScroll: true }); } });
      ta.addEventListener('blur', () => {
        const y = find(c.id);
        ta.replaceWith(text); ta = null; editing = null;
        el.classList.remove('editing');
        if (y && !y.text.trim()) { removeCard(c.id, true); return; }
        if (y && hasBody(y.text)) { grew(y, before); becomeNote(y); return; }
        if (y) { y.text = y.text.trim(); grew(y, before); save(); el.sync(y); }
        renderTags();
      });
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
    el.sync = x => {
      if (!ta && el.dataset.t !== x.text) { fillTagged(text, x.text); el.dataset.t = x.text; }
      when.textContent = x.created ? relTime(x.created) : '';
      ripe.hidden = !isRipe(x);
      bell.sync(remindOf(x));
      when.hidden = !!remindOf(x);
    };
    return el;
  }

  // text below the first line: the quickie moves down into the notes
  function becomeNote(c, { open = false } = {}) {
    cards = cards.filter(x => x.id !== c.id); save(); save.flush();
    const note = cardToNote(c);
    render(true);
    if (open) { sessionStorage.setItem('focusBody', note.id); go(hrefFor(note)); }
    else toast('Ist jetzt eine Notiz', { label: 'Öffnen', run: () => go(hrefFor(note)) });
  }
  function remind(cid) {
    const c = find(cid); if (!c) return;
    reminderSheet({ subject: c.text.split('\n')[0], current: c.remind, onSet: ms => {
      const x = find(cid); if (!x) return;
      if (ms) x.remind = { at: ms }; else delete x.remind;
      save(); save.flush(); render(false);
    } });
  }
  function removeCard(cid, silent) {
    const before = structuredClone(cards);
    cards = cards.filter(c => c.id !== cid); save();
    render(true);
    if (!silent) toast('Quickie gelöscht', { label: 'Rückgängig', run: () => { cards = before; save(); render(true); } });
  }
  function toNote(cid) { const c = find(cid); if (c) becomeNote(c, { open: true }); }
  function toProject(cid) {
    const c = find(cid); if (!c) return;
    save.flush();
    ideaToProject(c.text, null, () => removeCard(cid, true));
  }

  render(false);
  return {
    box, hint, sec, quick,
    tag: () => activeTag,
    // from the database, unless an edit or a write is still under way
    refresh(animate = true) {
      if (editing || dirty) { renderTags(); return; }
      const next = braindump()?.data.cards || [];
      if (JSON.stringify(next) !== JSON.stringify(cards)) { cards = structuredClone(next); render(animate); } else renderTags();
    },
    destroy() { save.flush(); },
  };
}

// An old, separate board (only reachable from the archive): its thoughts as tiles.
export function boardView(item) {
  const id = item.id;
  const more = iconBtn('more', 'Mehr', e => itemMenu(e.currentTarget, db.get(id), { onDeleted: () => go(parentHref(item), { replace: true }) }));
  const pg = page({ back: backFor(item), actions: [more], cls: 'board-page' });
  const title = titleField(item, { placeholder: 'Sammlung' });
  pg.setTitle(displayTitle(item));
  const wrap = h('div', { class: 'dump dump-grid' });
  const fill = () => {
    const cards = [...(db.get(id)?.data.cards || [])].sort((a, b) => (b.created || 0) - (a.created || 0));
    wrap.replaceChildren(...cards.map(c => { const t = h('div', { class: 'dt-text' }); fillTagged(t, c.text); return h('div', { class: 'dump-tile' }, t, h('div', { class: 'dt-foot' }, h('span', { class: 'dt-when' }, relTime(c.created)))); }));
  };
  pg.body.append(h('div', { class: 'dump-page' }, h('div', { class: 'dump-head' }, crumbs(item), title), wrap, linksSection(id)));
  fill();
  return { el: pg.el, update() { const it = db.get(id); if (!it) return; title.sync(it.title); fill(); } };
}
