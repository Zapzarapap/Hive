import * as db from '../db.js';
import { linksSection, ideaToProject, findByTitle } from '../hub.js';
import { h, icon, autogrow, debounce, haptic, swipeable, toast, flipSnapshot, flipPlay, menu, emptyState } from '../ui.js';
import { page, backFor, crumbs, iconBtn, titleField, itemMenu, go, parentHref, takeFocusFlag, displayTitle, hrefFor } from '../shell.js';

const COLORS = ['sun', 'peach', 'rose', 'lilac', 'sky', 'mint', 'paper'];
const CARD_W = 210;

function tilt(id) { let n = 0; for (const c of id) n = (n * 31 + c.charCodeAt(0)) | 0; return ((n % 300) / 100).toFixed(2) - 1.5; }

export const tagsOf = text => [...new Set([...(text || '').matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)].map(m => m[1].toLowerCase()))];
function fillTagged(el, text) {
  el.replaceChildren();
  const re = /(^|\s)(#[\p{L}\p{N}_-]+)|\[\[([^[\]\n]{1,120})\]\]/gu;
  let last = 0, m;
  while ((m = re.exec(text))) {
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

export function boardView(item) {
  const id = item.id;
  let cards = structuredClone(item.data.cards || []);
  let mode = item.data.view || (matchMedia('(max-width: 700px)').matches ? 'list' : 'board');
  const viewKey = 'board-view-' + id;
  const fKey = 'board-filter-' + id;
  let { tag: activeTag = null, sort: sortMode = 'new' } = JSON.parse(localStorage.getItem(fKey) || '{}');
  const saveFilter = () => localStorage.setItem(fKey, JSON.stringify({ tag: activeTag, sort: sortMode }));
  const tagBar = h('div', { class: 'tag-bar' });
  let view = JSON.parse(localStorage.getItem(viewKey) || 'null') || null;
  const HEAD = 150;
  let topZ = Math.max(0, ...cards.map(c => c.z || 0));

  const save = debounce(() => db.update(id, it => { it.data.cards = cards; }), 350);
  const saveView = debounce(() => localStorage.setItem(viewKey, JSON.stringify(view)), 400);

  // ---- chrome ----
  const seg = h('div', { class: 'seg', role: 'tablist' },
    h('button', { role: 'tab', 'data-m': 'board', onclick: () => setMode('board') }, icon('board', 16), h('span', {}, 'Board')),
    h('button', { role: 'tab', 'data-m': 'list', onclick: () => setMode('list') }, icon('list', 16), h('span', {}, 'Liste')),
    h('span', { class: 'seg-thumb' }));
  const more = iconBtn('more', 'Mehr', e => itemMenu(e.currentTarget, db.get(id), {
    onDeleted: () => go(parentHref(item), { replace: true }),
    extra: [{ icon: 'reset', label: 'Ansicht zentrieren', run: () => { setMode('board'); fitView(true); } }],
  }));
  const pg = page({ back: backFor(item), actions: [seg, more], cls: 'board-page' });

  const title = titleField(item, { placeholder: 'Braindump', onEnter: () => (mode === 'list' ? quick.focus() : title.blur()) });
  pg.setTitle(displayTitle(item));
  title.addEventListener('input', () => pg.setTitle(title.value.trim() || displayTitle({ ...db.get(id), title: '' })));

  // ---- board mode ----
  const layer = h('div', { class: 'layer' });
  const hint = h('div', { class: 'board-hint' }, h('div', { class: 'hint-card' }, matchMedia('(pointer: coarse)').matches ? 'Doppeltippen, um einen Gedanken anzuheften' : 'Doppelklicken, um einen Gedanken anzuheften'));
  const canvas = h('div', { class: 'canvas' }, layer, hint);
  const zoomLbl = h('button', { class: 'zoom-lbl', onclick: () => fitView(true), title: 'Alles zeigen' });
  const fab = h('button', { class: 'fab board-fab', 'aria-label': 'Gedanke hinzufügen', onclick: () => {
    const r = canvas.getBoundingClientRect();
    const w = toWorld(r.left + r.width / 2, r.top + r.height / 2.4);
    addCard(w.x - CARD_W / 2 + (Math.random() * 40 - 20), w.y - 40 + (Math.random() * 40 - 20), '', true);
  } }, icon('plus', 26));
  const boardMode = h('div', { class: 'board-mode' }, h('div', { class: 'board-head' }, crumbs(item), title), canvas, zoomLbl, fab);

  // ---- list mode ----
  const quick = autogrow(h('textarea', { class: 'quick-input', rows: 1, placeholder: 'Gedanke reinhauen … ↵', enterKeyHint: 'send' }));
  quick.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      let t = quick.value.trim(); if (!t) return;
      if (activeTag && !tagsOf(t).includes(activeTag)) t += ' #' + activeTag;
      const p = freeSpot();
      addCard(p.x, p.y, t, false);
      quick.value = ''; quick.fit();
      haptic(6);
    }
  });
  const rows = h('div', { class: 'dump-list' });
  const listEmpty = emptyState({ icon: 'board', text: 'Alles raus aus dem Kopf: Gedanke eintippen, Enter, nächster. Sortieren kannst du später.', plain: true });
  const links = linksSection(id);
  const listMode = h('div', { class: 'list-mode' }, h('div', { class: 'dump-head' }), h('div', { class: 'quick-box' }, quick), rows, listEmpty, links);

  pg.body.append(boardMode, listMode);

  function setMode(m) {
    mode = m;
    pg.el.dataset.mode = m;
    seg.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.m === m));
    if (m === 'list') { listMode.querySelector('.dump-head').replaceChildren(...[crumbs(item), title].filter(Boolean)); listMode.querySelector('.quick-box').append(tagBar); renderList(); }
    else { boardMode.querySelector('.board-head').replaceChildren(...[crumbs(item), title, tagBar].filter(Boolean)); renderBoard(); }
    title.fit?.();
    if ((db.get(id)?.data.view) !== m) db.update(id, it => { it.data.view = m; });
  }

  // ---- geometry ----
  function applyView() {
    layer.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    const g = 24 * view.z;
    canvas.style.backgroundSize = `${g}px ${g}px`;
    canvas.style.backgroundPosition = `${view.x}px ${view.y}px`;
    canvas.style.setProperty('--inv', 1 / view.z);
    zoomLbl.textContent = Math.round(view.z * 100) + ' %';
    saveView();
  }
  function toWorld(sx, sy) { const r = canvas.getBoundingClientRect(); return { x: (sx - r.left - view.x) / view.z, y: (sy - r.top - view.y) / view.z }; }
  function zoomAt(sx, sy, nz) {
    nz = Math.min(2.5, Math.max(0.25, nz));
    const r = canvas.getBoundingClientRect();
    const wx = (sx - r.left - view.x) / view.z, wy = (sy - r.top - view.y) / view.z;
    view.z = nz; view.x = sx - r.left - wx * nz; view.y = sy - r.top - wy * nz;
    applyView();
  }
  function fitView(animate) {
    const r = canvas.getBoundingClientRect();
    if (!cards.length || !r.width) { view = { x: 48, y: HEAD, z: 1 }; applyView(); return; }
    const els = [...layer.children];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    cards.forEach((c, i) => { const el = els.find(e => e.dataset.key === c.id); const hgt = el?.offsetHeight || 120; x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); x1 = Math.max(x1, c.x + (c.w || CARD_W)); y1 = Math.max(y1, c.y + hgt); });
    const pad = 48, availH = r.height - HEAD - 90;
    const z = Math.min(1, Math.max(0.25, Math.min((r.width - pad * 2) / (x1 - x0), availH / (y1 - y0))));
    view = { z, x: (r.width - (x1 - x0) * z) / 2 - x0 * z, y: HEAD + Math.min(Math.max(0, (availH - (y1 - y0) * z) / 2), r.height * .12) - y0 * z };
    if (animate) { layer.style.transition = 'transform .5s cubic-bezier(.2,.9,.2,1)'; setTimeout(() => { layer.style.transition = ''; }, 520); }
    applyView();
  }
  function freeSpot() {
    const n = cards.length;
    const cols = 4;
    for (let i = 0; i < n + 1; i++) {
      const x = (i % cols) * (CARD_W + 28), y = Math.floor(i / cols) * 170;
      if (!cards.some(c => Math.abs(c.x - x) < CARD_W * .8 && Math.abs(c.y - y) < 120)) return { x, y };
    }
    return { x: (n % cols) * (CARD_W + 28), y: Math.floor(n / cols) * 170 };
  }

  // ---- cards ----
  function addCard(x, y, text, edit) {
    const c = { id: db.uid(), text, x: Math.round(x), y: Math.round(y), w: CARD_W, color: COLORS[cards.length % (COLORS.length - 1)], z: ++topZ, created: Date.now() };
    cards.push(c);
    save();
    if (mode === 'board') {
      renderBoard();
      const el = layer.querySelector(`[data-key="${c.id}"]`);
      el?.classList.add('pop');
      if (edit) editCard(c.id);
    } else renderList(true);
    return c;
  }
  function cardEl(c) {
    const text = h('div', { class: 'card-text' });
    fillTagged(text, c.text);
    const tools = h('div', { class: 'card-tools', onpointerdown: e => e.preventDefault() },
      COLORS.map(col => h('button', { class: `dot c-${col}`, 'aria-label': col, onclick: () => setColor(c.id, col) })),
      h('span', { class: 'tools-sep' }),
      h('button', { class: 'icon-btn', title: 'In Notiz umwandeln', 'aria-label': 'In Notiz umwandeln', onclick: () => toNote(c.id) }, icon('note', 17)),
      h('button', { class: 'icon-btn', title: 'Zum Projekt machen', 'aria-label': 'Zum Projekt machen', onclick: () => toProject(c.id) }, icon('sparkle', 17)),
      h('button', { class: 'icon-btn', title: 'Löschen', 'aria-label': 'Löschen', onclick: () => removeCard(c.id) }, icon('trash', 17)));
    const el = h('div', { class: 'card', 'data-key': c.id }, text, tools);
    text.addEventListener('input', () => { const x = find(c.id); if (x) { x.text = text.innerText.replace(/\n$/, ''); save(); } });
    text.addEventListener('blur', () => {
      el.classList.remove('editing'); text.contentEditable = 'false';
      const x = find(c.id);
      if (x) { fillTagged(text, x.text); renderTags(); el.classList.toggle('dim', !!activeTag && !tagsOf(x.text).includes(activeTag)); }
      if (x && !x.text.trim()) { cards = cards.filter(y => y.id !== c.id); save(); el.classList.add('vanish'); setTimeout(renderBoard, 200); }
      setTimeout(() => { if (!el.contains(document.activeElement)) el.classList.remove('selected'); }, 0);
    });
    text.addEventListener('keydown', e => { if (e.key === 'Escape') text.blur(); if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) text.blur(); });
    return el;
  }
  function placeCard(el, c) {
    el.style.setProperty('--tilt', el.classList.contains('dragging') ? 0 : tilt(c.id));
    el.style.transform = `translate(${c.x}px, ${c.y}px) rotate(${el.classList.contains('dragging') ? 0 : tilt(c.id)}deg)`;
    el.style.width = (c.w || CARD_W) + 'px';
    el.style.zIndex = c.z || 0;
    el.className = el.className.replace(/\bc-\w+/g, '').trim() + ' c-' + (c.color || 'sun');
  }
  const find = cid => cards.find(c => c.id === cid);
  function renderBoard() {
    const existing = new Map([...layer.children].map(el => [el.dataset.key, el]));
    cards.forEach(c => {
      let el = existing.get(c.id);
      if (!el) { el = cardEl(c); layer.append(el); } else existing.delete(c.id);
      const t = el.querySelector('.card-text');
      if (document.activeElement !== t && t.textContent !== c.text) fillTagged(t, c.text);
      placeCard(el, c);
      el.classList.toggle('dim', !!activeTag && !tagsOf(c.text).includes(activeTag));
    });
    renderTags();
    existing.forEach(el => el.remove());
    hint.hidden = cards.length > 0;
    applyView();
  }
  function editCard(cid) {
    const el = layer.querySelector(`[data-key="${cid}"]`); if (!el) return;
    layer.querySelectorAll('.card.selected').forEach(x => x !== el && x.classList.remove('selected'));
    const c = find(cid); c.z = ++topZ; placeCard(el, c);
    el.classList.add('selected', 'editing');
    const t = el.querySelector('.card-text');
    if (t.textContent !== c.text) t.textContent = c.text;
    try { t.contentEditable = 'plaintext-only'; } catch { t.contentEditable = 'true'; }
    if (t.contentEditable !== 'plaintext-only') t.contentEditable = 'true';
    t.focus({ preventScroll: true });
    const sel = getSelection(); sel.selectAllChildren(t); sel.collapseToEnd();
  }
  function setColor(cid, col) {
    const c = find(cid); if (!c) return; c.color = col; save();
    mode === 'board' ? renderBoard() : renderList();
  }
  function removeCard(cid, silent) {
    const before = structuredClone(cards);
    cards = cards.filter(c => c.id !== cid); save();
    mode === 'board' ? renderBoard() : renderList(true);
    if (!silent) toast('Gedanke gelöscht', { label: 'Rückgängig', run: () => { cards = before; save(); mode === 'board' ? renderBoard() : renderList(true); } });
  }
  function toNote(cid) {
    const c = find(cid); if (!c) return;
    const lines = c.text.split('\n');
    const note = db.create('note', item.parent || null, { title: lines[0].slice(0, 80), data: { body: lines.slice(1).join('\n').trim(), points: [] } });
    removeCard(cid, true);
    toast('Als Notiz angelegt', { label: 'Öffnen', run: () => go(hrefFor(note)) });
  }

  function toProject(cid) {
    const c = find(cid); if (!c) return;
    save.flush();
    ideaToProject(c.text, item.parent || null, () => removeCard(cid, true));
  }

  // ---- pointer handling: pan, drag, pinch, double-tap ----
  const ptrs = new Map();
  let g = null, lastTap = { t: 0, x: 0, y: 0 };
  canvas.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('.card-tools')) return;
    // leave the screen edge to the swipe-back gesture on touch
    if (e.pointerType === 'touch' && e.clientX < 16 && !matchMedia('(min-width: 900px)').matches) return;
    const cEl = e.target.closest('.card');
    if (cEl?.classList.contains('editing')) return;
    if (document.activeElement?.closest?.('.card') && document.activeElement.closest('.card') !== cEl) document.activeElement.blur();
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      if (g?.el) { g.el.classList.remove('dragging'); placeCard(g.el, find(g.el.dataset.key)); }
      g = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), z0: view.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, vx: view.x, vy: view.y };
      return;
    }
    if (cEl) {
      const c = find(cEl.dataset.key);
      g = { kind: 'card', el: cEl, c, sx: e.clientX, sy: e.clientY, cx: c.x, cy: c.y, moved: false, wl: e.target.closest('.wikilink') };
    } else {
      g = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
      layer.querySelectorAll('.card.selected').forEach(x => x.classList.remove('selected'));
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId) || !g) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.kind === 'pinch' && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      view.x += mx - g.mx; view.y += my - g.my;
      zoomAt(mx, my, view.z * d / g.d0);
      g.mx = mx; g.my = my; g.d0 = d;
      return;
    }
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    if (!g.moved) {
      g.moved = true;
      if (g.kind === 'card') { g.c.z = ++topZ; g.el.classList.add('dragging'); haptic(5); }
    }
    if (g.kind === 'card') { g.c.x = Math.round(g.cx + dx / view.z); g.c.y = Math.round(g.cy + dy / view.z); placeCard(g.el, g.c); }
    else if (g.kind === 'pan') { view.x = g.vx + dx; view.y = g.vy + dy; applyView(); }
  });
  const up = e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (!g) return;
    if (g.kind === 'pinch') { if (!ptrs.size) g = null; else { const [p] = ptrs.values(); g = { kind: 'pan', sx: p.x, sy: p.y, vx: view.x, vy: view.y, moved: true }; } return; }
    if (g.kind === 'card') {
      if (g.moved) { g.el.classList.remove('dragging'); g.el.classList.add('drop'); setTimeout(() => g?.el?.classList.remove('drop'), 400); placeCard(g.el, g.c); save(); }
      else {
        const target = g.wl && findByTitle(g.wl.dataset.name);
        if (target && e.type === 'pointerup') go(hrefFor(target)); else editCard(g.c.id);
      }
    } else if (g.kind === 'pan' && !g.moved && e.type === 'pointerup') {
      const now = performance.now();
      if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24) {
        const w = toWorld(e.clientX, e.clientY);
        addCard(w.x - CARD_W / 2, w.y - 30, '', true);
        lastTap.t = 0;
      } else lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
    g = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => {
    if (e.target.closest('.card.editing')) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, view.z * Math.exp(-e.deltaY * 0.01));
    else { view.x -= e.deltaX; view.y -= e.deltaY; applyView(); }
  }, { passive: false });
  // Safari trackpad pinch
  let gz = 1;
  canvas.addEventListener('gesturestart', e => { e.preventDefault(); gz = view.z; });
  canvas.addEventListener('gesturechange', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, gz * e.scale); });

  // ---- list mode rows ----
  function renderTags() {
    const counts = new Map();
    cards.forEach(c => tagsOf(c.text).forEach(t => counts.set(t, (counts.get(t) || 0) + 1)));
    if (activeTag && !counts.has(activeTag)) { activeTag = null; saveFilter(); }
    const tags = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!tags.length) { tagBar.replaceChildren(); tagBar.hidden = true; return; }
    tagBar.hidden = false;
    const pick = t => { activeTag = activeTag === t ? null : t; saveFilter(); mode === 'board' ? renderBoard() : renderList(true); };
    tagBar.replaceChildren(
      h('button', { class: 'tag-chip' + (!activeTag ? ' on' : ''), onclick: () => pick(null) }, 'Alle'),
      ...tags.map(([t, n]) => h('button', { class: 'tag-chip' + (activeTag === t ? ' on' : ''), onclick: () => pick(t) }, '#' + t, h('span', {}, n))),
      mode === 'list' ? h('button', { class: 'tag-sort' + (sortMode === 'tag' ? ' on' : ''), title: 'Nach Tag gruppieren', 'aria-label': 'Nach Tag gruppieren', onclick: () => { sortMode = sortMode === 'tag' ? 'new' : 'tag'; saveFilter(); renderList(true); } }, icon('tag', 15), sortMode === 'tag' ? 'Nach Tag' : 'Neueste') : null);
  }
  function renderList(animate) {
    const snap = animate ? flipSnapshot(rows) : null;
    renderTags();
    let sorted = [...cards].sort((a, b) => (b.created || 0) - (a.created || 0));
    if (activeTag) sorted = sorted.filter(c => tagsOf(c.text).includes(activeTag));
    const groupOf = c => tagsOf(c.text)[0] || null;
    if (sortMode === 'tag' && !activeTag) sorted.sort((a, b) => { const ga = groupOf(a), gb = groupOf(b); return ga === gb ? 0 : !ga ? 1 : !gb ? -1 : ga.localeCompare(gb); });
    const existing = new Map([...rows.children].filter(el => el.dataset.key && !el.dataset.key.startsWith('h-')).map(el => [el.dataset.key, el]));
    rows.querySelectorAll('.dump-sec').forEach(el => el.remove());
    let lastGroup;
    const els = sorted.flatMap(c => {
      const out = [];
      if (sortMode === 'tag' && !activeTag) {
        const g = groupOf(c);
        if (g !== lastGroup) { out.push(h('div', { class: 'dump-sec', 'data-key': 'h-' + (g || '~') }, g ? '#' + g : 'Ohne Tag')); lastGroup = g; }
      }
      let el = existing.get(c.id);
      if (!el) el = dumpRow(c); else existing.delete(c.id);
      el.querySelector('.dump-dot').className = 'dump-dot c-' + (c.color || 'sun');
      const ta = el.querySelector('textarea');
      if (document.activeElement !== ta && ta.value !== c.text) { ta.value = c.text; ta.fit(); }
      out.push(el);
      return out;
    });
    existing.forEach(el => el.remove());
    els.forEach((el, i) => { if (rows.children[i] !== el) rows.insertBefore(el, rows.children[i] || null); });
    rows.classList.toggle('empty', !sorted.length);
    listEmpty.hidden = cards.length > 0;
    if (snap) flipPlay(rows, snap);
  }
  function dumpRow(c) {
    const ta = autogrow(h('textarea', { rows: 1, value: c.text }));
    ta.addEventListener('input', () => { const x = find(c.id); if (x) { x.text = ta.value; save(); } });
    ta.addEventListener('blur', () => { const x = find(c.id); if (x && !x.text.trim()) removeCard(c.id, true); else renderTags(); });
    const dot = h('button', { class: 'dump-dot', 'aria-label': 'Farbe', onclick: e => menu(e.currentTarget, [
      { custom: h('div', { class: 'menu-dots' }, COLORS.map(col => h('button', { class: `dot c-${col}`, 'aria-label': col, onclick: () => { setColor(c.id, col); document.querySelector('.menu-shield')?.dispatchEvent(new PointerEvent('pointerdown')); } }))) },
      '-',
      { icon: 'note', label: 'In Notiz umwandeln', run: () => toNote(c.id) },
      { icon: 'sparkle', label: 'Zum Projekt machen …', run: () => toProject(c.id) },
      { icon: 'trash', label: 'Löschen', danger: true, run: () => removeCard(c.id) },
    ]) });
    const el = h('div', { class: 'dump-row', 'data-key': c.id }, h('div', { class: 'swipe-bg' }, icon('trash', 20)), h('div', { class: 'swipe-inner' }, dot, ta));
    swipeable(el, { onDelete: () => removeCard(c.id) });
    return el;
  }

  const firstFit = !view;
  view ||= { x: 48, y: HEAD, z: 1 };
  setMode(mode);
  if (firstFit) setTimeout(() => { if (mode === 'board') fitView(false); }, 60);
  if (takeFocusFlag(id)) setTimeout(() => (mode === 'list' ? quick : title).focus(), 380);

  return {
    el: pg.el,
    update() {
      const it = db.get(id); if (!it) return;
      title.sync(it.title);
      const editing = pg.el.contains(document.activeElement) && document.activeElement !== title;
      links.refresh();
      if (!editing && !g) { cards = structuredClone(it.data.cards || []); topZ = Math.max(topZ, ...cards.map(c => c.z || 0)); mode === 'board' ? renderBoard() : renderList(true); }
    },
    onLocal: debounce(() => links.refresh(), 500),
    destroy() { save.flush(); saveView.flush(); },
    fullBleed: true,
  };
}
