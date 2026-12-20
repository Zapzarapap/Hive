// Cut list (Zuschnitt) for project groups: part, count, L × B × D, material.
import * as db from '../db.js';
import { h, icon, debounce, swipeable, toast, flipSnapshot, flipPlay, checkMark, popCheck, haptic } from '../ui.js';

const DIMS = [['l', 'L'], ['b', 'B'], ['d', 'D']];
const clean = v => String(v || '').replace(/[^\d.,]/g, '').slice(0, 7);

export function cutsSection(gid) {
  let cuts = structuredClone(db.get(gid)?.data.cuts || []);
  const save = debounce(() => db.update(gid, it => { it.data.cuts = cuts; }), 300);
  const rows = h('div', { class: 'cut-rows' });
  const count = h('div', { class: 'mat-total' });
  const part = h('input', { class: 'cut-part', placeholder: 'Teil, z. B. Regalboden', enterKeyHint: 'next' });
  const qty = h('input', { class: 'cut-qty', placeholder: '1', inputMode: 'numeric', 'aria-label': 'Anzahl' });
  const dims = DIMS.map(([k, l]) => h('input', { class: 'cut-dim', placeholder: l, inputMode: 'decimal', 'aria-label': l + ' in mm', 'data-k': k }));
  const mat = h('input', { class: 'cut-mat', placeholder: 'Holz', 'aria-label': 'Material' });
  const inputs = [part, qty, ...dims, mat];
  inputs.forEach((inp, i) => inp.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && i < inputs.length - 1) { e.preventDefault(); if (part.value.trim()) inputs[i + 1].focus(); }
  }));
  const add = h('form', { class: 'cut-add', onsubmit: e => {
    e.preventDefault();
    if (!part.value.trim()) { part.focus(); return; }
    const last = cuts.at(-1);
    cuts.push({ id: db.uid(), part: part.value.trim(), qty: Math.max(1, parseInt(qty.value) || 1), l: clean(dims[0].value), b: clean(dims[1].value), d: clean(dims[2].value), mat: mat.value.trim() || last?.mat || '', done: false });
    inputs.forEach(i => { if (i !== mat) i.value = ''; });
    save(); render(true); part.focus();
  } },
    h('div', { class: 'cut-line1' }, h('span', { class: 'add-plus' }, icon('plus', 17)), part, h('span', { class: 'cut-x' }, '×'), qty),
    h('div', { class: 'cut-line2' }, dims.flatMap((d, i) => [i ? h('span', { class: 'cut-x' }, '×') : null, d]), h('span', { class: 'cut-unit' }, 'mm'), mat, h('button', { class: 'add-go', type: 'submit', 'aria-label': 'Hinzufügen' }, icon('check', 16))));
  const el = h('section', { class: 'home-sec cuts' },
    h('div', { class: 'mat-head' }, h('h2', { class: 'section-label' }, 'Zuschnitt'), count),
    h('div', { class: 'mat-card' }, rows, add));

  function updateCount() {
    const total = cuts.reduce((s, c) => s + (c.qty || 1), 0), done = cuts.filter(c => c.done).reduce((s, c) => s + (c.qty || 1), 0);
    count.replaceChildren(total ? h('span', { class: 'mat-spent' }, `${done} von ${total} ${total === 1 ? 'Teil' : 'Teilen'} gesägt`) : '');
  }
  function row(c) {
    const field = (key, cls, ph, mode) => {
      const inp = h('input', { class: cls, value: c[key] ?? '', placeholder: ph, inputMode: mode, 'aria-label': ph === 'Holz' ? 'Material' : ph });
      inp.addEventListener('input', () => { const x = cuts.find(y => y.id === c.id); if (!x) return; x[key] = key === 'qty' ? Math.max(1, parseInt(inp.value) || 1) : DIMS.some(d => d[0] === key) ? clean(inp.value) : inp.value; save(); updateCount(); });
      return inp;
    };
    const check = h('button', { class: 'check round', role: 'checkbox', 'aria-checked': !!c.done, 'aria-label': 'Gesägt', onclick: () => {
      const x = cuts.find(y => y.id === c.id); x.done = !x.done; save(); r.classList.toggle('done', x.done); if (x.done) { haptic(10); popCheck(check); } check.setAttribute('aria-checked', x.done); updateCount();
    } }, checkMark());
    const r = h('div', { class: 'cut-row' + (c.done ? ' done' : ''), 'data-key': c.id },
      h('div', { class: 'swipe-bg' }, icon('trash', 20)),
      h('div', { class: 'swipe-inner' }, check,
        h('div', { class: 'cut-fields' },
          h('div', { class: 'cut-line1' }, field('part', 'cut-part', 'Teil'), h('span', { class: 'cut-x' }, '×'), field('qty', 'cut-qty', 'Anzahl', 'numeric')),
          h('div', { class: 'cut-line2' }, DIMS.flatMap(([k, l], i) => [i ? h('span', { class: 'cut-x' }, '×') : null, field(k, 'cut-dim', l, 'decimal')]), h('span', { class: 'cut-unit' }, 'mm'), field('mat', 'cut-mat', 'Holz')))));
    swipeable(r, { onDelete: () => {
      const before = structuredClone(cuts);
      cuts = cuts.filter(y => y.id !== c.id); save(); render(true);
      toast('Teil entfernt', { label: 'Rückgängig', run: () => { cuts = before; save(); render(true); } });
    } });
    return r;
  }
  function render(animate) {
    const snap = animate ? flipSnapshot(rows) : null;
    rows.replaceChildren(...cuts.map(row));
    updateCount();
    if (snap) flipPlay(rows, snap);
  }
  render();
  return {
    el,
    refresh() { if (el.contains(document.activeElement)) return; cuts = structuredClone(db.get(gid)?.data.cuts || []); render(); },
    busy: () => el.contains(document.activeElement),
  };
}
