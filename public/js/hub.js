// The "second brain" layer: archive, waiting-for, [[links]] with backlinks,
// turning ideas into projects and the weekly review.
import * as db from './db.js';
import { h, icon, sheet, toast, relTime, fill, menu, confirmSheet, haptic, TYPE_ICON, TYPE_NAME, glyph, typeIcon, flipSnapshot, flipPlay, reduced } from './ui.js';
import { page, displayTitle, hrefFor, go, goBack, groupColor, preview, moveSheet, PRIO } from './shell.js';
import { projectProgress, ring, todayStr } from './features.js';
import { activeProjects, restingProjects, nextStep, openSteps, setNext, addStep, checkPoint, pickNextSheet, closeSheet, statusOf, pointSource, pointHome } from './projects.js';

const fold = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').trim();
const DAY = 864e5;
// an idea "ripens" when it was kept in the weekly review or extended on different days
export const isRipe = c => (c.kept || 0) + (c.grown || 0) >= 2;
const days = ts => Math.floor((Date.now() - ts) / DAY);
const sinceText = ts => { const d = days(ts); return d <= 0 ? 'seit heute' : d === 1 ? 'seit gestern' : `seit ${d} Tagen`; };

function itemIcon(it, size = 16) {
  return it.type === 'group'
    ? h('span', { class: `row-icon g-${groupColor(it)}` }, glyph(it, size))
    : h('span', { class: 'row-icon' }, icon(typeIcon(it), size));
}

// ---------- archive ----------
export function archiveItem(it, after) {
  db.archive(it.id, true);
  haptic(8);
  toast(`„${displayTitle(it)}“ archiviert`, { label: 'Rückgängig', run: () => db.archive(it.id, false) });
  after?.();
}
export function unarchiveItem(it) {
  db.archive(it.id, false);
  toast('Zurück aus dem Archiv');
}

export function archiveView() {
  const pg = page({ back: { href: '#/', label: 'Übersicht' }, title: 'Archiv', cls: 'archive-page' });
  const list = h('div', { class: 'rows' });
  const body = h('div', { class: 'hub-wrap' },
    h('h1', { class: 'large-title' }, 'Archiv'),
    list);
  pg.body.append(body);
  function build() {
    const items = db.archived();
    if (!items.length) {
      fill(list, h('div', { class: 'empty-state plain' }, h('div', { class: 'empty-emoji' }, icon('archive', 24)), h('p', {}, 'Noch nichts archiviert.')));
      list.classList.add('is-empty');
      return;
    }
    list.classList.remove('is-empty');
    fill(list, items.map(it => {
      const where = db.path(it.id).map(displayTitle).join(' / ');
      return h('div', { class: 'arch-row', 'data-key': it.id },
        h('a', { class: 'arch-main', href: hrefFor(it) }, itemIcon(it),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, displayTitle(it)),
            h('span', { class: 'row-sub' }, ['Archiviert ' + relTime(it.archived, { inline: true }), where].filter(Boolean).join(' · ')))),
        h('button', { class: 'icon-btn', title: 'Zurückholen', 'aria-label': 'Zurückholen', onclick: () => unarchiveItem(it) }, icon('restore', 18)),
        h('button', { class: 'icon-btn', title: 'Endgültig löschen', 'aria-label': 'Endgültig löschen', onclick: async () => {
          if (!(await confirmSheet(`„${displayTitle(it)}“ endgültig löschen?`))) return;
          const ids = db.remove(it.id);
          toast(`${TYPE_NAME[it.type]} gelöscht`, { label: 'Rückgängig', run: () => db.restore(ids) });
        } }, icon('trash', 18)));
    }));
  }
  build();
  return { el: pg.el, update: build, onLocal: build };
}

// ---------- waiting for ----------
export function waitingOf(it) { return it?.data?.waiting || null; }

export function waitingSheet(it) {
  const cur = db.get(it.id); if (!cur) return;
  const w = waitingOf(cur);
  const input = h('input', { class: 'field', placeholder: 'z. B. Schreiner, Lieferung', value: w?.who || '', maxLength: 60, enterKeyHint: 'done' });
  const known = [...new Set(db.all().map(x => waitingOf(x)?.who).filter(Boolean).concat(JSON.parse(localStorage.getItem('wait-who') || '[]')))].slice(0, 8);
  const save = () => {
    const who = input.value.trim();
    db.update(it.id, x => { x.data ||= {}; x.data.waiting = { who, since: w?.since || Date.now() }; });
    if (who) localStorage.setItem('wait-who', JSON.stringify([who, ...known.filter(k => k !== who)].slice(0, 8)));
    s.close();
    toast(who ? `Wartet auf ${who}` : 'Als „wartet“ markiert');
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
  const s = sheet(h('div', { class: 'wait-sheet' },
    input,
    known.length ? h('div', { class: 'wait-known' }, known.map(k => h('button', { class: 'tag-chip', onclick: () => { input.value = k; save(); } }, h('span', {}, k)))) : null,
    h('div', { class: 'row-actions' },
      h('button', { class: 'btn primary', onclick: save }, 'Speichern'),
      w ? h('button', { class: 'btn', onclick: () => { clearWaiting(it); s.close(); } }, icon('check', 18), 'Ist da') : null)),
  { title: w ? `„${displayTitle(cur)}“ wartet auf` : `Worauf wartet „${displayTitle(cur)}“?` });
  setTimeout(() => input.focus(), 60);
}
export function clearWaiting(it) {
  const before = db.get(it.id)?.data?.waiting;
  db.update(it.id, x => { if (x.data) delete x.data.waiting; });
  toast('Wartet nicht mehr', before && { label: 'Rückgängig', run: () => db.update(it.id, x => { x.data.waiting = before; }) });
}
export function waitBadge(it, cls = '') {
  const w = waitingOf(it);
  return w ? h('span', { class: 'wait-badge ' + cls, title: `Wartet auf ${w.who || '…'} ${sinceText(w.since)}` }, icon('wait', 12), w.who || 'Wartet') : null;
}
export function waitingItems() {
  return db.active().filter(i => waitingOf(i)).sort((a, b) => waitingOf(a).since - waitingOf(b).since);
}
export function waitingRows(items) {
  return h('div', { class: 'wait-card' }, items.map(it => {
    const w = waitingOf(it);
    return h('div', { class: 'wait-row', 'data-key': 'w-' + it.id },
      h('a', { class: 'wait-main', href: hrefFor(it) }, itemIcon(it),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, displayTitle(it)),
          h('span', { class: 'row-sub' }, h('b', {}, w.who || 'Wartet'), ' · ' + sinceText(w.since)))),
      h('button', { class: 'wait-done', title: 'Ist da', 'aria-label': 'Ist da', onclick: () => clearWaiting(it) }, icon('check', 17)));
  }));
}

// Little status chips in the top bar of an item page (archived / waiting).
export function statusChips(id) {
  const el = h('div', { class: 'status-chips' });
  let sig = null;
  const refresh = () => {
    const it = db.get(id); if (!it) return;
    const w = waitingOf(it);
    const arch = db.isArchived(id);
    // called on every change: rebuild (and fade in) only when something shows differently
    const nsig = JSON.stringify([arch, w && [w.who, w.since]]);
    if (nsig === sig) return; sig = nsig;
    fill(el,
      arch ? h('button', { class: 'st-chip arch', title: 'Aus dem Archiv holen', onclick: () => { const root = [it, ...db.path(id).reverse()].find(x => x.archived); if (root) unarchiveItem(root); } }, icon('archive', 14), h('span', {}, 'Archiviert'), h('b', {}, 'Zurückholen')) : null,
      w ? h('button', { class: 'st-chip wait', title: sinceText(w.since), onclick: () => waitingSheet(it) }, icon('wait', 14), h('span', {}, w.who ? [h('i', { class: 'st-pre' }, 'Wartet auf '), w.who] : 'Wartet')) : null);
  };
  refresh();
  el.refresh = refresh;
  return el;
}

// ---------- [[links]] ----------
const LINK_RE = /\[\[([^[\]\n]{1,120})\]\]/g;
export function linkNames(text) { return [...(text || '').matchAll(LINK_RE)].map(m => m[1].trim()).filter(Boolean); }
function textsOf(it) {
  const d = it.data || {};
  return [it.title, d.body, ...(d.points || []).map(p => p.text), ...(d.cards || []).map(c => c.text), ...(d.items || []).map(i => i.name)].filter(Boolean);
}
export function findByTitle(name) {
  const f = fold(name);
  const hits = db.all().filter(i => fold(displayTitle(i)) === f);
  return hits.sort((a, b) => db.isArchived(a.id) - db.isArchived(b.id) || (a.type === 'board') - (b.type === 'board') || b.updated - a.updated)[0] || null;
}
export function outgoing(it) {
  const seen = new Set(), out = [];
  for (const t of textsOf(it)) for (const n of linkNames(t)) {
    const k = fold(n); if (seen.has(k)) continue; seen.add(k);
    const target = findByTitle(n);
    if (target?.id !== it.id) out.push({ name: n, target });
  }
  return out;
}
export function backlinks(it) {
  const me = fold(displayTitle(it));
  if (!me) return [];
  const out = [];
  for (const src of db.all()) {
    if (src.id === it.id) continue;
    if (src.type === 'board') {
      for (const c of src.data.cards || []) if (linkNames(c.text).some(n => fold(n) === me)) out.push({ src, line: c.text.replace(/\s+/g, ' ').trim() });
      continue;
    }
    const line = textsOf(src).flatMap(t => t.split('\n')).find(l => linkNames(l).some(n => fold(n) === me));
    if (line) out.push({ src, line: line.trim() });
  }
  return out.sort((a, b) => b.src.updated - a.src.updated);
}
function ideaText(text) {
  const out = []; let last = 0;
  for (const m of text.matchAll(/\[\[([^[\]\n]{1,120})\]\]|(^|\s)(#[\p{L}\p{N}_-]+)/gu)) {
    const at = m.index + (m[2] || '').length;
    out.push(text.slice(last, at), m[1] ? h('b', {}, m[1]) : h('span', { class: 'tag' }, m[3]));
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}
function renderLinked(line) {
  const out = []; let last = 0;
  for (const m of line.matchAll(LINK_RE)) { out.push(line.slice(last, m.index), h('b', {}, m[1])); last = m.index + m[0].length; }
  out.push(line.slice(last));
  return out;
}

export function linksSection(id) {
  const el = h('section', { class: 'links-sec' });
  let sig = '';
  const refresh = () => {
    const it = db.get(id); if (!it) return;
    const outs = outgoing(it), backs = backlinks(it);
    const nsig = JSON.stringify([outs.map(o => [o.name, o.target?.id]), backs.map(b => [b.src.id, b.line])]);
    if (nsig === sig) return; sig = nsig;
    el.hidden = !outs.length && !backs.length;
    const ideas = backs.filter(b => b.src.type === 'board'), others = backs.filter(b => b.src.type !== 'board');
    fill(el,
      outs.length ? h('div', { class: 'links-block' }, h('h2', { class: 'section-label' }, icon('link', 15), 'Verknüpft'),
        h('div', { class: 'link-chips' }, outs.map(o => o.target
          ? h('a', { class: 'link-chip', href: hrefFor(o.target) }, glyph(o.target, 14), displayTitle(o.target))
          : h('button', { class: 'link-chip missing', title: 'Als Notiz anlegen', onclick: () => {
            const n = db.create('note', it.parent || null, { title: o.name });
            toast(`„${o.name}“ angelegt`, { label: 'Öffnen', run: () => go(hrefFor(n)) });
          } }, icon('plus', 14), o.name)))) : null,
      ideas.length ? h('div', { class: 'links-block' }, h('h2', { class: 'section-label' }, icon('bulb', 15), 'Ideen dazu'),
        h('div', { class: 'back-list' }, ideas.map(b => h('a', { class: 'back-row idea', href: hrefFor(b.src) }, h('span', { class: 'row-icon' }, icon('bulb', 15)),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, renderLinked(b.line.slice(0, 140))), h('span', { class: 'row-sub' }, displayTitle(b.src))))))) : null,
      others.length ? h('div', { class: 'links-block' }, h('h2', { class: 'section-label' }, icon('arrowUpRight', 15), 'Erwähnt in'),
        h('div', { class: 'back-list' }, others.map(b => h('a', { class: 'back-row', href: hrefFor(b.src) }, itemIcon(b.src, 15),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, displayTitle(b.src)), h('span', { class: 'row-sub' }, renderLinked(b.line.slice(0, 140)))))))) : null);
  };
  refresh();
  el.refresh = refresh;
  return el;
}

// Autocomplete for "[[" in any text field: pick a note, list or group by name.
export function installLinkComplete() {
  let pop = null, ta = null, hits = [], sel = 0, start = 0;
  const close = () => { pop?.remove(); pop = null; ta = null; };
  const caret = (el, pos) => {
    const cs = getComputedStyle(el), m = document.createElement('div');
    for (const p of ['font', 'letterSpacing', 'lineHeight', 'padding', 'border', 'boxSizing', 'whiteSpace', 'wordWrap', 'overflowWrap', 'textTransform', 'width']) m.style[p] = cs[p];
    Object.assign(m.style, { position: 'fixed', visibility: 'hidden', whiteSpace: 'pre-wrap', top: 0, left: 0 });
    m.textContent = el.value.slice(0, pos);
    const mark = document.createElement('span'); mark.textContent = '\u200b'; m.append(mark);
    document.body.append(m);
    const r = el.getBoundingClientRect(), mr = mark.getBoundingClientRect();
    const out = { x: r.left + mr.left - el.scrollLeft, y: r.top + mr.top - el.scrollTop, lh: parseFloat(cs.lineHeight) || 20 };
    m.remove();
    return out;
  };
  const draw = () => {
    fill(pop, hits.map((x, i) => h('button', { class: 'lp-row' + (i === sel ? ' sel' : ''), onpointerdown: e => { e.preventDefault(); pick(i); } },
      x.it ? itemIcon(x.it, 14) : h('span', { class: 'row-icon' }, icon('plus', 14)),
      h('span', { class: 'lp-main' }, h('span', {}, x.label), x.sub ? h('small', {}, x.sub) : null))));
  };
  const pick = i => {
    const x = hits[i]; if (!x || !ta) return close();
    const el = ta, pos = el.selectionStart;
    const ins = `[[${x.name}]]`;
    const after = el.value.slice(pos).replace(/^[^[\]\n]*\]\]/, '');
    el.value = el.value.slice(0, start) + ins + after;
    const np = start + ins.length;
    el.setSelectionRange(np, np);
    close();
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  document.addEventListener('input', e => {
    const el = e.target;
    if (!(el instanceof HTMLTextAreaElement) || el.closest('.search, .wait-sheet')) return close();
    const before = el.value.slice(0, el.selectionStart);
    const m = before.match(/\[\[([^[\]\n]{0,60})$/);
    if (!m) return close();
    start = before.length - m[0].length;
    const q = fold(m[1]);
    const host = el.closest('[data-item]')?.dataset.item;
    const cands = db.all().filter(i => i.id !== host && displayTitle(i))
      .map(it => ({ it, f: fold(displayTitle(it)) }))
      .filter(x => !q || x.f.includes(q))
      .sort((a, b) => (b.f.startsWith(q) - a.f.startsWith(q)) || (db.isArchived(a.it.id) - db.isArchived(b.it.id)) || b.it.updated - a.it.updated)
      .slice(0, 6)
      .map(x => ({ it: x.it, name: displayTitle(x.it), label: displayTitle(x.it), sub: db.path(x.it.id).map(displayTitle).join(' / ') || TYPE_NAME[x.it.type] }));
    if (m[1].trim() && !cands.some(c => fold(c.name) === q)) cands.push({ name: m[1].trim(), label: `„${m[1].trim()}“ verknüpfen`, sub: 'Noch nicht vorhanden' });
    hits = cands; sel = 0;
    if (!hits.length) return close();
    ta = el;
    if (!pop) { pop = h('div', { class: 'link-pop', role: 'listbox' }); document.body.append(pop); }
    draw();
    const c = caret(el, start);
    const w = Math.min(300, innerWidth - 16);
    const vv = window.visualViewport;
    const below = c.y + c.lh + 6, maxY = (vv ? vv.height + vv.offsetTop : innerHeight) - pop.offsetHeight - 8;
    pop.style.left = Math.max(8, Math.min(c.x - 8, innerWidth - w - 8)) + 'px';
    pop.style.top = (below > maxY ? Math.max(8, c.y - pop.offsetHeight - 6) : below) + 'px';
    pop.style.width = w + 'px';
  }, true);
  addEventListener('keydown', e => {
    if (!pop || e.target !== ta) return;
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') { sel = (sel + (k === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; draw(); }
    else if ((k === 'Enter' || k === 'Tab') && !e.isComposing) pick(sel);
    else if (k === 'Escape') close();
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  document.addEventListener('focusout', e => { if (e.target === ta) setTimeout(close, 0); });
  addEventListener('scroll', close, { passive: true });
  addEventListener('hashchange', close);
}

// ---------- idea → project ----------
export function ideaToProject(text, parent, done, { stay = false } = {}) {
  const lines = text.split('\n');
  const tags = [...new Set([...text.matchAll(/(^|\s)#([\p{L}\p{N}_-]+)/gu)].map(m => m[2]))];
  const name0 = lines[0].replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, '').replace(/\[\[|\]\]/g, '').trim().slice(0, 80);
  let prio = null;
  const name = h('input', { class: 'field', value: name0, placeholder: 'Projektname', maxLength: 80 });
  const prios = h('div', { class: 'prio-pick' },
    [1, 2, 3, null].map(p => h('button', { class: 'pp' + (p ? ' prio-' + p : '') + (p === prio ? ' on' : ''), 'data-p': p ?? '', onclick: e => { prio = p; prios.querySelectorAll('.pp').forEach(b => b.classList.toggle('on', b === e.currentTarget)); } },
      p ? h('span', { class: `prio prio-${p}` }, PRIO[p].short) : icon('x', 14), p ? PRIO[p].label : 'Ohne')));
  prios.lastChild.classList.add('on');
  const create = () => {
    const title = name.value.trim() || name0 || 'Neues Projekt';
    const g = db.create('group', parent || null, { title, order: Date.now(), color: 'amber', data: { project: true, prio, fromIdea: text } });
    const rest = lines.slice(1).join('\n').trim();
    if (rest || tags.length) db.create('note', g.id, { title: 'Idee', data: { body: [rest, tags.filter(t => !rest.includes('#' + t)).map(t => '#' + t).join(' ')].filter(Boolean).join('\n\n'), points: [] } });
    s.close();
    done?.(g);
    // from the weekly review the review goes on; elsewhere the new project opens
    if (stay) toast(`Projekt „${title}“ angelegt`, { label: 'Öffnen', run: () => go(hrefFor(g)) });
    else { toast(`Projekt „${title}“ angelegt`); go(hrefFor(g)); }
  };
  name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); create(); } });
  const s = sheet(h('div', { class: 'proj-sheet' },
    h('label', { class: 'lbl' }, 'Name', name),
    h('div', { class: 'lbl' }, 'Priorität'), prios,
    h('button', { class: 'btn primary wide', onclick: create }, 'Projekt anlegen')),
  { title: 'Idee wird Projekt' });
  setTimeout(() => { name.focus(); name.select(); }, 60);
}

// ---------- weekly review ----------
// The review belongs to a week ending on Sunday. It shows up on the home
// screen from Saturday evening until Monday and can be opened any time.
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function reviewKey(now = new Date()) {
  const d = new Date(now); const wd = d.getDay();
  d.setDate(d.getDate() + (wd === 0 ? 0 : wd === 1 ? -1 : 7 - wd));
  return iso(d);
}
export function reviewDue(now = new Date()) {
  const wd = now.getDay();
  const window = wd === 0 || wd === 1 || (wd === 6 && now.getHours() >= 17);
  return window && localStorage.getItem('review-seen') !== reviewKey(now) && db.all().length > 0;
}

function subtreeUpdated(gid) {
  let t = db.get(gid)?.updated || 0;
  const walk = pid => db.all().filter(i => i.parent === pid).forEach(c => { t = Math.max(t, c.updated); walk(c.id); });
  walk(gid);
  return t;
}

export function reviewData() {
  const since = Date.now() - 7 * DAY;
  const fromDay = iso(new Date(since));
  const act = db.active();
  const done = [];
  for (const n of db.all()) {
    if (n.type !== 'note') continue;
    const pts = (n.data.points || []).filter(p => p.done && p.doneDay && p.doneDay > fromDay);
    if (pts.length) done.push({ note: n, pts });
  }
  done.sort((a, b) => b.pts.length - a.pts.length);
  const archived = db.archived().filter(i => i.archived > since);
  const projects = act.filter(i => i.type === 'group' && i.data?.project && statusOf(i) === 'active').map(g => {
    const pr = projectProgress(g.id), last = subtreeUpdated(g.id);
    return { g, pr, last, stale: days(last) >= 7 && pr.pct < 1 };
  }).sort((a, b) => b.stale - a.stale || (a.g.data.prio || 9) - (b.g.data.prio || 9) || a.last - b.last);
  // older ideas, the ones looked at least recently first
  const ideas = [], key = reviewKey(), cut = Date.now() - 5 * DAY;
  for (const b of act) {
    if (b.type !== 'board') continue;
    for (const c of b.data.cards || []) if (c.text.trim() && (c.created || 0) < cut && c.seen !== key) ideas.push({ board: b, c });
  }
  ideas.sort((a, b) => (a.c.seenAt || a.c.created || 0) - (b.c.seenAt || b.c.created || 0));
  // a braindump or something pinned sits at the top level on purpose
  const loose = db.children(null).filter(i => i.type !== 'group' && i.type !== 'board' && !i.pinned);
  return { done, doneCount: done.reduce((n, d) => n + d.pts.length, 0), archived, projects, waiting: waitingItems(), ideas, loose };
}

export function reviewView() {
  const pg = page({ back: { href: '#/', label: 'Übersicht' }, title: 'Wochenrückblick', cls: 'review-page' });
  const wrap = h('div', { class: 'hub-wrap review' });
  pg.body.append(wrap);
  const end = new Date(), start = new Date(Date.now() - 6 * DAY);
  const range = `${start.toLocaleDateString('de-DE', { day: 'numeric', month: start.getMonth() === end.getMonth() ? undefined : 'long' })}. bis ${end.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`.replace('..', '.');
  const STEPS = ['Rückschau', 'Projekte', 'Wartet auf', 'Ideen', 'Lose Enden'];
  let step = 0, pi = 0, shown = null;
  // one motion per step: jump to the top while the new step fades in (no smooth scroll on top of it)
  const go2 = (s, p = 0) => { step = s; pi = p; if (scrollY > 0) scrollTo(0, 0); build(); };

  function rowLink(it, sub, extra) {
    return h('div', { class: 'rv-idea' }, h('a', { class: 'rv-main', href: hrefFor(it) }, itemIcon(it, 15), h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, displayTitle(it)), h('span', { class: 'row-sub' }, sub))), extra);
  }
  function recap(d) {
    return [
      h('p', { class: 'hub-lead' }, d.doneCount ? `${d.doneCount} ${d.doneCount === 1 ? 'Punkt' : 'Punkte'} erledigt${d.archived.length ? `, ${d.archived.length} archiviert` : ''}.` : 'Diese Woche wurde nichts erledigt.'),
      d.done.length || d.archived.length ? h('div', { class: 'rv-card' },
        d.done.slice(0, 8).map(x => h('a', { class: 'rv-done', href: hrefFor(pointHome(x.note)) }, h('span', { class: 'rv-done-n' }, x.pts.length),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, pointSource(x.note)), h('span', { class: 'row-sub' }, x.pts.slice(0, 3).map(p => p.text).filter(Boolean).join(' · '))))),
        d.archived.map(it => h('a', { class: 'rv-done', href: hrefFor(it) }, h('span', { class: 'rv-done-n arch' }, icon('archive', 14)),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, displayTitle(it)), h('span', { class: 'row-sub' }, it.data?.closed ? 'Abgeschlossen' : 'Archiviert'))))) : null,
    ];
  }
  function projectStep() {
    const projs = activeProjects();
    const resting = restingProjects();
    if (!projs.length) return [h('p', { class: 'hub-lead' }, 'Kein aktives Projekt.'), restingBlock(resting)];
    pi = Math.min(pi, projs.length - 1);
    const g = projs[pi];
    const pr = projectProgress(g.id), last = subtreeUpdated(g.id), stale = days(last) >= 7;
    const nx = nextStep(g);
    const steps = openSteps(g.id).filter(s => s.p.id !== nx?.p.id).slice(0, 3);
    const input = h('input', { class: 'field', placeholder: 'Neuer Schritt …', enterKeyHint: 'done' });
    const addNext = e => { e.preventDefault(); const t = input.value.trim(); if (!t) return; const r = addStep(g.id, t); setNext(g.id, r.note.id, r.p.id, { quiet: true }); build(); };
    return [
      h('div', { class: 'rv-pager' }, `Projekt ${pi + 1} von ${projs.length}`),
      h('div', { class: 'rv-proj-card', 'data-key': g.id },
        h('div', { class: 'rpc-head' },
          h('span', { class: 'rv-ring big' }, ring(pr.pct, 48, 4.5), h('span', {}, Math.round(pr.pct * 100))),
          h('div', { class: 'row-main' },
            h('a', { class: 'rpc-title', href: hrefFor(g) }, g.data.prio ? h('span', { class: `prio prio-${g.data.prio} in-row` }, PRIO[g.data.prio].short) : null, displayTitle(g)),
            h('span', { class: 'row-sub' + (stale ? ' stale' : '') }, stale ? `Steht seit ${days(last)} Tagen still` : `Zuletzt bewegt ${relTime(last, { inline: true })}`))),
        g.data.goal ? h('p', { class: 'rpc-goal' }, h('span', {}, 'Fertig, wenn '), g.data.goal) : null,
        nx ? h('div', { class: 'rpc-next' }, h('span', { class: 'next-tag' }, 'Als Nächstes'), h('span', { class: 'rpc-next-text' }, nx.p.text),
          h('button', { class: 'btn small', onclick: () => { checkPoint(nx.note.id, nx.p.id, true); build(); } }, icon('check', 15), 'Erledigt'),
          h('button', { class: 'btn small ghost', onclick: () => pickNextSheet(g.id) }, 'Ändern'))
          : h('form', { class: 'rpc-set', onsubmit: addNext },
            h('div', { class: 'lbl' }, 'Wie geht es weiter?'),
            steps.length ? h('div', { class: 'wait-known' }, steps.map(s => h('button', { type: 'button', class: 'tag-chip', onclick: () => { setNext(g.id, s.note.id, s.p.id, { quiet: true }); build(); } }, h('span', {}, s.p.text)))) : null,
            h('div', { class: 'pick-add' }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Setzen'))),
        h('div', { class: 'rpc-actions' },
          h('button', { class: 'btn small ghost', onclick: () => setStatus(g, 'paused', 'Pausiert') }, icon('pause', 14), 'Pausieren'),
          h('button', { class: 'btn small ghost', onclick: () => setStatus(g, 'someday', 'Für irgendwann geparkt') }, icon('moon', 14), 'Irgendwann'),
          h('button', { class: 'btn small ghost', onclick: () => closeSheet(g, build) }, icon('archive', 14), 'Abschließen'))),
      pi === projs.length - 1 ? restingBlock(resting) : null,
    ];
  }
  function setStatus(g, st, msg) {
    const before = statusOf(g);
    db.update(g.id, x => { x.data.status = st; });
    toast(msg, { label: 'Rückgängig', run: () => { db.update(g.id, x => { x.data.status = before; }); build(); } });
    build();
  }
  function restingBlock(resting) {
    return resting.length ? h('div', { class: 'rv-resting' }, h('div', { class: 'lbl' }, 'Pausiert & irgendwann'),
      h('div', { class: 'wait-known' }, resting.map(g => h('button', { class: 'tag-chip', title: 'Wieder aktivieren', onclick: () => setStatus(g, 'active', `„${displayTitle(g)}“ ist wieder aktiv`) }, icon('play', 12), h('span', {}, displayTitle(g)))))) : null;
  }
  // 2-3 older ideas per week: keep, make a project or let go
  function ideaStep() {
    const key = reviewKey(), lsKey = 'review-ideas-' + key;
    let chosen = JSON.parse(localStorage.getItem(lsKey) || 'null');
    if (!chosen) { chosen = reviewData().ideas.slice(0, 3).map(x => [x.board.id, x.c.id]); localStorage.setItem(lsKey, JSON.stringify(chosen)); }
    const live = chosen.map(([b, c]) => { const bd = db.get(b); const card = bd && (bd.data.cards || []).find(x => x.id === c); return card && card.seen !== key ? { board: bd, c: card } : null; }).filter(Boolean);
    if (!live.length) return [h('p', { class: 'hub-lead' }, chosen.length ? 'Alle Ideen dieser Woche sind entschieden.' : 'Keine älteren Ideen zum Durchsehen.')];
    const setCards = (bid, fn) => db.update(bid, it => { it.data.cards = fn(it.data.cards || []); });
    const keep = x => { setCards(x.board.id, cs => cs.map(c => c.id === x.c.id ? { ...c, kept: (c.kept || 0) + 1, seen: key, seenAt: Date.now() } : c)); toast(isRipe({ ...x.c, kept: (x.c.kept || 0) + 1 }) ? 'Behalten. Die Idee reift.' : 'Behalten'); build(); };
    const drop = x => { const before = structuredClone(db.get(x.board.id).data.cards || []); setCards(x.board.id, cs => cs.filter(c => c.id !== x.c.id)); toast('Idee gelöscht', { label: 'Rückgängig', run: () => { setCards(x.board.id, () => before); build(); } }); build(); };
    const toProj = x => ideaToProject(x.c.text, x.board.parent, () => { setCards(x.board.id, cs => cs.filter(c => c.id !== x.c.id)); build(); }, { stay: true });
    return [
      h('p', { class: 'hub-lead' }, live.length === 1 ? 'Was wird aus dieser Idee?' : 'Was wird aus diesen Ideen?'),
      h('div', { class: 'rv-ideas' }, live.map(x => h('div', { class: 'rv-idea-card', 'data-key': x.c.id },
        h('p', { class: 'ric-text' }, ideaText(x.c.text)),
        h('div', { class: 'ric-meta' },
          isRipe(x.c) ? h('span', { class: 'ripe' }, icon('sprout', 12), 'reift') : null,
          h('a', { href: hrefFor(x.board) }, displayTitle(x.board)), h('span', {}, relTime(x.c.created))),
        h('div', { class: 'ric-actions' },
          h('button', { class: 'btn small', onclick: () => keep(x) }, icon('sprout', 15), 'Behalten'),
          h('button', { class: 'btn small', onclick: () => toProj(x) }, icon('project', 15), 'Zum Projekt'),
          h('button', { class: 'icon-btn ric-del', 'aria-label': 'Löschen', title: 'Löschen', onclick: () => drop(x) }, icon('trash', 18)))))),
    ];
  }
  function build() {
    const d = reviewData();
    const projs = activeProjects();
    let body;
    if (step === 0) body = recap(d);
    else if (step === 1) body = projectStep();
    else if (step === 2) body = d.waiting.length ? [h('p', { class: 'hub-lead' }, 'Nachhaken oder abhaken, wenn es da ist.'), waitingRows(d.waiting)] : [h('p', { class: 'hub-lead' }, 'Du wartest gerade auf nichts.')];
    else if (step === 3) body = ideaStep();
    else if (step === 4) body = d.loose.length ? [
      h('p', { class: 'hub-lead' }, 'Das liegt noch ohne Gruppe.'),
      h('div', { class: 'rv-card' }, d.loose.slice(0, 8).map(it => rowLink(it, preview(it), h('button', { class: 'btn small', onclick: () => moveSheet(it) }, 'Einordnen')))),
    ] : [h('p', { class: 'hub-lead' }, 'Alles hat seinen Platz.')];
    const last = step === STEPS.length - 1;
    const inProj = step === 1 && pi < projs.length - 1;
    const key = step + ':' + pi, same = key === shown, first = shown === null;
    shown = key;
    const snap = same ? flipSnapshot(wrap) : null;
    fill(wrap,
      h('div', { class: 'eyebrow' }, range),
      h('h1', { class: 'large-title' }, 'Wochenrückblick', h('span', { class: 'dot-accent' }, '.')),
      h('nav', { class: 'rv-steps' }, STEPS.map((t, i) => h('button', { class: 'rv-step' + (i === step ? ' on' : i < step ? ' done' : ''), onclick: () => go2(i) }, h('span', { class: 'rv-step-n' }, i < step ? icon('check', 12) : i + 1), h('span', { class: 'rv-step-t' }, t)))),
      h('div', { class: 'rv-body', 'data-step': step }, body),
      h('div', { class: 'rv-foot' },
        step > 0 || pi > 0 ? h('button', { class: 'btn ghost', onclick: () => step === 1 && pi > 0 ? go2(1, pi - 1) : go2(step - 1, step - 1 === 1 ? Math.max(0, projs.length - 1) : 0) }, icon('back', 16), 'Zurück') : h('span'),
        last ? h('button', { class: 'btn primary', onclick: () => { localStorage.setItem('review-seen', reviewKey()); toast('Rückblick erledigt. Gute Woche!'); goBack('#/'); } }, icon('check', 18), 'Fertig')
          : h('button', { class: 'btn primary', onclick: () => inProj ? go2(1, pi + 1) : go2(step + 1) }, inProj ? 'Nächstes Projekt' : 'Weiter', icon('next', 16))));
    if (same) flipPlay(wrap, snap);
    else if (!first && !reduced()) wrap.querySelector('.rv-body').animate([{ opacity: 0, transform: 'translate3d(0,8px,0)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,.9,.3,1)' });
  }
  build();
  let t;
  const soon = () => { clearTimeout(t); t = setTimeout(() => { if (!wrap.contains(document.activeElement) || document.activeElement.tagName === 'BUTTON') build(); }, 300); };
  return { el: pg.el, update: soon, onLocal: soon };
}
