// Ingredients of a recipe, at the portions shown, onto a shopping list.
import * as db from '../db.js';
import { h, icon, sheet, toast, haptic, checkMark, fill } from '../ui.js';
import { classify, normalize } from '../categories.js';
import { displayTitle, hrefFor, go } from '../shell.js';

const NUM = '[\\d½¼¾⅓⅔⅛]+(?:[.,/]\\d+)?';
const UNITS = 'g|kg|mg|ml|l|cl|dl|el|tl|msp|prisen?|stk|stück|bund|dosen?|pck|pkg|päckchen|packung(?:en)?|becher|glas|gläser|tassen?|scheiben?|zehen?|handvoll|zweige?|blatt|blätter|würfel|cm|flaschen?|tüten?|kopf|köpfe|stangen?|knollen?|spritzer|schuss|stiele?|dash';
const LINE = new RegExp(`^(?:(?:ca\\.?|etwa|circa)\\s*)?(${NUM}(?:\\s*(?:-|–|bis)\\s*${NUM})?)\\s*(?:(${UNITS})\\.?(?=\\s|$))?\\s*(.*)$`, 'i');
const STAPLE = /^(salz|pfeffer|wasser|leitungswasser|eiswasser|salz und pfeffer|salz & pfeffer)$/i;

// "250 g Mehl, gesiebt" → { name: 'Mehl', qty: '250 g' }
export function parseIngredient(line) {
  let s = line.replace(/\([^)]*\)/g, ' ').split(/,\s/)[0]
    .replace(/\s+(zum|für|nach|je nach|optional|nach belieben|nach geschmack)\b.*$/i, '').replace(/\s+/g, ' ').trim();
  let qty = '';
  const m = s.match(LINE);
  if (m && m[3]) { qty = (m[1].replace(/\s+/g, '') + (m[2] ? ' ' + m[2] : '')).trim(); s = m[3]; }
  if (/^\d+(?:[.,]\d+)?$/.test(qty)) qty += '×';
  s = s.replace(/^(etwas|einige|ein paar|evtl\.?)\s+/i, '');
  return { name: s.charAt(0).toUpperCase() + s.slice(1), qty };
}

// "250 g" or "3×"; ranges and fractions are not added up
const amount = q => { const m = (q || '').match(/^(\d+(?:[.,]\d+)?)(?:\s*([^\d\s/–-].*))?$/); return m ? { n: +m[1].replace(',', '.'), u: (m[2] || '').trim() } : null; };
const fmt = n => n.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });
function addQty(a, b) {
  if (!a) return b; if (!b) return a;
  const x = amount(a), y = amount(b);
  if (x && y && x.u.toLowerCase() === y.u.toLowerCase()) return fmt(x.n + y.n) + (x.u === '×' ? '×' : x.u ? ' ' + x.u : '');
  return a + ' + ' + b;
}

const shoppingLists = () => db.active().filter(i => i.type === 'list').sort((a, b) => b.updated - a.updated);

// groups: [[heading or '', [lines]]]; title: the dish, for a new list's name
export function shoppingSheet(groups, title) {
  const learned = db.prefs().learned || {};
  const rows = [];
  for (const [head, lines] of groups) for (const line of lines) {
    const p = parseIngredient(line);
    if (!p.name) continue;
    const cat = classify(p.name, learned);
    const basic = /basic|grund|vorrat/i.test(head) || STAPLE.test(p.name) || (cat === 'spices' && !p.qty);
    rows.push({ ...p, cat, on: !basic });
  }
  const lists = shoppingLists();
  let target = lists[0]?.id || 'new';
  const listBox = h('div', { class: 'shop-targets' });
  const itemBox = h('div', { class: 'rows ing-pick' });
  const addBtn = h('button', { class: 'btn primary wide', onclick: apply });

  function drawItems() {
    fill(itemBox, rows.map(r => {
      const check = h('span', { class: 'check', role: 'checkbox', 'aria-checked': r.on }, checkMark());
      return h('button', { class: 'ing-row' + (r.on ? '' : ' off'), onclick: e => { r.on = !r.on; haptic(5); e.currentTarget.classList.toggle('off', !r.on); check.setAttribute('aria-checked', r.on); count(); } },
        check, h('span', { class: 'ing-name' }, r.name), r.qty ? h('span', { class: 'qty' }, r.qty) : null);
    }));
  }
  function drawLists() {
    const opt = (id, label, sub) => h('button', { class: 'pick-row' + (target === id ? ' on' : ''), role: 'radio', 'aria-checked': target === id, onclick: () => { target = id; drawLists(); } },
      h('span', { class: 'row-icon' }, icon(id === 'new' ? 'plus' : 'cart', 17)),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, label), sub ? h('span', { class: 'row-sub' }, sub) : null),
      target === id ? icon('check', 18, 'pick-on') : null);
    fill(listBox, lists.slice(0, 5).map(l => {
      const open = (l.data.items || []).filter(i => !i.done).length;
      return opt(l.id, displayTitle(l), open ? `${open} offen` : 'Leer');
    }), opt('new', 'Neue Liste', title));
  }
  function count() {
    const n = rows.filter(r => r.on).length;
    addBtn.textContent = n ? `${n} ${n === 1 ? 'Zutat' : 'Zutaten'} hinzufügen` : 'Nichts ausgewählt';
    addBtn.disabled = !n;
  }
  function apply() {
    const pick = rows.filter(r => r.on);
    if (!pick.length) return;
    let list = target !== 'new' && db.get(target);
    if (!list) list = db.create('list', null, { title: title || 'Einkaufsliste' });
    db.update(list.id, it => {
      it.data.items ||= [];
      for (const r of pick) {
        const ex = it.data.items.find(i => normalize(i.name) === normalize(r.name));
        if (ex && !ex.done) { ex.qty = addQty(ex.qty, r.qty); continue; }
        if (ex) { ex.done = false; ex.qty = r.qty; ex.added = Date.now(); continue; }
        it.data.items.push({ id: db.uid(), name: r.name, qty: r.qty, cat: r.cat, done: false, added: Date.now() });
      }
    });
    s.close();
    haptic(10);
    toast(`${pick.length} ${pick.length === 1 ? 'Zutat' : 'Zutaten'} auf „${displayTitle(db.get(list.id))}“`, { label: 'Öffnen', run: () => go(hrefFor(db.get(list.id))) });
  }

  drawItems(); drawLists(); count();
  const s = sheet(h('div', { class: 'to-shop' },
    h('p', { class: 'muted' }, 'Was du schon zu Hause hast, tippst du einfach ab.'),
    itemBox,
    h('div', { class: 'lbl' }, 'Auf welche Liste?'),
    listBox,
    h('div', { class: 'plan-foot' }, addBtn)), { title: 'Auf die Einkaufsliste', cls: 'shop-sheet' });
}
