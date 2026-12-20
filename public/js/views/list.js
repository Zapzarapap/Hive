import * as db from '../db.js';
import { linksSection } from '../hub.js';
import { h, icon, haptic, flipSnapshot, flipPlay, swipeable, menu, sheet, toast, popCheck, checkMark } from '../ui.js';
import { page, backFor, crumbs, iconBtn, titleField, itemMenu, go, parentHref, takeFocusFlag, displayTitle } from '../shell.js';
import { shareSheet } from '../features.js';
import { CATEGORIES, CAT, classify, parseEntry, normalize } from '../categories.js';

export function listView(item) {
  const id = item.id;
  const cur = () => db.get(id);
  let renderTimer = null;

  const more = iconBtn('more', 'Mehr', e => itemMenu(e.currentTarget, cur(), {
    onDeleted: () => go(parentHref(item), { replace: true }),
    extra: [
      { icon: 'link', label: cur().data.share ? 'Geteilt · Link anzeigen' : 'Per Link teilen …', run: () => shareSheet(cur()) },
      { icon: 'reset', label: 'Alles wieder offen', run: () => {
        const before = structuredClone(cur().data.items);
        db.update(id, it => it.data.items.forEach(i => { i.done = false; })); renderAll(true);
        toast('Alles wieder offen', { label: 'Rückgängig', run: () => { db.update(id, it => { it.data.items = before; }); renderAll(true); } });
      } },
    ],
  }));
  const pg = page({ back: backFor(item), actions: [more], cls: 'list-page' });

  const title = titleField(item, { placeholder: 'Einkaufsliste', onEnter: () => input.focus() });
  pg.setTitle(displayTitle(item));
  title.addEventListener('input', () => pg.setTitle(title.value.trim() || displayTitle({ ...db.get(id), title: '' })));
  const bar = h('div', { class: 'progress' }, h('div', { class: 'progress-fill' }));
  const progressText = h('span', { class: 'progress-text' });

  const input = h('input', { class: 'add-input', placeholder: 'Artikel hinzufügen …', enterKeyHint: 'done', autocomplete: 'off', autocapitalize: 'sentences' });
  const addBox = h('form', { class: 'add-box', onsubmit: e => { e.preventDefault(); addFromInput(); } },
    h('span', { class: 'add-plus' }, icon('plus', 18)), input,
    h('button', { class: 'add-go', type: 'submit', 'aria-label': 'Hinzufügen' }, icon('check', 18)));
  const chips = h('div', { class: 'chips' });
  const sections = h('div', { class: 'shop' });
  const doneWrap = h('div', { class: 'shop-done' });
  const empty = h('div', { class: 'empty-hint' },
    h('div', { class: 'empty-emoji' }, icon('cart', 24)),
    h('p', {}, 'Tipp einfach drauflos, z. B. ', h('i', {}, '„2 Milch, Äpfel, Nudeln“'), '. Hive sortiert alles nach Abteilungen.'));

  const links = linksSection(id);
  pg.body.append(h('div', { class: 'list-wrap' },
    crumbs(item), title,
    h('div', { class: 'progress-row' }, bar, progressText),
    h('div', { class: 'add-sticky' }, addBox, chips),
    empty, sections, doneWrap, links));

  input.addEventListener('input', renderChips);
  input.addEventListener('focus', () => { pg.el.classList.add('adding'); renderChips(); });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) pg.el.classList.remove('adding'); }, 150));

  function addFromInput() {
    const raw = input.value.trim();
    if (!raw) { input.blur(); return; }
    const parts = raw.split(/\s*[,;]\s*|\s+und\s+/i).filter(Boolean);
    addNames(parts);
    input.value = '';
    renderChips();
  }

  function addNames(parts) {
    const learned = db.prefs().learned || {};
    const added = [];
    db.update(id, it => {
      for (const p of parts) {
        const { name, qty } = parseEntry(p);
        if (!name) continue;
        const existing = it.data.items.find(i => normalize(i.name) === normalize(name));
        if (existing) { existing.done = false; if (qty) existing.qty = qty; added.push(existing.id); continue; }
        const entry = { id: db.uid(), name, qty, cat: classify(name, learned), done: false, added: Date.now() };
        it.data.items.push(entry);
        added.push(entry.id);
      }
    });
    db.updatePrefs(p => {
      p.freq ||= {};
      parts.forEach(x => { const { name } = parseEntry(x); const k = normalize(name); if (!k) return; const f = p.freq[k] || { n: 0, name }; f.n++; f.t = Date.now(); f.name = name; p.freq[k] = f; });
    });
    haptic(6);
    renderAll(true);
    added.forEach(aid => sections.querySelector(`[data-key="${aid}"]`)?.classList.add('just-added'));
  }

  function renderChips() {
    const q = normalize(input.value);
    const onList = new Set((cur()?.data.items || []).filter(i => !i.done).map(i => normalize(i.name)));
    const known = Object.entries(db.prefs().freq || {}).filter(([k]) => !onList.has(k));
    const freq = known
      .filter(([k]) => (!q || k.startsWith(q) || k.includes(' ' + q)) && k !== q)
      .sort((a, b) => b[1].n - a[1].n || b[1].t - a[1].t)
      .slice(0, q ? 6 : 10);
    chips.replaceChildren(...freq.map(([, f]) => h('button', {
      class: 'chip', type: 'button',
      onpointerdown: e => e.preventDefault(),
      onclick: () => { addNames([f.name]); input.value = ''; renderChips(); },
    }, f.name)));
    chips.classList.toggle('has', freq.length > 0);
    chips.classList.toggle('avail', known.length > 0);
  }

  function itemRow(i) {
    const c = CAT[i.cat] || CAT.other;
    const el = h('div', { class: 'shop-item' + (i.done ? ' done' : ''), 'data-key': i.id },
      h('div', { class: 'swipe-bg' }, icon('trash', 20)),
      h('div', { class: 'swipe-inner', onclick: e => { if (!e.target.closest('.cat-btn')) toggle(i.id, el); } },
        h('button', { class: 'check round', role: 'checkbox', 'aria-checked': !!i.done, 'aria-label': i.name }, checkMark()),
        h('span', { class: 'shop-name' }, i.name),
        i.qty ? h('span', { class: 'qty' }, i.qty) : null,
        h('button', { class: 'cat-btn', 'aria-label': 'Optionen für ' + i.name, title: c.name, onclick: e => itemOptions(e.currentTarget, i) }, icon('more', 18))));
    swipeable(el, { onDelete: () => removeItem(i.id) });
    return el;
  }

  function renderAll(animate = false) {
    clearTimeout(renderTimer); renderTimer = null;
    const it = cur(); if (!it) return;
    const items = it.data.items || [];
    const snap = animate ? new Map([...flipSnapshot(sections), ...flipSnapshot(doneWrap)]) : null;
    const open = items.filter(i => !i.done), done = items.filter(i => i.done);
    const groups = CATEGORIES.map(c => ({ c, list: open.filter(i => (CAT[i.cat] ? i.cat : 'other') === c.id).sort((a, b) => a.added - b.added) })).filter(g => g.list.length);

    sections.replaceChildren(...groups.map(g => h('section', { class: 'shop-sec', 'data-key': 'sec-' + g.c.id },
      h('header', { class: 'shop-sec-head' }, h('span', { class: 'shop-sec-emoji', 'aria-hidden': 'true' }, icon(g.c.icon, 16)), h('span', {}, g.c.name), h('span', { class: 'shop-sec-count' }, g.list.length)),
      h('div', { class: 'shop-card' }, g.list.map(itemRow)))));
    doneWrap.replaceChildren(...(done.length ? [h('section', { class: 'shop-sec done-sec', 'data-key': 'sec-done' },
      h('header', { class: 'shop-sec-head' }, h('span', { class: 'shop-sec-emoji' }, icon('check', 16)), h('span', {}, 'Im Wagen'), h('span', { class: 'shop-sec-count' }, done.length),
        h('button', { class: 'link-btn', onclick: clearDone }, 'Entfernen')),
      h('div', { class: 'shop-card' }, done.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).map(itemRow)))] : []));

    const total = items.length;
    bar.firstChild.style.transform = `scaleX(${total ? done.length / total : 0})`;
    progressText.textContent = total ? (open.length ? `${done.length} von ${total}` : 'Alles im Wagen') : '';
    pg.el.classList.toggle('all-done', total > 0 && !open.length);
    empty.hidden = total > 0;
    if (snap) { flipPlay(sections, snap); flipPlay(doneWrap, snap); }
  }

  function toggle(iid, el) {
    let now;
    db.update(id, it => { const x = it.data.items.find(i => i.id === iid); if (x) { x.done = !x.done; x.doneAt = Date.now(); now = x.done; } });
    el.classList.toggle('done', now);
    el.querySelector('.check').setAttribute('aria-checked', now);
    if (now) {
      haptic(10);
      popCheck(el.querySelector('.check'));
    }
    const items = cur().data.items;
    const total = items.length, done = items.filter(i => i.done).length;
    bar.firstChild.style.transform = `scaleX(${total ? done / total : 0})`;
    progressText.textContent = done === total ? 'Alles im Wagen' : `${done} von ${total}`;
    pg.el.classList.toggle('all-done', total > 0 && done === total);
    // let a quick series of taps settle before items fly to their new place
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => renderAll(true), 750);
  }

  function removeItem(iid) {
    const before = structuredClone(cur().data.items);
    db.update(id, it => { it.data.items = it.data.items.filter(i => i.id !== iid); });
    renderAll(true);
    toast('Artikel entfernt', { label: 'Rückgängig', run: () => { db.update(id, it => { it.data.items = before; }); renderAll(true); } });
  }

  function clearDone() {
    const before = structuredClone(cur().data.items);
    const n = before.filter(i => i.done).length;
    if (!n) return;
    db.update(id, it => { it.data.items = it.data.items.filter(i => !i.done); });
    renderAll(true);
    toast(`${n} ${n === 1 ? 'Artikel' : 'Artikel'} entfernt`, { label: 'Rückgängig', run: () => { db.update(id, it => { it.data.items = before; }); renderAll(true); } });
  }

  function itemOptions(anchor, i) {
    menu(anchor, [
      ...CATEGORIES.map(c => ({ icon: c.icon, label: c.name, active: c.id === i.cat, run: () => setCat(i, c.id) })),
      '-',
      { icon: 'rename', label: 'Bearbeiten …', run: () => editItem(i) },
      { icon: 'trash', label: 'Entfernen', danger: true, run: () => removeItem(i.id) },
    ]);
  }

  function setCat(i, cat) {
    db.update(id, it => { const x = it.data.items.find(y => y.id === i.id); if (x) x.cat = cat; });
    db.updatePrefs(p => { p.learned ||= {}; p.learned[normalize(i.name)] = cat; });
    toast(`„${i.name}“ landet ab jetzt in ${CAT[cat].name}`);
    renderAll(true);
  }

  function editItem(i) {
    const name = h('input', { class: 'field', value: i.name, placeholder: 'Name' });
    const qty = h('input', { class: 'field qty-field', value: i.qty || '', placeholder: 'Menge' });
    const s = sheet(h('form', { class: 'edit-item', onsubmit: e => {
      e.preventDefault();
      const n = name.value.trim(); if (!n) return;
      db.update(id, it => { const x = it.data.items.find(y => y.id === i.id); if (x) { x.name = n; x.qty = qty.value.trim(); } });
      s.close(); renderAll(true);
    } }, h('div', { class: 'edit-row' }, name, qty), h('button', { class: 'btn primary', type: 'submit' }, 'Speichern')), { title: 'Artikel bearbeiten', cls: 'small' });
    setTimeout(() => name.focus(), 300);
  }

  renderAll();
  renderChips();
  if (takeFocusFlag(id)) setTimeout(() => title.focus(), 380);

  return {
    el: pg.el,
    update() {
      const it = cur(); if (!it) return;
      title.sync(it.title);
      if (!renderTimer) renderAll(true);
      renderChips();
      links.refresh();
    },
    onLocal: () => links.refresh(),
    destroy() { clearTimeout(renderTimer); },
  };
}
