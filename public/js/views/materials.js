// Material & cost list for project groups.
import * as db from '../db.js';
import { h, icon, debounce, swipeable, toast, flipSnapshot, flipPlay } from '../ui.js';
import { euro, parseNum } from '../features.js';

export function materialsSection(gid) {
  let mats = structuredClone(db.get(gid)?.data.materials || []);
  const save = debounce(() => db.update(gid, it => { it.data.materials = mats; }), 300);
  const rows = h('div', { class: 'mat-rows' });
  const totals = h('div', { class: 'mat-total' });
  const name = h('input', { class: 'mat-add-name', placeholder: 'Material …', enterKeyHint: 'next' });
  const qty = h('input', { class: 'mat-add-qty', placeholder: 'Menge', inputMode: 'decimal' });
  const price = h('input', { class: 'mat-add-price', placeholder: 'Preis €', inputMode: 'decimal' });
  const add = h('form', { class: 'mat-add', onsubmit: e => {
    e.preventDefault();
    if (!name.value.trim()) { name.focus(); return; }
    mats.push({ id: db.uid(), name: name.value.trim(), qty: qty.value.trim() || '1', price: parseNum(price.value), bought: false });
    name.value = qty.value = price.value = '';
    save(); render(true); name.focus();
  } }, h('span', { class: 'add-plus' }, icon('plus', 17)), name, qty, price, h('button', { class: 'add-go', type: 'submit', 'aria-label': 'Hinzufügen' }, icon('check', 16)));
  name.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (name.value.trim()) qty.focus(); } });
  qty.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); price.focus(); } });
  const el = h('section', { class: 'home-sec materials' },
    h('div', { class: 'mat-head' }, h('h2', { class: 'section-label' }, 'Material & Kosten'), totals),
    h('div', { class: 'mat-card' }, rows, add));

  function lineTotal(m) { return parseNum(m.qty || 1) * (Number(m.price) || 0); }
  function updateTotals() {
    const sum = mats.reduce((s, m) => s + lineTotal(m), 0);
    const spent = mats.filter(m => m.bought).reduce((s, m) => s + lineTotal(m), 0);
    totals.replaceChildren(h('span', { class: 'mat-sum' }, euro(sum)), mats.length ? h('span', { class: 'mat-spent' }, `${euro(spent)} gekauft`) : null);
  }
  function row(m) {
    const field = (key, cls, ph, mode) => {
      const inp = h('input', { class: cls, value: key === 'price' ? (m.price ? Number(m.price).toFixed(2).replace('.', ',') : '') : m[key] || '', placeholder: ph, inputMode: mode });
      inp.addEventListener('input', () => { const x = mats.find(y => y.id === m.id); if (!x) return; x[key] = key === 'price' ? parseNum(inp.value) : inp.value; save(); updateTotals(); r.querySelector('.mat-line').textContent = euro(lineTotal(x)); });
      return inp;
    };
    const check = h('button', { class: 'check round', role: 'checkbox', 'aria-checked': !!m.bought, 'aria-label': 'Gekauft', onclick: () => {
      const x = mats.find(y => y.id === m.id); x.bought = !x.bought; save(); r.classList.toggle('done', x.bought); check.setAttribute('aria-checked', x.bought); updateTotals();
    } }, h('svg:svg', { viewBox: '0 0 24 24', width: 14, height: 14 }, h('svg:path', { d: 'M5 12.5l4.5 4.5L19 7.5' })));
    const r = h('div', { class: 'mat-row' + (m.bought ? ' done' : ''), 'data-key': m.id },
      h('div', { class: 'swipe-bg' }, icon('trash', 20)),
      h('div', { class: 'swipe-inner' }, check, field('name', 'mat-name', 'Material'), field('qty', 'mat-qty', '1', 'decimal'), h('span', { class: 'mat-x' }, '×'), field('price', 'mat-price', '0,00', 'decimal'), h('span', { class: 'mat-line' }, euro(lineTotal(m)))));
    swipeable(r, { onDelete: () => {
      const before = structuredClone(mats);
      mats = mats.filter(y => y.id !== m.id); save(); render(true);
      toast('Material entfernt', { label: 'Rückgängig', run: () => { mats = before; save(); render(true); } });
    } });
    return r;
  }
  function render(animate) {
    const snap = animate ? flipSnapshot(rows) : null;
    rows.replaceChildren(...mats.map(row));
    updateTotals();
    if (snap) flipPlay(rows, snap);
  }
  render();
  return {
    el,
    refresh() { if (el.contains(document.activeElement)) return; mats = structuredClone(db.get(gid)?.data.materials || []); render(); },
    busy: () => el.contains(document.activeElement),
  };
}
