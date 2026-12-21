import * as db from '../db.js';
import { linksSection, ideaToProject, findByTitle, isRipe } from '../hub.js';
import { h, icon, autogrow, debounce, haptic, swipeable, toast, flipSnapshot, flipPlay, menu, emptyState, relTime } from '../ui.js';
import { todayStr } from '../features.js';
import { bellChip, reminderSheet, remindOf } from '../reminders.js';
import { page, backFor, crumbs, iconBtn, titleField, itemMenu, go, parentHref, takeFocusFlag, displayTitle, hrefFor } from '../shell.js';

// Braindump: thoughts as tidy tiles (two per row) or as a plain list.
// Newest on top, oldest at the bottom. No free placement, no colours.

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

const modeOf = v => (v === 'list' ? 'list' : 'grid');

export function boardView(item) {
  const id = item.id;
  let cards = structuredClone(item.data.cards || []);
  let mode = modeOf(item.data.view);
  const fKey = 'board-filter-' + id;
  let { tag: activeTag = null, sort: sortMode = 'new' } = JSON.parse(localStorage.getItem(fKey) || '{}');
  const saveFilter = () => localStorage.setItem(fKey, JSON.stringify({ tag: activeTag, sort: sortMode }));
  let editing = null;

  const save = debounce(() => db.update(id, it => { it.data.cards = cards; }), 350);
  const find = cid => cards.find(c => c.id === cid);

  // ---- chrome ----
  const seg = h('div', { class: 'seg', role: 'tablist' },
    h('button', { role: 'tab', 'data-m': 'grid', 'aria-label': 'Kacheln', onclick: () => setMode('grid') }, icon('grid', 16), h('span', {}, 'Kacheln')),
    h('button', { role: 'tab', 'data-m': 'list', 'aria-label': 'Liste', onclick: () => setMode('list') }, icon('list', 16), h('span', {}, 'Liste')));
  const more = iconBtn('more', 'Mehr', e => itemMenu(e.currentTarget, db.get(id), { onDeleted: () => go(parentHref(item), { replace: true }) }));
  const pg = page({ back: item.data?.main ? null : backFor(item), actions: [seg, more], cls: 'board-page' });

  // the one braindump is a fixed area: its name doesn't change
  const isMain = !!item.data?.main;
  const title = isMain ? h('h1', { class: 'large-title' }, 'Braindump') : titleField(item, { placeholder: 'Braindump', onEnter: () => quick.focus() });
  if (isMain) title.sync = () => {};
  pg.setTitle(displayTitle(item));
  title.addEventListener('input', () => pg.setTitle(title.value.trim() || displayTitle({ ...db.get(id), title: '' })));

  const quick = autogrow(h('textarea', { class: 'quick-input', rows: 1, placeholder: 'Gedanke festhalten …', enterKeyHint: 'send' }));
  quick.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      let t = quick.value.trim(); if (!t) return;
      if (activeTag && !tagsOf(t).includes(activeTag)) t += ' #' + activeTag;
      cards.push({ id: db.uid(), text: t, created: Date.now() });
      save();
      quick.value = ''; quick.fit();
      haptic(6);
      render(true);
    }
  });
  const tagBar = h('div', { class: 'tag-bar' });
  const wrap = h('div', { class: 'dump' });
  const empty = emptyState({ icon: 'board', text: 'Noch keine Gedanken. Mit #tag sortierst du sie später.', plain: true });
  const links = linksSection(id);
  pg.body.append(h('div', { class: 'dump-page' },
    h('div', { class: 'dump-head' }, crumbs(item), title),
    h('div', { class: 'quick-box' }, quick, tagBar),
    wrap, empty, links));

  function setMode(m) {
    if (editing) document.activeElement?.blur();
    mode = m;
    pg.el.dataset.mode = m;
    seg.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.m === m));
    wrap.replaceChildren();
    wrap.className = 'dump ' + (m === 'grid' ? 'dump-grid' : 'dump-list');
    render(false);
    if (wrap.children.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) wrap.animate([{ opacity: 0, transform: 'translate3d(0,6px,0)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.22,.9,.3,1)' });
    if (db.get(id)?.data.view !== m) db.update(id, it => { it.data.view = m; });
  }

  // ---- shared render ----
  function renderTags() {
    const counts = new Map();
    cards.forEach(c => tagsOf(c.text).forEach(t => counts.set(t, (counts.get(t) || 0) + 1)));
    if (activeTag && !counts.has(activeTag)) { activeTag = null; saveFilter(); }
    const tags = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!tags.length) { tagBar.replaceChildren(); tagBar.hidden = true; return; }
    tagBar.hidden = false;
    const pick = t => { activeTag = activeTag === t ? null : t; saveFilter(); render(true); };
    tagBar.replaceChildren(
      h('button', { class: 'tag-chip' + (!activeTag ? ' on' : ''), onclick: () => pick(null) }, 'Alle'),
      ...tags.map(([t, n]) => h('button', { class: 'tag-chip' + (activeTag === t ? ' on' : ''), onclick: () => pick(t) }, '#' + t, h('span', {}, n))),
      h('button', { class: 'tag-sort' + (sortMode === 'tag' ? ' on' : ''), title: 'Nach Tag gruppieren', 'aria-label': 'Nach Tag gruppieren', onclick: () => { sortMode = sortMode === 'tag' ? 'new' : 'tag'; saveFilter(); render(true); } }, icon('tag', 15), sortMode === 'tag' ? 'Nach Tag' : 'Neueste'));
  }

  function render(animate) {
    const snap = animate ? flipSnapshot(wrap) : null;
    renderTags();
    let sorted = [...cards].sort((a, b) => (b.created || 0) - (a.created || 0));
    if (activeTag) sorted = sorted.filter(c => tagsOf(c.text).includes(activeTag));
    const groupOf = c => tagsOf(c.text)[0] || null;
    const grouped = sortMode === 'tag' && !activeTag;
    if (grouped) sorted.sort((a, b) => { const ga = groupOf(a), gb = groupOf(b); return ga === gb ? 0 : !ga ? 1 : !gb ? -1 : ga.localeCompare(gb); });
    const existing = new Map([...wrap.children].filter(el => el.dataset.key && !el.dataset.key.startsWith('h-')).map(el => [el.dataset.key, el]));
    wrap.querySelectorAll('.dump-sec').forEach(el => el.remove());
    let lastGroup;
    const els = sorted.flatMap(c => {
      const out = [];
      if (grouped) {
        const g = groupOf(c);
        if (g !== lastGroup) { out.push(h('div', { class: 'dump-sec', 'data-key': 'h-' + (g || '~') }, g ? '#' + g : 'Ohne Tag')); lastGroup = g; }
      }
      let el = existing.get(c.id);
      if (!el) el = mode === 'grid' ? tileEl(c) : rowEl(c); else existing.delete(c.id);
      el.sync(c);
      out.push(el);
      return out;
    });
    existing.forEach(el => el.remove());
    els.forEach((el, i) => { if (wrap.children[i] !== el) wrap.insertBefore(el, wrap.children[i] || null); });
    wrap.classList.toggle('empty', !sorted.length);
    empty.hidden = cards.length > 0;
    if (snap) flipPlay(wrap, snap);
  }

  // ---- tiles ----
  function tileEl(c) {
    const text = h('div', { class: 'dt-text' });
    const when = h('span', { class: 'dt-when' });
    const ripe = ripeMark();
    const bell = bellChip(null, () => remind(c.id));
    const tools = h('div', { class: 'dt-tools' },
      h('button', { class: 'icon-btn', 'aria-label': 'Erinnern', title: 'Erinnern', onpointerdown: e => e.preventDefault(), onclick: () => remind(c.id) }, icon('bell', 17)),
      h('button', { class: 'icon-btn', 'aria-label': 'In Notiz umwandeln', title: 'In Notiz umwandeln', onpointerdown: e => e.preventDefault(), onclick: () => toNote(c.id) }, icon('note', 17)),
      h('button', { class: 'icon-btn', 'aria-label': 'Zum Projekt machen', title: 'Zum Projekt machen', onpointerdown: e => e.preventDefault(), onclick: () => toProject(c.id) }, icon('project', 17)),
      h('button', { class: 'icon-btn', 'aria-label': 'Löschen', title: 'Löschen', onpointerdown: e => e.preventDefault(), onclick: () => removeCard(c.id) }, icon('trash', 17)));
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
      // leaving the edit by keyboard keeps the focus on the tile
      ta.addEventListener('keydown', e => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); el.focus({ preventScroll: true }); } });
      ta.addEventListener('blur', () => {
        const y = find(c.id);
        ta.replaceWith(text); ta = null; editing = null;
        el.classList.remove('editing');
        if (y && !y.text.trim()) { removeCard(c.id, true); return; }
        if (y) { grew(y, before); save(); el.sync(y); }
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

  // ---- rows ----
  function rowEl(c) {
    const ta = autogrow(h('textarea', { rows: 1, value: c.text }));
    let before = '';
    const ripe = ripeMark();
    ta.addEventListener('focus', () => { editing = c.id; before = ta.value; });
    ta.addEventListener('input', () => { const x = find(c.id); if (x) { x.text = ta.value; save(); } });
    ta.addEventListener('blur', () => { editing = null; const x = find(c.id); if (x && !x.text.trim()) removeCard(c.id, true); else if (x) { grew(x, before); save(); el.sync(x); renderTags(); } });
    const bell = bellChip(null, () => remind(c.id), 'in-row');
    const dot = h('button', { class: 'dump-dot', 'aria-label': 'Aktionen', onclick: e => menu(e.currentTarget, [
      { icon: 'bell', label: remindOf(find(c.id)) ? 'Erinnerung ändern …' : 'Erinnern …', run: () => remind(c.id) },
      { icon: 'note', label: 'In Notiz umwandeln', run: () => toNote(c.id) },
      { icon: 'project', label: 'Zum Projekt machen …', run: () => toProject(c.id) },
      { icon: 'trash', label: 'Löschen', danger: true, run: () => removeCard(c.id) },
    ]) });
    const el = h('div', { class: 'dump-row', 'data-key': c.id }, h('div', { class: 'swipe-bg' }, icon('trash', 20)), h('div', { class: 'swipe-inner' }, dot, ta, ripe, bell));
    swipeable(el, { onDelete: () => removeCard(c.id) });
    el.sync = x => { if (document.activeElement !== ta && ta.value !== x.text) { ta.value = x.text; ta.fit(); } ripe.hidden = !isRipe(x); bell.sync(remindOf(x)); };
    return el;
  }

  // ---- actions ----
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
    if (!silent) toast('Gedanke gelöscht', { label: 'Rückgängig', run: () => { cards = before; save(); render(true); } });
  }
  function toNote(cid) {
    const c = find(cid); if (!c) return;
    const lines = c.text.split('\n');
    const note = db.create('note', item.parent || null, { title: lines[0].slice(0, 80), data: { body: lines.slice(1).join('\n').trim(), points: [], ...(c.remind && { remind: c.remind }) } });
    removeCard(cid, true);
    toast('Als Notiz angelegt', { label: 'Öffnen', run: () => go(hrefFor(note)) });
  }
  function toProject(cid) {
    const c = find(cid); if (!c) return;
    save.flush();
    ideaToProject(c.text, item.parent || null, () => removeCard(cid, true));
  }

  setMode(mode);
  const wantsQuick = sessionStorage.getItem('focusQuick'); sessionStorage.removeItem('focusQuick');
  if (takeFocusFlag(id) || wantsQuick) setTimeout(() => (item.title || isMain ? quick : title).focus(), wantsQuick ? 60 : 380);

  return {
    el: pg.el,
    update() {
      const it = db.get(id); if (!it) return;
      title.sync(it.title);
      links.refresh();
      if (!editing) { cards = structuredClone(it.data.cards || []); render(true); }
    },
    onLocal: debounce(() => links.refresh(), 500),
    destroy() { save.flush(); },
  };
}
