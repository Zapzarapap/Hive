// The calendar tab: week and month, each exactly one screen high, never scrolling.
import * as db from '../db.js';
import * as sync from '../sync.js';
import { h, icon, sheet, menu, toast, haptic, fill, reduced, debounce, autogrow, download } from '../ui.js';
import { go, displayTitle } from '../shell.js';
import { pushHint, warnIfPushOff } from '../reminders.js';
import { addDays, diffDays, monday, weekday, spanOf, isDay, nextRound } from './rules.js';
import { KINDS, PICK, today, mins, hhmm, fmt, agenda, isWhole, isBar, colorOf, timeText, whenText, saveEvent, patchWhen, setNoteCal, skipDay, getEntry, entries, keyOf, showHolidays, myZone } from './store.js';
import { parseIcs, toIcs } from './ics.js';

const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const COLORS = ['clay', 'amber', 'sage', 'teal', 'sky', 'iris', 'plum', 'rose'];
const COLOR_LABEL = { clay: 'Ton', amber: 'Honig', sage: 'Salbei', teal: 'Petrol', sky: 'Himmel', iris: 'Iris', plum: 'Pflaume', rose: 'Rosé' };
// these kinds show their symbol, so colour is never the only cue
const MARKED = new Set(['abgabe', 'geburtstag', 'notiz']);
const REMIND = [['', 'Keine'], [0, 'Zum Zeitpunkt'], [10, '10 Min. vorher'], [30, '30 Min. vorher'], [60, '1 Std. vorher'], [120, '2 Std. vorher'], [1440, '1 Tag vorher'], [10080, '1 Woche vorher']];
const REMIND_DAY = [['', 'Keine'], [0, 'Am Tag, 9 Uhr'], [1440, '1 Tag vorher, 9 Uhr'], [10080, '1 Woche vorher, 9 Uhr']];
const kwOf = k => { const thu = addDays(monday(k), 3); return 1 + Math.round(diffDays(monday(`${thu.slice(0, 4)}-01-04`), monday(k)) / 7); };

// where you were stays while the app is open
let view = null, cur = null, curDay = null;
const wide = matchMedia('(min-width: 700px)');
const mark = (e, s) => (MARKED.has(e.kind) ? icon(KINDS[e.kind].icon, s) : null);

// ---------- page ----------
export function calendarView(at, { actions = () => [] } = {}) {
  view ||= (() => { try { return localStorage.getItem('hive-cal-view'); } catch {} })() === 'month' ? 'month' : 'week';
  // a new day while the app stayed open: follow it, unless another week was open
  if (!cur || (curDay !== today() && cur === curDay)) cur = today();
  curDay = today();
  if (at && isDay(at)) { cur = at; view = 'week'; }
  const el = h('div', { class: 'cal' });
  const track = h('div', { class: 'cal-track' }), stage = h('div', { class: 'cal-stage' }, track);
  let dragging = false, titleEl, todayBtn;
  const top = actions();

  const setView = v => { view = v; try { localStorage.setItem('hive-cal-view', v); } catch {} render(); };
  const toToday = () => { const t = today(); if (cur.slice(0, 7) === t.slice(0, 7) && (view === 'month' || monday(cur) === monday(t))) { cur = t; return render(); } slide(t > cur ? 1 : -1, t); };
  // a new entry lands on the day in view: today, or the first day of another week or month
  const newDay = () => { const t = today(); return view === 'week' ? (monday(cur) === monday(t) ? t : monday(cur)) : cur; };
  const jump = k => { cur = k; render(); };
  const create = (seed = {}) => editSheet({ date: newDay(), ...seed }, null, jump);
  // the day the page `n` weeks or months away stands for
  function shift(k, n) {
    if (view === 'week') return addDays(k, 7 * n);
    const d = keyOf(new Date(+k.slice(0, 4), +k.slice(5, 7) - 1 + n, 1));
    return d.slice(0, 7) === today().slice(0, 7) ? today() : d;
  }
  const step = n => slide(n, shift(cur, n));

  // the title, and whether "Heute" has somewhere to go
  function paintHead() {
    const mon = monday(cur), sun = addDays(mon, 6), wk = view === 'week', t = today();
    const title = !wk ? fmt(cur, { month: 'long' })
      : mon.slice(0, 7) === sun.slice(0, 7) ? `${+mon.slice(8)}. – ${fmt(sun, { day: 'numeric', month: 'long' })}`
        : `${fmt(mon, { day: 'numeric', month: 'short' })} – ${fmt(sun, { day: 'numeric', month: 'short' })}`;
    fill(titleEl, title, h('small', {}, wk ? `KW ${kwOf(mon)}` : cur.slice(0, 4)));
    todayBtn.disabled = wk ? mon === monday(t) : cur === t;
  }
  function render() {
    const wk = view === 'week';
    const tab = (v, l) => h('button', { role: 'tab', 'aria-selected': String(view === v), onclick: () => setView(v) }, l);
    const ib = (n, l, f) => h('button', { class: 'icon-btn', 'aria-label': l, title: l, onclick: f }, icon(n, 20));
    const more = ib('more', 'Mehr', e => moreMenu(e.currentTarget));
    const plus = h('button', { class: 'cal-add', 'aria-label': 'Neuer Eintrag', title: 'Neuer Eintrag', onclick: () => create() }, icon('plus', 24));
    // phone: the controls sit below the days, so the plus is bottom right like in
    // every tab and still covers nothing
    const bar = h('div', { class: 'cal-bar' + (wide.matches ? '' : ' low') },
      h('div', { class: 'seg', role: 'tablist' }, tab('week', 'Woche'), tab('month', 'Monat')),
      ib('back', wk ? 'Woche zurück' : 'Monat zurück', () => step(-1)),
      todayBtn = h('button', { class: 'cal-today', onclick: toToday }, 'Heute'),
      ib('chevron', wk ? 'Woche vor' : 'Monat vor', () => step(1)),
      wide.matches ? [more, top] : null,
      plus);
    fill(el,
      h('header', { class: 'cal-head' },
        titleEl = h('h1', { class: 'cal-title' }),
        wide.matches ? null : h('div', { class: 'topbar-actions' }, more, top),
        wide.matches ? bar : null),
      stage,
      wide.matches ? null : bar);
    paintHead();
    draw();
  }

  // ---------- pages ----------
  // The page in view and its two neighbours lie side by side on a track. A swipe
  // moves the track with the finger, so the next month is there from the first
  // pixel, and letting go carries on from that spot at the finger's speed.
  const pages = new Map();
  let idx = 0, x = 0, anim = null, stale = false, idle = 0;
  // the gap is wider than the margin beside the page, so no neighbour peeks in
  const pitch = () => stage.clientWidth + (wide.matches ? 48 : 14);
  const put = v => { x = v; track.style.transform = `translate3d(${v}px,0,0)`; };
  const busy = () => dragging || !!anim || x0 != null;

  const pageOf = k => (view === 'week' ? monday(k) : k.slice(0, 7));
  function build(i, k) {
    pages.get(i)?.remove();
    const box = h('div', { class: 'cal-page' });
    pages.set(i, box);
    box.dataset.page = pageOf(k);
    box.style.left = i * pitch() + 1 + 'px';
    box.inert = i !== idx;
    track.append(box);
    if (view === 'month') month(box, k, d => daySheet(d, jump), jump, pick);
    else if (wide.matches) weekGrid(box, k, { onDay: d => daySheet(d, jump), create, jump, setDragging: v => { dragging = v; if (!v && stale) redraw(); } });
    else weekRows(box, k, d => daySheet(d, jump), jump);
    return box;
  }
  // a page next to the one in view; after a jump the old neighbour may be the wrong one
  const has = (n, k = shift(cur, n)) => pages.get(idx + n)?.dataset.page === pageOf(k);
  // month on the phone: a tap on a day shows it in the list below
  const pick = k => {
    const n = Math.sign(diffDays(cur.slice(0, 8) + '01', k.slice(0, 8) + '01'));
    if (n) slide(n, k); else { cur = k; haptic(); paintHead(); draw(); }
  };
  const near = (n, k = shift(cur, n)) => { if (!has(n, k)) build(idx + n, k); };
  // the neighbours are drawn while nothing moves, one at a time
  function prepare() {
    clearTimeout(idle);
    idle = setTimeout(() => {
      if (busy() || !el.isConnected) return;
      const n = [1, -1].find(d => !has(d));
      if (n) { near(n); prepare(); }
    }, 60);
  }
  function draw() {
    if (!el.isConnected) return;
    // never swap a page under the finger or in mid-flight
    if (busy()) { stale = true; return; }
    stale = false;
    pages.forEach(b => b.remove()); pages.clear();
    idx = 0; put(0);
    build(0, cur).classList.add('cal-body');
    prepare();
  }
  function settled() {
    anim = null;
    put(-idx * pitch());
    if (stale) return draw();
    pages.forEach((b, i) => { if (Math.abs(i - idx) > 1) { b.remove(); pages.delete(i); } });
    prepare();
  }
  // glide to the page in view; `v` is the finger's speed in px per ms
  function settle(v = 0) {
    const to = -idx * pitch(), dist = to - x;
    if (Math.abs(dist) < 1 || reduced()) return settled();
    const ms = Math.min(420, Math.max(220, 240 + Math.abs(dist) * .35 - Math.abs(v) * 60));
    // the curve starts as fast as the finger was, so nothing jerks on release
    const rise = Math.min(1, Math.max(.12, .3 * v * ms / dist));
    const a = anim = track.animate([{ transform: `translate3d(${x}px,0,0)` }, { transform: `translate3d(${to}px,0,0)` }], { duration: ms, easing: `cubic-bezier(.3,${v ? rise.toFixed(3) : .6},.25,1)`, fill: 'forwards' });
    a.onfinish = () => { if (anim !== a) return; put(to); a.cancel(); settled(); };
  }
  // stop a glide where it is right now
  function hold() {
    if (!anim) return;
    const a = anim, m = new DOMMatrixReadOnly(getComputedStyle(track).transform);
    anim = null; put(m.m41); a.cancel();
  }
  function slide(n, k, v = 0) {
    if (x0 != null || dragging) return;
    hold();
    near(n, k);
    pages.get(idx).classList.remove('cal-body'); pages.get(idx).inert = true;
    idx += n; cur = k;
    pages.get(idx).classList.add('cal-body'); pages.get(idx).inert = false;
    paintHead();
    settle(v);
  }

  // swipe sideways to the next week or month
  let x0 = null, y0 = 0, from = 0, side = 0, track0 = [], caught = false;
  stage.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !e.isPrimary || dragging) return;
    caught = !!anim;
    hold();
    x0 = e.clientX; y0 = e.clientY; from = x; side = caught ? 1 : 0; track0 = [[e.timeStamp, e.clientX]];
  });
  stage.addEventListener('pointermove', e => {
    if (x0 == null || !e.isPrimary) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (!side) {
      if (Math.hypot(dx, dy) < 8) return;
      side = Math.abs(dx) > Math.abs(dy) ? 1 : -1;
      // leave out the distance it took to notice, or the page would jump
      x0 += Math.sign(dx) * Math.min(8, Math.abs(dx));
    }
    if (side < 0) return;
    track0.push([e.timeStamp, e.clientX]);
    while (track0.length > 2 && e.timeStamp - track0[0][0] > 90) track0.shift();
    const w = pitch(), at = -idx * w, v = Math.max(at - w, Math.min(at + w, from + e.clientX - x0));
    if (v !== at) near(v < at ? 1 : -1);
    put(v);
  });
  const lift = e => {
    if (x0 == null || !e.isPrimary) return;
    x0 = null;
    const moved = side > 0;
    if (moved) {
      // the finger moved: the tap that follows must not open anything
      const stop = c => { c.stopPropagation(); c.preventDefault(); };
      stage.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => stage.removeEventListener('click', stop, { capture: true }), 60);
      const [t0, a] = track0[0], [t1, b] = track0[track0.length - 1];
      // a finger that rested before letting go has no speed
      const v = t1 > t0 && e.timeStamp - t1 < 60 ? (b - a) / (t1 - t0) : 0;
      const w = pitch(), off = x + idx * w, far = Math.abs(x - from) > 8;
      // a flick turns the page, unless it only takes back the way so far; so does a
      // third of the way. Caught in mid-glide, a tap just lets it arrive.
      let n = 0;
      if (e.type === 'pointerup' && far) {
        if (Math.abs(v) > .3) n = caught || v * off > 0 ? (v < 0 ? 1 : -1) : 0;
        else if (Math.abs(off) > w * (caught ? .5 : .33)) n = off < 0 ? 1 : -1;
      }
      if (n) slide(n, shift(cur, n), v); else settle(v);
    } else if (stale) draw();
    else prepare();
  };
  stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift);

  const onKey = e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, select, textarea') || document.querySelector('.overlay, .menu-wrap')) return;
    ({ ArrowLeft: () => step(-1), ArrowRight: () => step(1), h: toToday, w: () => setView('week'), m: () => setView('month') })[e.key]?.();
  };
  addEventListener('keydown', onKey);
  let size = '';
  const ro = new ResizeObserver(() => { const s = stage.clientWidth + 'x' + stage.clientHeight; if (s === size || !stage.clientHeight) return; size = s; hold(); draw(); });
  ro.observe(stage);
  const onWide = () => render();
  wide.addEventListener('change', onWide);
  // the line for "now" moves on, and midnight moves "today"
  const tick = setInterval(() => { if (!document.hidden && !busy()) { if (curDay !== today()) { if (cur === curDay) cur = today(); curDay = today(); render(); } else if (view === 'week' && monday(cur) === monday(today())) draw(); } }, 60000);

  const redraw = debounce(() => draw(), 60);
  setTimeout(render, 0); // measured once it is in the page
  render();
  return { el, update: redraw, onLocal: redraw, create, today: toToday, destroy() { removeEventListener('keydown', onKey); ro.disconnect(); wide.removeEventListener('change', onWide); clearInterval(tick); clearTimeout(idle); } };
}

const evBtn = (e, cls, jump, ...kids) => h('button', { class: `ev ${colorOf(e)}${cls ? ' ' + cls : ''}${e.kind === 'feiertag' ? ' holiday' : ''}`, title: `${e.title}, ${timeText(e)}`, onclick: x => { x.stopPropagation(); openEntry(e, jump); } }, kids);
const nowMins = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const endMins = e => (!e.to ? mins(e.from) : e.to <= e.from ? 1440 : mins(e.to));

// ---------- week, phone: seven rows share the height by how full each day is ----------
const T0 = 7 * 60, T1 = 23 * 60;
function weekRows(box, cur, onDay, jump) {
  const mon = monday(cur), t = today(), GAP = 3;
  const days = agenda(mon, 7).map((evs, i) => ({ k: addDays(mon, i), i, evs }));
  let H = box.clientHeight - 15, PAD = 16, MIN = 44, tight = false;
  const lines = (n, one) => (n <= one ? n : Math.ceil(n / 2));
  const need = (d, one, lh) => { const n = lines(d.evs.length, one); return Math.max(MIN, n ? n * lh + (n - 1) * GAP + PAD : 0); };
  const total = (one, lh) => days.reduce((s, d) => s + need(d, one, lh), 0);
  // short screens: drop the hour scale and put weekday and date on one line, before hiding anything
  if (total(1, 18) > H || (total(2, 22) > H && H < 480)) { tight = true; H += 15; PAD = 13; MIN = 32; }
  // one entry per line as long as that stays comfortable, then two side by side
  let one = 1, lh = 17;
  search: for (const [o, floor] of [[4, 25], [3, 24], [2, 23], [1, 17]]) for (let l = 32; l >= floor; l--) if (total(o, l) <= H) { one = o; lh = l; break search; }
  let hs = days.map(d => need(d, one, lh));
  const sum = hs.reduce((a, b) => a + b, 0), over = sum > H;
  if (over) {
    // a very full week: quiet days keep their height, the full ones give way evenly
    const spare = hs.map(x => x - MIN), all = spare.reduce((a, b) => a + b, 0), cut = sum - H;
    hs = all > 0 ? hs.map((x, i) => x - cut * spare[i] / all) : hs.map(x => x * H / sum);
  } else hs = hs.map(x => x + (H - sum) / 7);
  const pos = m => Math.min(100, Math.max(0, (m - T0) / (T1 - T0) * 100));
  box.append(h('div', { class: 'wk' + (tight ? ' tight' : ''), style: { gridTemplateRows: hs.map(x => x + 'px').join(' ') } }, days.map((d, i) => {
    const two = d.evs.length > one, cap = over ? Math.max(1, Math.floor((hs[i] - PAD + GAP) / (lh + GAP))) * (two ? 2 : 1) : 99;
    const show = d.evs.length > cap ? d.evs.slice(0, cap - 1) : d.evs;
    return h('div', { class: 'wk-day' + (d.k === t ? ' today' : d.k < t ? ' past' : '') + (i > 4 ? ' we' : ''), role: 'button', tabIndex: 0, 'aria-label': fmt(d.k, { weekday: 'long', day: 'numeric', month: 'long' }), onclick: () => onDay(d.k), onkeydown: x => { if (x.key === 'Enter' && x.target === x.currentTarget) onDay(d.k); } },
      h('div', { class: 'wk-date' }, h('span', {}, WD[i]), h('b', {}, +d.k.slice(8))),
      h('div', { class: 'wk-evs' + (two ? ' two' : '') },
        show.map(e => { const el = evBtn(e, '', jump, mark(e, 13), !isBar(e) ? h('span', { class: 't' }, two ? e.from : timeText(e)) : null, h('span', { class: 'n' }, e.title), !two && e.loc ? h('span', { class: 'loc' }, e.loc) : null); el.style.height = lh + 'px'; return el; }),
        show.length < d.evs.length ? h('span', { class: 'wk-more', style: { lineHeight: lh + 'px' } }, `+${d.evs.length - show.length} weitere`) : null),
      h('div', { class: 'strip' }, d.evs.filter(e => !isBar(e)).map(e => { const a = pos(mins(e.from) - (e.to ? 0 : 20)), b = pos(endMins(e)); return h('i', { class: colorOf(e), style: { left: Math.min(98.5, a) + '%', width: Math.max(1.5, b - a) + '%' } }); }),
        d.k === t ? h('u', { style: { left: pos(nowMins()) + '%' } }) : null));
  })));
  if (!tight) box.append(h('div', { class: 'wk-axis' }, [8, 12, 16, 20].map(q => h('span', { style: { left: pos(q * 60) + '%' } }, q + ' Uhr'))));
}

// ---------- week, wide: hours stretch so the whole day fits ----------
function weekGrid(box, cur, { onDay, create, jump, setDragging }) {
  const mon = monday(cur), t = today(), lists = agenda(mon, 7), days = lists.map((_, i) => addDays(mon, i));
  const segs = lanes(days, lists, isBar), most = Math.max(0, ...segs.map(s => s.lane + 1));
  // the bars on top never take more than a third of the height
  const rows = Math.min(most, Math.max(2, Math.floor(box.clientHeight / 3 / 25)));
  const hidden = days.map((_, i) => segs.filter(s => s.i <= i && i < s.i + s.n && s.lane >= rows).length);
  const cut = hidden.some(Boolean) ? rows - 1 : rows;
  const timed = lists.map(l => l.filter(e => !isBar(e)).map(e => { const b = endMins(e); return { e, a: e.to ? mins(e.from) : Math.max(0, b - 30), b: Math.max(b, 30) }; }));
  const flat = timed.flat();
  const h0 = Math.min(8, ...flat.map(x => Math.floor(x.a / 60))), h1 = Math.max(20, ...flat.map(x => Math.ceil(x.b / 60)));
  const area = h('div', { class: 'wg-main' });
  box.append(h('div', { class: 'wg' },
    h('div', { class: 'wg-row wg-hd' }, h('span'), days.map((k, i) => h('button', { class: k === t ? 'today' : '', 'aria-label': fmt(k, { weekday: 'long', day: 'numeric', month: 'long' }), onclick: () => onDay(k) }, WD[i], h('b', {}, +k.slice(8))))),
    h('div', { class: 'wg-all', style: { height: rows ? rows * 25 + 4 + 'px' : '0' } },
      segs.filter(s => s.lane < cut).map(s => place(evBtn(s.e, '', jump, mark(s.e, 13), h('span', { class: 'n' }, s.e.title)), s, s.lane * 25)),
      cut < rows ? days.map((k, i) => { const n = segs.filter(s => s.i <= i && i < s.i + s.n && s.lane >= cut).length; return n ? h('button', { class: 'mo-more', style: { left: `calc(${i / 7 * 100}% + 9px)`, top: cut * 25 + 4 + 'px' }, onclick: () => onDay(k) }, `+${n} weitere`) : null; }) : null),
    area));
  const H = area.clientHeight - 8, pm = H / ((h1 - h0) * 60), y = m => 4 + (m - h0 * 60) * pm;
  // on low windows only every second hour gets a number
  const every = pm * 60 < 17 ? 2 : 1;
  for (let q = h0; q <= h1; q++) area.append(h('div', { class: 'wg-h', style: { top: y(q * 60) + 'px' } }, q === h1 || (q - h0) % every ? null : h('span', {}, hhmm(q * 60))));
  const cols = h('div', { class: 'wg-cols' });
  days.forEach((k, i) => {
    const col = h('div', { class: 'wg-col' + (k === t ? ' today' : ''), onclick: x => {
      const m = Math.max(0, Math.min(1410, Math.floor(((x.clientY - col.getBoundingClientRect().top - 4) / pm + h0 * 60) / 30) * 30));
      create({ date: k, from: hhmm(m), to: hhmm(Math.min(m + 60, 1439)) });
    } });
    // overlapping entries share the column
    let group = [], end = -1;
    const flush = () => { const n = Math.max(0, ...group.map(g => g.c + 1)); group.forEach(g => { g.w = 1 / n; }); group = []; };
    timed[i].sort((p, q) => p.a - q.a || q.b - p.b).forEach(s => { if (s.a >= end) flush(); const used = new Set(group.filter(g => g.b > s.a).map(g => g.c)); s.c = 0; while (used.has(s.c)) s.c++; group.push(s); end = Math.max(end, s.b); });
    flush();
    timed[i].forEach(s => {
      const ht = Math.max(19, (s.b - s.a) * pm - 2), line = ht < 38, e = s.e;
      // a narrow column has room for one of the two: the place already tells the time
      const slim = (area.clientWidth - 48) / 7 * s.w < 118;
      const el = evBtn(e, line ? 'line' : '', jump, line ? mark(e, 13) : null, line && slim ? null : h('span', { class: line ? 't' : 'n' }, line ? e.from : [mark(e, 13), e.title]),
        line ? h('span', { class: 'n' }, e.title) : s.w < 1 && ht < 54 ? null : h('span', { class: 't' }, s.w < 1 ? e.from : timeText(e)),
        ht > 66 && e.loc ? h('span', { class: 'loc' }, e.loc) : null);
      Object.assign(el.style, { top: y(s.a) + 1 + 'px', height: ht + 'px', left: `calc(${s.c * s.w * 100}% + 2px)`, width: `calc(${s.w * 100}% - 5px)` });
      if (s.w < 1) el.classList.add('narrow');
      dragMove(el, s, i, pm, cols, setDragging);
      col.append(el);
    });
    if (k === t) { const m = nowMins(); if (m >= h0 * 60 && m <= h1 * 60) col.append(h('div', { class: 'wg-now', style: { top: y(m) + 'px' } })); }
    cols.append(col);
  });
  area.append(cols);
}
// move an entry to another time or day; a series is only changed in its form
function dragMove(el, s, i, pm, cols, setDragging) {
  const e = s.e;
  if (e.repeat || endMins(e) === 1440) return;
  el.classList.add('can-drag');
  el.addEventListener('pointerdown', p => {
    if (p.button || p.pointerType === 'touch') return;
    const px = p.clientX, py = p.clientY, cw = cols.clientWidth / 7, end = endMins(e), start = mins(e.from);
    let dm = 0, dd = 0, moved = false;
    el.setPointerCapture(p.pointerId);
    const mv = q => {
      if (!moved && Math.hypot(q.clientX - px, q.clientY - py) < 5) return;
      if (!moved) { moved = true; setDragging(true); el.classList.add('drag'); }
      dm = Math.max(-start, Math.min(1439 - end, Math.round((q.clientY - py) / pm / 15) * 15));
      dd = Math.max(-i, Math.min(6 - i, Math.round((q.clientX - px) / cw)));
      el.style.transform = `translate3d(${dd * cw}px,${dm * pm}px,0)`;
    };
    const up = q => {
      el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      setDragging(false);
      if (!moved) return;
      const stop = c => { c.stopImmediatePropagation(); c.preventDefault(); };
      el.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 60);
      if (q.type === 'pointercancel' || (!dm && !dd)) { el.classList.remove('drag'); el.style.transform = ''; return; }
      const was = { date: e.date, end: e.end || e.date, from: e.from, to: e.to || null };
      const now = { date: addDays(e.date, dd), end: addDays(was.end, dd), from: hhmm(start + dm), to: e.to ? hhmm(end + dm) : null };
      patchWhen(e, now);
      toast(`${e.title}: ${whenText({ ...e, ...now })}`, { label: 'Rückgängig', run: () => patchWhen(e, was) });
    };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
}

// ---------- lanes: bars that may run over several days ----------
function lanes(days, lists, want = () => true) {
  const out = [], seen = new Set(), top = e => (e.kind === 'feiertag' ? 0 : 1);
  lists.flatMap((l, i) => l.map((e, o) => ({ e, i, o, n: 1 }))).filter(({ e }) => want(e))
    .filter(s => {
      const span = spanOf(s.e); if (!span) return true;
      const id = s.e.id + s.e.day0; if (seen.has(id)) return false; seen.add(id);
      s.n = Math.min(days.length - s.i, diffDays(days[s.i], addDays(s.e.day0, span)) + 1);
      return true;
    })
    .sort((a, b) => (b.n > 1) - (a.n > 1) || a.i - b.i || top(a.e) - top(b.e) || a.o - b.o)
    .forEach(s => { s.lane = 0; while (out.some(o => o.lane === s.lane && o.i < s.i + s.n && s.i < o.i + o.n)) s.lane++; out.push(s); });
  return out;
}
const place = (el, s, top) => { Object.assign(el.style, { left: `calc(${s.i / 7 * 100}% + 2px)`, width: `calc(${s.n / 7 * 100}% - 3px)`, top: top + 'px' }); return el; };

const LIST_GAP = 8;
// ---------- month: every day says what is on ----------
function month(box, cur, onDay, jump, pick) {
  const first = cur.slice(0, 8) + '01', start = monday(first), last = keyOf(new Date(+cur.slice(0, 4), +cur.slice(5, 7), 0));
  const n = Math.ceil((diffDays(start, last) + 1) / 7), t = today(), all = agenda(start, n * 7);
  const W = wide.matches, CH = W ? 23 : 16, HEAD = W ? 32 : 26, TOP = W ? 32 : 26;
  const weeks = Array.from({ length: n }, (_, w) => { const days = WD.map((_, i) => addDays(start, w * 7 + i)); return { days, segs: lanes(days, all.slice(w * 7, w * 7 + 7)) }; });
  const mo = h('div', { class: 'mo' }, h('div', { class: 'mo-hd' }, WD.map(w => h('span', {}, w))));
  box.append(mo);
  let hs = weeks.map(() => (box.clientHeight - TOP) / n), list = 0;
  if (!W) {
    // phone: a week is as high as its fullest day, and what that saves shows the
    // day you tapped and what comes after it, written out
    const need = weeks.map(({ segs }) => Math.max(46, HEAD + 6 + CH * Math.max(0, ...segs.map(s => s.lane + 1))));
    list = Math.floor(box.clientHeight - TOP - need.reduce((a, b) => a + b, 0) - LIST_GAP);
    if (list >= 84) {
      const more = Math.min(10, (list - 84) / n * .4);
      hs = need.map(x => x + more); list -= more * n;
      box.classList.add('split'); mo.style.height = TOP + hs.reduce((a, b) => a + b, 0) + 'px';
      box.append(upNext(cur, list, onDay, jump));
    } else {
      // no room for the list: share what is left, and full weeks still get more
      list = 0;
      const spare = box.clientHeight - TOP - need.reduce((a, b) => a + b, 0), give = need.reduce((a, b) => a + b - 46, 0);
      hs = need.map(x => x + (spare >= 0 ? spare / n : spare * (x - 46) / give));
    }
  }
  const out = k => k.slice(0, 7) !== cur.slice(0, 7);
  for (let w = 0; w < n; w++) {
    const { days, segs } = weeks[w], cap = Math.max(1, Math.floor((hs[w] - HEAD) / CH));
    const load = days.map((_, i) => segs.filter(s => s.i <= i && i < s.i + s.n));
    const full = load.map(l => l.some(s => s.lane >= cap));
    const vis = s => { for (let i = s.i; i < s.i + s.n; i++) if (full[i] && s.lane >= cap - 1) return false; return true; };
    const row = h('div', { class: 'mo-week' }, days.map((k, i) => h('button', { class: 'mo-day' + (k === t ? ' today' : '') + (list && k === cur ? ' sel' : '') + (out(k) ? ' out' : '') + (i > 4 ? ' we' : ''), 'aria-label': fmt(k, { weekday: 'long', day: 'numeric', month: 'long' }) + (all[w * 7 + i].length ? ': ' + all[w * 7 + i].map(e => e.title).join(', ') : ''), onclick: () => (list && k !== cur ? pick(k) : onDay(k)) }, h('b', {}, +k.slice(8)))));
    if (!W) row.style.flex = `0 0 ${hs[w]}px`;
    segs.forEach(s => { s.top = s.lane; s.size = 1; });
    // phone: where a day has room to spare, long titles get a second line
    // (between words only, so a single long word stays on one)
    if (!W) load.forEach((l, i) => {
      if (full[i]) return;
      const bars = l.filter(s => s.n > 1), one = l.filter(s => s.n === 1).sort((a, b) => a.lane - b.lane);
      let at = Math.max(0, ...bars.map(s => s.lane + 1)), spare = cap - at - one.length;
      if (spare <= 0) return;
      one.forEach(s => { s.top = at; if (spare > 0 && s.e.title.length > 7 && /\s/.test(s.e.title.trim())) { s.size = 2; spare--; } at += s.size; });
    });
    segs.filter(vis).forEach(s => {
      const cls = [s.size > 1 ? 'wrap' : '', out(days[s.i]) && out(days[s.i + s.n - 1]) ? 'out' : ''].filter(Boolean).join(' ');
      const el = evBtn(s.e, cls, jump, W || s.n > 1 || s.e.kind === 'geburtstag' ? mark(s.e, W ? 13 : 11) : null, W && !isBar(s.e) ? h('span', { class: 't' }, s.e.from) : null, h('span', { class: 'n' }, s.e.title));
      el.style.height = CH * s.size - 2 + 'px';
      // phone: too small to hit, so the whole day is the target
      if (!W) { el.tabIndex = -1; el.setAttribute('aria-hidden', 'true'); }
      row.append(place(el, s, HEAD + s.top * CH));
    });
    full.forEach((f, i) => { if (f) row.append(h('span', { class: 'mo-more', style: { left: `calc(${i / 7 * 100}% + ${W ? 9 : 0}px)`, width: 100 / 7 + '%', top: HEAD + (cap - 1) * CH + 'px' } }, `+${load[i].filter(s => !vis(s)).length}`)); });
    mo.append(row);
  }
}

// month, phone: the chosen day and what follows in the same month, as much as fits
function upNext(from, room, onDay, jump) {
  const ROW = 30, el = h('div', { class: 'mo-list', style: { maxHeight: room + 'px' } });
  let left = room - 10;
  for (const [i, evs] of agenda(from, new Date(+from.slice(0, 4), +from.slice(5, 7), 0).getDate() - +from.slice(8) + 1).entries()) {
    if (i && !evs.length) continue;
    const fits = Math.floor((left - 6) / ROW), k = addDays(from, i);
    if (fits < 1) break;
    const show = evs.slice(0, fits), rest = evs.length - show.length;
    el.append(h('div', { class: 'ml-day' + (k === today() ? ' today' : '') },
      h('button', { class: 'ml-date', 'aria-label': fmt(k, { weekday: 'long', day: 'numeric', month: 'long' }), onclick: () => onDay(k) }, WD[weekday(k)], h('b', {}, +k.slice(8))),
      h('div', {}, show.map(e => h('button', { class: `ml-ev ${colorOf(e)}`, onclick: () => (rest && e === show[fits - 1] ? onDay(k) : openEntry(e, jump)) }, h('i'), mark(e, 17), h('span', { class: 'n' }, e.title), h('span', { class: 't' }, isBar(e) ? (e.kind === 'feiertag' ? 'Feiertag' : 'Ganztägig') : timeText(e)), rest && e === show[fits - 1] ? h('span', { class: 'more' }, `+${rest}`) : null)),
        evs.length ? null : h('button', { class: 'ml-ev none', onclick: () => onDay(k) }, 'Nichts eingetragen'))));
    left -= Math.max(1, show.length) * ROW + 7;
    if (rest) break;
  }
  return el;
}

// ---------- sheets ----------
function openEntry(e, jump) {
  if (e.kind === 'feiertag') return toast(e.title);
  if (e.note) return go('#/i/' + e.note);
  const now = getEntry(e.id);
  if (now) editSheet({ ...now, day0: e.day0 || now.date }, now, jump);
}
function daySheet(k, jump) {
  const [evs] = agenda(k, 1);
  const s = sheet(h('div', {},
    h('div', { class: 'day-list' }, evs.length ? evs.map(e => h('button', { class: `day-ev ${colorOf(e)}`, onclick: () => { s.close(); openEntry(e, jump); } },
      icon(KINDS[e.kind].icon, 20), h('span', {}, h('b', {}, e.title), h('small', {}, [KINDS[e.kind].name, e.loc].filter(Boolean).join(' · '))),
      h('span', { class: 't' }, isBar(e) ? 'Ganztägig' : (e.kind === 'abgabe' && !e.to ? 'bis ' : '') + e.from, !isBar(e) && e.to ? [h('br'), e.to] : null))) : h('p', { class: 'day-none' }, 'Noch nichts eingetragen.')),
    h('button', { class: 'btn primary wide', onclick: () => { s.close(); editSheet({ date: k }, null, jump); } }, icon('plus', 18), 'Eintrag hinzufügen')),
  { title: fmt(k, { weekday: 'long', day: 'numeric', month: 'long' }) });
}

const row = (l, ...c) => h('div', { class: 'ef-row' }, h('span', {}, l), c);
const input = (type, value, lab) => h('input', { class: 'ef-in', type, value: value || '', 'aria-label': lab });
const options = (s, list, value) => { fill(s, list.map(([v, l]) => h('option', { value: String(v) }, l))); s.value = String(value ?? ''); if (s.selectedIndex < 0) s.selectedIndex = 0; };
const select = (list, value, lab) => { const s = h('select', { class: 'ef-in', 'aria-label': lab }); options(s, list, value); return s; };
const toggle = (on, lab, f) => { const b = h('button', { class: 'sw', type: 'button', role: 'switch', 'aria-label': lab, 'aria-checked': String(on), onclick: () => f(b.getAttribute('aria-checked') !== 'true') }); return b; };
const remindText = m => (m % 10080 === 0 ? `${m / 10080} Wochen vorher` : m % 1440 === 0 ? `${m / 1440} Tage vorher` : m % 60 === 0 ? `${m / 60} Std. vorher` : `${m} Min. vorher`);
// the choices, plus a value from an import that isn't one of them
const remindList = (whole, v) => { const l = whole ? REMIND_DAY : REMIND; return v === '' || v == null || l.some(x => x[0] === +v) ? l : [...l, [+v, remindText(+v)]]; };
const numOr = v => (v === '' ? null : +v);

// ---- repeating ----
const PRESETS = { d: { f: 'd', n: 1 }, wd: { f: 'w', n: 1, days: [0, 1, 2, 3, 4] }, w: { f: 'w', n: 1 }, w2: { f: 'w', n: 2 }, m: { f: 'm', n: 1 }, y: { f: 'y', n: 1 } };
const REPEAT = [['', 'Nie'], ['d', 'Täglich'], ['wd', 'Montag bis Freitag'], ['w', 'Wöchentlich'], ['w2', 'Alle 2 Wochen'], ['m', 'Monatlich'], ['y', 'Jährlich']];
function presetOf(r, date) {
  if (!r) return '';
  const days = r.days?.length === 1 && r.days[0] === weekday(date) ? undefined : r.days;
  const sig = x => JSON.stringify([x.f, x.n || 1, x.days || null, x.nth || null]);
  return Object.keys(PRESETS).find(p => sig(PRESETS[p]) === sig({ ...r, days })) || 'own';
}
function ruleText(r) {
  const n = r.n || 1, unit = { d: ['Täglich', 'Tage'], w: ['Wöchentlich', 'Wochen'], m: ['Monatlich', 'Monate'], y: ['Jährlich', 'Jahre'] }[r.f];
  const extra = r.days?.length ? ': ' + r.days.map(d => WD[d]).join(', ') : r.nth ? `: ${r.nth[0] < 0 ? 'letzter' : r.nth[0] + '.'} ${WD[r.nth[1]]}` : '';
  return (n === 1 ? unit[0] : `Alle ${n} ${unit[1]}`) + extra;
}
// a change to one round of a series: only this one, or all of them
function askScope(title, one, all) {
  const s = sheet(h('div', { class: 'ef' },
    h('button', { class: 'btn wide', onclick: () => { s.close(); one(); } }, 'Nur diesen Tag'),
    h('button', { class: 'btn wide', onclick: () => { s.close(); all(); } }, 'Die ganze Serie')), { title, cls: 'small' });
}

export function editSheet(seed, old, jump) {
  const day0 = old ? seed.day0 : seed.date, span0 = old ? spanOf(old) : 0;
  let kind = seed.kind || 'termin', col = seed.color || null, whole = old ? isWhole(old) : false, repeatOwn = old?.repeat && presetOf(old.repeat, old.date) === 'own' ? old.repeat : null;
  const title = h('input', { class: 'field', value: seed.title || '', placeholder: 'Titel', 'aria-label': 'Titel', autocomplete: 'off', enterKeyHint: 'done', maxLength: 300 });
  const date = input('date', day0, 'Datum'), end = input('date', addDays(day0, span0), 'Bis zum');
  const from = input('time', seed.from || '10:00', 'Von'), to = input('time', seed.to || (seed.from ? hhmm(Math.min(1439, mins(seed.from) + 60)) : '11:00'), 'Bis');
  const repeat = select([...REPEAT, ...(repeatOwn ? [['own', ruleText(repeatOwn)]] : [])], presetOf(old?.repeat, old?.date), 'Wiederholen');
  const until = input('date', old?.repeat?.until, 'Serie endet am');
  const remind = h('select', { class: 'ef-in', 'aria-label': 'Erinnerung' });
  options(remind, remindList(whole, old ? old.before : 60), old ? old.before : 60);
  const loc = h('input', { class: 'field', value: seed.loc || '', placeholder: 'Ort (optional)', 'aria-label': 'Ort', autocomplete: 'off', maxLength: 300 });
  const text = autogrow(h('textarea', { class: 'field', value: seed.text || '', placeholder: 'Notiz (optional)', 'aria-label': 'Notiz', rows: 1 }));
  const hint = h('div', { class: 'rm-hint', hidden: true });
  const sw = toggle(whole, 'Ganztägig', v => { setWhole(v); sync2(); });
  const dash = h('span', {}, '–'), rEnd = row('Bis', end), rTime = row('Uhrzeit', h('div', { class: 'ef-pair' }, from, dash, to)), rAll = row('Ganztägig', sw), rUntil = row('Endet am', until);
  // the reminder choices differ for whole days; keep the choice where both have it
  function setWhole(v) {
    if (v === whole) return;
    whole = v;
    const cur = numOr(remind.value), list = whole ? REMIND_DAY : REMIND;
    options(remind, list, cur == null ? '' : list.some(x => x[0] === cur) ? cur : whole ? (cur < 1440 ? 0 : 1440) : cur);
  }
  const types = h('div', { class: 'ef-types' }, PICK.map(t => h('button', { type: 'button', class: `ef-type g-${KINDS[t].color}`, 'data-t': t, onclick: () => {
    kind = t; col = null; haptic(6);
    if (!old) {
      setWhole(t === 'geburtstag' || t === 'reise');
      repeat.value = t === 'geburtstag' ? 'y' : '';
      remind.value = t === 'geburtstag' ? '0' : t === 'abgabe' || t === 'reise' ? '1440' : '60';
    } else if (t === 'geburtstag') setWhole(true);
    sync2();
  } }, icon(KINDS[t].icon, 17), KINDS[t].name)));
  const colors = h('div', { class: 'ef-colors' }, COLORS.map(c => h('button', { type: 'button', class: 'g-' + c, 'data-c': c, 'aria-label': 'Farbe ' + COLOR_LABEL[c], title: COLOR_LABEL[c], onclick: () => { col = c === KINDS[kind].color ? null : c; sync2(); } })));
  function sync2() {
    const bday = kind === 'geburtstag', due = kind === 'abgabe';
    types.childNodes.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === kind)));
    colors.childNodes.forEach(b => { const on = b.dataset.c === (col || KINDS[kind].color); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    sw.setAttribute('aria-checked', String(whole));
    rTime.hidden = whole; rEnd.hidden = bday || (!whole && !span0); rAll.hidden = bday;
    rTime.firstChild.textContent = due ? 'Fällig um' : 'Uhrzeit';
    to.hidden = dash.hidden = due;
    rUntil.hidden = !repeat.value || bday;
    title.placeholder = { geburtstag: 'Wer hat Geburtstag?', abgabe: 'Was ist fällig?', reise: 'Wohin?' }[kind] || 'Titel';
  }
  // moving the start keeps the length
  let lastDate = date.value, lastFrom = from.value;
  date.addEventListener('change', () => { if (isDay(date.value) && isDay(lastDate) && isDay(end.value)) end.value = addDays(end.value, diffDays(lastDate, date.value)); lastDate = date.value; });
  end.addEventListener('change', () => { if (isDay(end.value) && end.value < date.value) end.value = date.value; });
  from.addEventListener('change', () => { if (from.value && to.value && lastFrom) { const len = (mins(to.value) - mins(lastFrom) + 1440) % 1440 || 60; to.value = hhmm((mins(from.value) + len) % 1440); } lastFrom = from.value; });
  repeat.addEventListener('change', sync2);
  remind.addEventListener('change', () => { if (remind.value !== '') pushHint(hint, s); else hint.hidden = true; });

  function values() {
    const name = title.value.trim();
    if (!name) { title.focus(); toast('Ein Titel fehlt noch'); return null; }
    if (!isDay(date.value)) { date.focus(); return null; }
    const due = kind === 'abgabe', bday = kind === 'geburtstag';
    if (!whole && (!from.value || (!due && !to.value))) { (from.value ? to : from).focus(); return null; }
    const days = !rEnd.hidden && isDay(end.value) && end.value > date.value ? end.value : date.value;
    const r = repeat.value === 'own' ? { ...repeatOwn } : repeat.value ? structuredClone(PRESETS[repeat.value]) : null;
    if (r) { delete r.until; if (!bday && isDay(until.value) && until.value >= date.value) r.until = until.value; }
    return { title: name, kind, color: col, date: date.value, end: days, from: whole ? null : from.value, to: whole || due ? null : to.value, repeat: r, before: numOr(remind.value), loc: loc.value.trim(), text: text.value.trim() };
  }
  function save() {
    const v = values(); if (!v) return;
    s.close(); haptic(8);
    if (v.before != null) warnIfPushOff();
    const done = (msg, undo) => { jump?.(v.date); toast(msg, undo && { label: 'Rückgängig', run: undo }); };
    if (!old) { const it = saveEvent(null, v); return done(`${v.title} eingetragen`, () => db.remove(it.id)); }
    const before = structuredClone(db.get(old.id)); if (!before) return;
    const undo = () => db.update(old.id, it => { it.title = before.title; it.data = before.data; it.deleted = false; });
    const all = () => {
      // the form shows the tapped round; what it moved by moves the whole series
      const by = diffDays(day0, v.date), len = diffDays(v.date, v.end), start = v.repeat && old.repeat ? addDays(old.date, by) : v.date;
      saveEvent(old.id, { ...v, date: start, end: addDays(start, len), skip: v.repeat && old.skip?.length ? old.skip.map(k => addDays(k, by)) : null });
      done('Gesichert', undo);
    };
    const one = () => {
      const it = saveEvent(null, { ...v, repeat: null });
      skipDay(old.id, day0);
      done('Nur dieser Tag geändert', () => { db.remove(it.id); undo(); });
    };
    if (old.repeat && v.repeat && kind !== 'geburtstag') askScope('Was soll sich ändern?', one, all); else all();
  }
  function del() {
    s.close();
    const all = () => { const ids = db.remove(old.id); toast(`${old.title} gelöscht`, { label: 'Rückgängig', run: () => db.restore(ids) }); };
    const one = () => { skipDay(old.id, day0); toast('Nur dieser Tag gelöscht', { label: 'Rückgängig', run: () => db.update(old.id, it => { it.data.skip = (it.data.skip || []).filter(k => k !== day0); }) }); };
    if (old.repeat && kind !== 'geburtstag') askScope('Was soll weg?', one, all); else all();
  }
  title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
  const s = sheet(h('div', { class: 'ef' }, types, title,
    h('div', { class: 'ef-card' }, row('Datum', date), rEnd, rAll, rTime),
    h('div', { class: 'ef-card' }, row('Erinnerung', remind), row('Wiederholen', repeat), rUntil, row('Farbe', colors)), hint,
    loc, text,
    h('div', { class: 'ef-foot' }, old ? h('button', { class: 'btn del', 'aria-label': 'Löschen', title: 'Löschen', onclick: del }, icon('trash', 18)) : null,
      h('button', { class: 'btn primary', onclick: save }, old ? 'Sichern' : 'Eintragen'))),
  { title: old ? 'Eintrag bearbeiten' : 'Neuer Eintrag', cls: 'cal-sheet' });
  sync2();
  // the default reminder counts too: show at once if it couldn't arrive
  if (remind.value !== '') pushHint(hint, s);
  if (!old && matchMedia('(pointer: fine)').matches) setTimeout(() => title.focus(), 100);
}

// ---------- notes in the calendar ----------
const DURATIONS = [[30, '30 Min.'], [60, '1 Std.'], [120, '2 Std.'], [180, '3 Std.'], ['day', 'Ganzer Tag'], ['multi', 'Mehrere Tage']];
// the button under a note's title
export function noteCalButton(id) {
  const b = h('button', { class: 'note-cal', type: 'button', onclick: () => noteSheet(id, b.sync) });
  b.sync = () => { const c = db.get(id)?.data?.cal; b.classList.toggle('on', !!c); fill(b, icon('cal', 18), c ? whenText({ ...c, kind: 'notiz' }) : 'Im Kalender anzeigen'); };
  b.sync();
  return b;
}
function noteSheet(id, after) {
  const it = db.get(id); if (!it) return;
  const c = it.data.cal ? { ...it.data.cal } : null, span = c ? spanOf(c) : 0;
  const len = c && !isWhole(c) ? (c.to ? (mins(c.to) - mins(c.from) + 1440) % 1440 : 30) : null;
  let dur = c ? (len ?? (span ? 'multi' : 'day')) : 60;
  const list = typeof dur === 'number' && !DURATIONS.some(d => d[0] === dur) ? [[dur, dur % 60 ? `${dur} Min.` : `${dur / 60} Std.`], ...DURATIONS] : DURATIONS;
  const date = input('date', c?.date || addDays(today(), 1), 'Datum'), end = input('date', span ? c.end : addDays(date.value, 1), 'Bis zum'), from = input('time', c?.from || '18:00', 'Beginn');
  const remind = h('select', { class: 'ef-in', 'aria-label': 'Erinnerung' }), hint = h('div', { class: 'rm-hint', hidden: true });
  const timed = () => typeof dur === 'number';
  options(remind, remindList(!timed(), c?.before), c?.before);
  const rFrom = row('Beginn', from), rEnd = row('Bis', end);
  const chips = h('div', { class: 'du-chips' }, list.map(([v, l]) => h('button', { type: 'button', class: 'chip', 'data-v': v, onclick: () => {
    const was = timed(); dur = v;
    if (was !== timed()) { const r = numOr(remind.value); options(remind, timed() ? REMIND : REMIND_DAY, r == null ? '' : timed() ? r : r < 1440 ? 0 : r); }
    draw();
  } }, l)));
  function draw() { chips.childNodes.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(dur)))); rFrom.hidden = !timed(); rEnd.hidden = dur !== 'multi'; }
  date.addEventListener('change', () => { if (isDay(date.value) && end.value <= date.value) end.value = addDays(date.value, 1); });
  remind.addEventListener('change', () => { if (remind.value !== '') pushHint(hint, s); else hint.hidden = true; });
  const save = () => {
    if (!isDay(date.value)) return date.focus();
    if (timed() && !from.value) return from.focus();
    const w = { date: date.value, end: dur === 'multi' && end.value > date.value ? end.value : date.value, from: timed() ? from.value : null, to: timed() ? hhmm((mins(from.value) + dur) % 1440) : null, before: numOr(remind.value) };
    setNoteCal(id, w); s.close(); after?.(); haptic(8);
    if (w.before != null) warnIfPushOff();
    toast('Steht im Kalender', { label: 'Ansehen', run: () => go('#/kalender/' + w.date) });
  };
  const s = sheet(h('div', { class: 'ef' }, h('div', { class: 'ef-label' }, 'Dauer'), chips,
    h('div', { class: 'ef-card' }, row('Datum', date), rEnd, rFrom, row('Erinnerung', remind)), hint,
    h('div', { class: 'ef-foot' }, c ? h('button', { class: 'btn', onclick: () => { setNoteCal(id, null); s.close(); after?.(); toast('Nicht mehr im Kalender', { label: 'Rückgängig', run: () => { setNoteCal(id, c); after?.(); } }); } }, 'Entfernen') : null,
      h('button', { class: 'btn primary', onclick: save }, c ? 'Sichern' : 'Im Kalender anzeigen'))), { title: `„${displayTitle(it)}“ im Kalender`, cls: 'cal-sheet' });
  draw();
  if (remind.value !== '') pushHint(hint, s);
}

// ---------- menu, import, export ----------
function moreMenu(anchor) {
  const hol = showHolidays();
  menu(anchor, [
    { icon: 'star', label: hol ? 'Feiertage ausblenden' : 'Feiertage zeigen', run: () => db.updatePrefs(p => { p.calHolidays = !hol; }) },
    { icon: 'download', label: 'Kalender importieren …', run: importSheet },
    { icon: 'upload', label: 'Kalender exportieren', run: exportIcs },
  ]);
}
export function exportIcs() {
  const list = entries();
  if (!list.length) return toast('Noch nichts im Kalender');
  download(`hive-kalender-${today()}.ics`, toIcs(list, e => KINDS[e.kind].name), 'text/calendar');
}
const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (Math.imul(a, 33) ^ c) >>> 0; b = (Math.imul(b, 31) + c) >>> 0; } return a.toString(36) + b.toString(36); };
// The id comes from the file's own id: reading a newer export of the same
// calendar updates the entries instead of doubling them.
function toItem({ title, rid, cancelled, ...d }, i) {
  const key = d.uid ? d.uid + (rid ? '|' + rid : '') : [title, d.date, d.from, i].join('|');
  const own = d.uid.match(/^([\w-]+)@hive$/)?.[1];
  const data = Object.fromEntries(Object.entries({ ...d, tz: myZone() }).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length)));
  const now = Date.now();
  return { id: own && !rid && !own.startsWith('n-') ? own : 'ev-' + hash(key), type: 'event', parent: null, title: title.slice(0, 300), pinned: false, color: null, icon: null, order: now, created: now, updated: now, deleted: false, data };
}
export function importSheet() {
  const file = h('input', { type: 'file', accept: '.ics,text/calendar', hidden: true, multiple: true, onchange: async () => {
    const files = [...file.files]; if (!files.length) return;
    const found = [], notes = { simplified: 0, skipped: 0 };
    for (const f of files) { try { const r = parseIcs(await f.text(), myZone()); found.push(...r.events); notes.simplified += r.simplified; notes.skipped += r.skipped; } catch { notes.skipped++; } }
    // a note exported from Hive is still a note here: don't add a second copy
    const list = found.filter(e => !/^n-[\w-]+@hive$/.test(e.uid));
    if (!list.length) return fill(box, h('p', { class: 'day-none' }, found.length ? 'Diese Einträge sind schon da.' : 'In der Datei stehen keine Termine. Gebraucht wird eine .ics-Datei.'), pick);
    list.sort((a, b) => a.date.localeCompare(b.date));
    const t = today(), future = list.filter(e => e.repeat ? !e.repeat.until || e.repeat.until >= t : (e.end || e.date) >= t);
    const run = l => {
      const items = l.map(toItem), was = new Map(items.map(i => [i.id, structuredClone(db.getRaw(i.id))]));
      db.importAll(items); s.close(); sync.syncNow();
      toast(`${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'} importiert`, { label: 'Rückgängig', run: () => items.forEach(i => { const b = was.get(i.id); db.update(i.id, b ? { title: b.title, data: b.data, deleted: b.deleted } : { deleted: true }); }) });
    };
    fill(box,
      h('p', { class: 'imp-sum' }, h('b', {}, `${list.length} ${list.length === 1 ? 'Eintrag' : 'Einträge'}`), ` von ${fmt(list[0].date, { month: 'long', year: 'numeric' })} bis ${fmt(list.at(-1).date, { month: 'long', year: 'numeric' })}`),
      notes.simplified ? h('p', { class: 'day-none' }, `${notes.simplified} davon ${notes.simplified === 1 ? 'hat' : 'haben'} eine Wiederholung, die Hive nicht kennt. ${notes.simplified === 1 ? 'Er kommt' : 'Sie kommen'} nur einmal hinein, am ersten Tag.`) : null,
      h('button', { class: 'btn primary wide', onclick: () => run(list) }, 'Alle importieren'),
      future.length && future.length < list.length ? h('button', { class: 'btn wide', onclick: () => run(future) }, `Nur ab heute (${future.length})`) : null);
  } });
  const pick = h('button', { class: 'btn primary wide', onclick: () => file.click() }, icon('download', 18), 'Datei auswählen');
  const box = h('div', { class: 'ef' },
    h('p', { class: 'imp-help' }, 'Wähle eine Kalenderdatei (.ics). Aus dem Google Kalender bekommst du sie am PC unter Einstellungen, „Importieren & Exportieren“, „Exportieren“. Die geladene ZIP-Datei vorher entpacken.'),
    pick);
  const s = sheet(h('div', {}, box, file), { title: 'Kalender importieren', cls: 'cal-sheet' });
}

// ---------- search ----------
// entries whose title, place or note match; the next or most recent day first
export function searchEntries(terms, fold) {
  const t = today();
  return entries().filter(e => !e.note).map(e => ({ e, f: fold([e.title, e.loc, e.text].filter(Boolean).join('\n')) })).filter(x => terms.every(q => x.f.includes(q)))
    .map(({ e }) => {
      const next = e.repeat && e.date < t ? nextRound(e, t) : null;
      return { e, day: next || e.date };
    }).sort((a, b) => (a.day < t) - (b.day < t) || Math.abs(diffDays(t, a.day)) - Math.abs(diffDays(t, b.day)));
}
