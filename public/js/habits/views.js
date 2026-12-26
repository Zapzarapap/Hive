// The Habits tab: today's habits on top (week view one tap away), running
// challenges as a slim card above them, counters below. Statistics sit
// behind the chart icon at the top right; each habit, counter and challenge
// has its own page with the details.
import * as db from '../db.js';
import { h, icon, fill, sheet, toast, menu, confirmSheet, haptic, popCheck, emptyState, flipSnapshot, flipPlay, animate, reduced, debounce, COLOR_NAME } from '../ui.js';
import { page, iconBtn, go } from '../shell.js';
import * as L from './logic.js';
import { warnIfPushOff } from '../reminders.js';
import { importSheet, hasLocalPixelhabits } from './import.js';

const { key, parse, addDays, todayKey, thisMonday, fmtNum } = L;
const store = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
// what the tab shows survives leaving it
const ui = { mode: store('hive-habit-mode', 'today'), week: null, span: store('hive-habit-span', '3m') };

const CHECK = 'M5 12.5l4.5 4.5L19 7.5';
const checkSvg = (size = 18) => h('svg:svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'hb-tick' }, h('svg:path', { d: CHECK }));
const crossSvg = (size = 14) => h('svg:svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'hb-cross' }, h('svg:path', { d: 'M7 7l10 10M17 7 7 17' }));
const plural = (n, one, many) => `${fmtNum(n)} ${n === 1 ? one : many}`;
const longDate = d => `${L.DAYS_LONG[(d.getDay() + 6) % 7]}, ${d.getDate()}. ${L.MONTHS_LONG[d.getMonth()]}`;

// ---------- one day's cell (week rows, week grid, detail page) ----------
function cellState(hb, k, st) {
  const today = todayKey();
  if (L.isDone(hb, k)) return 'done';
  if (k > today) return L.isPaused(hb, k) ? 'future paused' : 'future';
  if (k < hb.data.created) return 'pre';
  if (L.isPaused(hb, k)) return 'paused';
  if (L.isMiss(hb, k)) return 'miss';
  if (st === 'fail' && k < today) return 'soft';
  return 'open';
}
// the small week in "Heute" only shows: too narrow to tap, ticking other days is in "Woche"
const dayMark = (hb, k, st) => h('span', { class: `hb-cell xs ${cellState(hb, k, st)}${k === todayKey() ? ' today' : ''}` }, h('i', { class: 'hx' }));
function dayCell(hb, k, st, { size = 'sm', onToggle } = {}) {
  const cls = cellState(hb, k, st);
  const lock = k > todayKey() || (hb.data.neg && k < hb.data.created);
  const label = `${L.fmtDate(k)}: ${{ done: hb.data.neg ? 'sauber' : 'erledigt', miss: hb.data.neg ? 'Ausrutscher' : 'verpasst', paused: 'pausiert', soft: 'Wochenziel verfehlt' }[cls.split(' ')[0]] || 'offen'}`;
  return h('button', {
    class: `hb-cell ${size} ${cls}${k === todayKey() ? ' today' : ''}`, disabled: lock, 'aria-label': label, title: label, 'data-day': k,
    onclick: e => { e.stopPropagation(); const on = L.toggleDay(L.getAny(hb.id), k); haptic(on ? 10 : 6); onToggle?.(k, on); },
  }, h('i', { class: 'hx' }, cls === 'done' ? checkSvg(size === 'lg' ? 18 : 14) : null));
}
const weekKeys = mon => Array.from({ length: 7 }, (_, i) => key(addDays(mon, i)));

// the line under a habit's name
function habitMeta(hb, ev) {
  const p = L.openPause(hb);
  if (p && p.from <= todayKey()) return [icon('pause', 12), 'pausiert'];
  if (hb.data.neg) return ev.slips ? `${plural(ev.slips, 'Ausrutscher', 'Ausrutscher')} diese Woche${hb.data.limit ? ` · ${hb.data.limit} erlaubt` : ''}` : 'sauber diese Woche';
  if (hb.data.free) return ev.done ? `${ev.done}× diese Woche` : 'ohne Ziel';
  const st = L.habitStats(hb);
  const streak = st.cur > 1 ? ` · ${st.cur} Wochen in Folge` : '';
  if (ev.state === 'ok') return [`${ev.done} von ${ev.target}`, h('span', { class: 'hb-okmark' }, ' · geschafft'), streak];
  return `${ev.done} von ${ev.target} diese Woche` + streak;
}

// ---------- the tab ----------
export function habitsView(rootActions = []) {
  const statsBtn = iconBtn('chart', 'Statistik', () => go('#/habitstats'));
  const newBtn = iconBtn('plus', 'Neu', newSheet, 'only-desktop');
  const pg = page({ title: 'Habits', actions: [statsBtn, ...rootActions, newBtn], cls: 'area-page habits-page', tab: true });
  const sub = h('p', { class: 'rc-sub' });
  const content = h('div', { class: 'group-content hb-content' });
  const fab = h('button', { class: 'fab', 'aria-label': 'Neu', onclick: newSheet }, icon('plus', 26));
  pg.body.append(h('div', { class: 'group-wrap' },
    h('div', { class: 'area-head' }, h('span', { class: 'area-ic big' }, icon('habit', 24)), h('div', {}, h('h1', { class: 'large-title' }, 'Habits'), sub)),
    content));
  pg.el.append(fab);
  let day = todayKey();

  const modeSeg = () => h('div', { class: 'seg hb-mode', role: 'tablist' }, [['today', 'Heute'], ['week', 'Woche']].map(([v, l]) =>
    h('button', { role: 'tab', 'aria-selected': ui.mode === v, onclick: () => { if (ui.mode === v) return; ui.mode = v; keep('hive-habit-mode', v); ui.week = null; build(); } }, l)));

  function todayRows(list) {
    const mon = parse(thisMonday()), keys = weekKeys(mon), today = todayKey();
    return h('div', { class: 'rows hb-rows' }, list.map(hb => {
      const ev = L.weekEval(hb, mon);
      const paused = L.pausedNow(hb);
      const done = L.isDone(hb, today);
      const check = h('button', {
        class: 'hb-check' + (done ? ' on' : '') + (hb.data.neg ? ' neg' : '') + (hb.data.neg && L.isSlip(hb, today) ? ' slip' : ''), disabled: paused,
        'aria-pressed': String(hb.data.neg ? L.isSlip(hb, today) : done),
        'aria-label': hb.data.neg ? `${hb.title}: heute ${L.isSlip(hb, today) ? 'ausgerutscht' : 'sauber'}` : `${hb.title} heute erledigt`,
        onclick: () => {
          const on = L.toggleDay(L.getAny(hb.id), today);
          haptic(on ? 12 : 6);
          build();
          const el = content.querySelector(`[data-key="h${hb.id}"] .hb-check`);
          if (on || hb.data.neg) popCheck(el);
          if (on && !hb.data.neg) celebrate(hb);
        },
      }, hb.data.neg && L.isSlip(hb, today) ? crossSvg(16) : checkSvg(20));
      return h('div', { class: `hb-row g-${hb.data.color || 'stone'}${paused ? ' paused' : ''}`, 'data-key': 'h' + hb.id },
        check,
        h('a', { class: 'hb-main', href: '#/habit/' + hb.id },
          h('span', { class: 'hb-name' }, hb.title || 'Habit'),
          h('span', { class: 'hb-meta' }, habitMeta(hb, ev), hb.data.remind && !hb.data.neg && !done ? h('span', { class: 'hb-rem' }, icon('bell', 11), hb.data.remind.time) : null)),
        h('div', { class: 'hb-week', 'aria-hidden': 'true' }, keys.map(k => dayMark(hb, k, ev.state))));
    }));
  }
  // after the last open habit of the day: one quiet line, no confetti
  function celebrate(hb) {
    const open = L.habits().filter(x => !x.data.neg && !L.pausedNow(x) && L.wantsReminder(x, todayKey()) && x.data.target >= 7 && !x.data.free);
    if (!open.length && L.habits().some(x => !x.data.neg && !x.data.free && x.data.target >= 7)) toast('Alles für heute erledigt');
  }

  function weekGrid(list) {
    const mon = parse(ui.week || thisMonday()), keys = weekKeys(mon), today = todayKey();
    const isCur = key(mon) === thisMonday();
    const shift = n => { ui.week = key(addDays(mon, 7 * n)); build(); };
    const nav = h('div', { class: 'hb-weeknav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Vorherige Woche', onclick: () => shift(-1) }, icon('back', 20)),
      h('button', { class: 'hb-weeklabel', onclick: () => { if (!isCur) { ui.week = null; build(); } }, title: isCur ? '' : 'Zur aktuellen Woche' },
        h('b', {}, `KW ${L.isoWeek(mon)}`), h('span', {}, L.fmtRange(mon)), isCur ? null : h('small', {}, 'Zurück zu heute')),
      h('button', { class: 'icon-btn', 'aria-label': 'Nächste Woche', onclick: () => shift(1), disabled: isCur }, icon('chevron', 20)));
    const evs = list.map(hb => L.weekEval(hb, mon));
    const grid = h('div', { class: 'hb-grid' },
      h('div', { class: 'hb-gh corner' }),
      keys.map((k, i) => h('div', { class: 'hb-gh' + (k === today ? ' today' : '') }, h('span', {}, L.DAYS[i]), h('b', {}, parse(k).getDate()))),
      list.map((hb, i) => {
        const ev = evs[i];
        const badge = ev.state === 'none' ? '' : ev.state === 'paused' ? 'Pause' : hb.data.neg ? (ev.slips ? `${ev.slips}×` : 'sauber') : hb.data.free ? (ev.done ? `${ev.done}×` : '') : `${ev.done}/${ev.target}`;
        return [
          h('a', { class: `hb-gname g-${hb.data.color || 'stone'}`, href: '#/habit/' + hb.id },
            h('span', { class: 'hb-name' }, hb.title || 'Habit'),
            h('span', { class: `hb-badge b-${ev.state}` }, ev.state === 'ok' ? [icon('check', 11), badge] : badge)),
          keys.map(k => h('div', { class: `hb-gcell g-${hb.data.color || 'stone'}` }, dayCell(hb, k, ev.state, { size: 'md', onToggle: () => build() }))),
        ];
      }));
    // swipe sideways: another week
    let x0 = null, y0 = 0;
    grid.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    grid.addEventListener('touchend', e => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx > 0) shift(-1); else if (!isCur) shift(1); }
    });
    const okN = evs.filter(e => e.state === 'ok').length, rel = evs.filter(L.rated).length;
    return h('div', { class: 'hb-weekwrap' }, nav, h('div', { class: 'rows hb-gridcard' }, grid,
      h('div', { class: 'hb-gridfoot' }, rel ? `${okN} von ${rel} Habits ${isCur ? 'bisher ' : ''}erfüllt` : '', h('span', {}, 'Wischen wechselt die Woche'))));
  }

  function counterCards(list) {
    return h('div', { class: 'ct-grid' }, list.map(c => {
      const t = L.counterTotals(c);
      const reached = c.data.goal && t.cur >= c.data.goal;
      const num = h('span', { class: 'ct-num' }, fmtNum(t.cur));
      return h('div', { class: `ct-card g-${c.data.color || 'sky'}${reached ? ' reached' : ''}`, 'data-key': 'c' + c.id },
        h('button', { class: 'ct-bump', 'aria-label': `${c.title}: plus ${fmtNum(c.data.step)}`, onclick: () => {
          L.bump(L.getAny(c.id), c.data.step); haptic(8); build();
          const el = content.querySelector(`[data-key="c${c.id}"] .ct-num`);
          if (el && !reduced()) animate(el, [{ transform: 'translateY(4px) scale(.94)', opacity: .5 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.25,1.1,.4,1)' });
        } },
          h('span', { class: 'ct-name' }, c.title || 'Zähler'),
          num,
          h('span', { class: 'ct-lbl' }, L.RESET_NOW[c.data.reset] + (c.data.goal ? ` · Ziel ${fmtNum(c.data.goal)}` : '')),
          c.data.goal ? h('span', { class: 'ct-bar' }, h('i', { style: { transform: `scaleX(${Math.min(1, t.cur / c.data.goal)})` } })) : null),
        h('div', { class: 'ct-foot' },
          h('a', { class: 'ct-more', href: '#/zaehler/' + c.id }, c.data.reset === 'never' ? 'Verlauf' : `${L.RESET_PREV[c.data.reset]} ${fmtNum(t.prev)}`),
          h('button', { class: 'ct-minus', 'aria-label': `${c.title}: minus ${fmtNum(c.data.step)}`, disabled: !t.today, onclick: () => { L.bump(L.getAny(c.id), -c.data.step); haptic(5); build(); } }, icon('minus', 16))));
    }), h('button', { class: 'ct-add', onclick: () => counterSheet() }, icon('plus', 18), 'Zähler'));
  }

  function build() {
    day = todayKey();
    const hs = L.habits(), cs = L.counters(), chs = L.challenges();
    const active = hs.filter(x => !L.pausedNow(x));
    const doneToday = active.filter(x => L.isDone(x, day)).length;
    fill(sub, longDate(new Date()), hs.length ? ` · ${doneToday} von ${active.length} erledigt` : '');
    const running = chs.filter(c => { const s = L.challengeSummary(c); return !s.over; }).filter(c => L.daysBetween(todayKey(), c.data.start) <= 3);
    const snap = flipSnapshot(content);
    if (!hs.length && !cs.length && !chs.length) {
      fill(content, h('div', { class: 'hb-empty' },
        emptyState({ icon: 'habit', title: 'Noch keine Habits', text: 'Lege an, was du regelmäßig machen oder lassen willst: täglich oder ein paar Mal pro Woche.' }),
        h('div', { class: 'row-actions wrap center' },
          h('button', { class: 'btn primary', onclick: () => habitSheet() }, icon('plus', 18), 'Erstes Habit'),
          h('button', { class: 'btn', onclick: importSheet }, icon('download', 18), 'Aus Pixelhabits übernehmen'))));
      return;
    }
    fill(content,
      running.length ? h('section', { class: 'home-sec hb-chs', 'data-key': 'chs' }, running.map(challengeCard)) : null,
      h('section', { class: 'home-sec', 'data-key': 'habits' },
        h('div', { class: 'section-head hb-head' }, h('h2', { class: 'section-label' }, ui.mode === 'week' ? 'Woche' : 'Heute'), hs.length ? modeSeg() : null),
        hs.length ? (ui.mode === 'week' ? weekGrid(hs) : todayRows(hs))
          : h('button', { class: 'hb-addline', onclick: () => habitSheet() }, icon('plus', 18), 'Habit anlegen')),
      h('section', { class: 'home-sec', 'data-key': 'counters' },
        h('h2', { class: 'section-label' }, 'Zähler'),
        counterCards(cs)),
      !hasLocalPixelhabits() || hs.length ? null : h('button', { class: 'link-btn hb-import', onclick: importSheet }, 'Aus Pixelhabits übernehmen'));
    flipPlay(content, snap);
  }
  build();
  // a new day while the app stays open
  const tick = setInterval(() => { if (todayKey() !== day) build(); }, 60e3);
  return { el: pg.el, update: build, onLocal: debounce(build, 200), destroy: () => clearInterval(tick) };
}

// ---------- challenge card (top of the tab) ----------
function challengeCard(c) {
  const s = L.challengeSummary(c);
  const goals = c.data.goals || [];
  const timePct = s.started ? s.dayNo / s.N : 0;
  return h('div', { class: 'chc', 'data-key': 'ch' + c.id },
    h('a', { class: 'chc-head', href: '#/challenge/' + c.id },
      h('span', { class: 'chc-ic' }, icon('target', 18)),
      h('span', { class: 'chc-title' }, c.title || 'Challenge'),
      h('span', { class: 'chc-day' }, s.started ? `Tag ${s.dayNo} von ${s.N}` : `startet ${L.fmtDate(c.data.start)}`),
      icon('chevron', 15, 'chc-go')),
    h('div', { class: 'chc-time', 'aria-hidden': 'true' }, h('i', { style: { transform: `scaleX(${timePct})` } })),
    h('div', { class: 'chc-goals' }, goals.map((g, i) => goalLine(c, g, i, s))));
}
function goalLine(c, g, i, s) {
  const hb = L.linkedHabit(g);
  const done = L.goalDone(c, g), t = g.target || 1;
  const pace = s.started ? Math.min(1, s.dayNo / s.N) : 0;
  const pct = Math.min(1, done / t);
  const ahead = done >= t * pace - 1e-9;
  const color = hb ? hb.data.color : L.COLORS[(i + 3) % L.COLORS.length];
  return h('div', { class: `chg g-${color}${done >= t ? ' reached' : ''}` },
    h('div', { class: 'chg-top' },
      h('span', { class: 'chg-name' }, g.name || 'Ziel', hb ? h('span', { class: 'chg-auto', title: 'Zählt automatisch aus dem Habit' }, icon('habit', 12)) : null),
      h('span', { class: 'chg-val' }, h('b', {}, fmtNum(done)), ` / ${L.amt(t, hb ? 'Tage' : g.unit)}`),
      !hb && s.started && !s.over ? h('button', { class: 'chg-plus', 'aria-label': `${g.name}: heute eintragen`, onclick: () => goalEntrySheet(c, g, todayKey()) }, icon('plus', 16)) : null),
    h('div', { class: 'chg-bar' + (ahead ? ' ahead' : ' behind') },
      h('i', { style: { transform: `scaleX(${pct})` } }),
      s.started && !s.over && pace < 1 ? h('em', { style: { left: (pace * 100) + '%' }, title: 'Soll für gleichmäßiges Tempo' }) : null));
}
function goalEntrySheet(c, g, k) {
  const cur = L.goalDay(c, g, k);
  const input = h('input', { class: 'field', inputmode: 'decimal', placeholder: g.unit ? `Menge in ${g.unit}` : 'Menge', autocomplete: 'off', enterKeyHint: 'done' });
  const save = mode => {
    const v = L.parseAmount(input.value);
    if (!Number.isFinite(v) || v < 0) { input.focus(); toast('Das ist keine gültige Zahl'); return; }
    const next = mode === 'set' ? v : Math.round((cur + v) * 100) / 100;
    L.setLog(c.id, L.goalKey(g, k), next);
    haptic(10); s.close();
    toast(`${g.name}: ${L.amt(next, g.unit)} ${k === todayKey() ? 'heute' : 'am ' + L.fmtDate(k)}`);
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(cur ? 'add' : 'set'); } });
  const s = sheet(h('div', { class: 'hb-sheet' },
    h('p', { class: 'muted' }, cur ? `Bisher ${k === todayKey() ? 'heute' : 'an diesem Tag'}: ${L.amt(cur, g.unit)}. Was kommt dazu?` : 'Auch 1:30 für anderthalb Stunden geht.'),
    input,
    h('div', { class: 'row-actions' },
      h('button', { class: 'btn primary', onclick: () => save(cur ? 'add' : 'set') }, cur ? 'Dazuzählen' : 'Eintragen'),
      cur ? h('button', { class: 'btn', onclick: () => save('set') }, 'Ersetzen') : null)),
  { title: h('span', {}, g.name, h('b', {}, k === todayKey() ? ' · heute' : ' · ' + L.fmtDate(k))), cls: 'small' });
  setTimeout(() => input.focus(), 60);
}

// ---------- create ----------
export function newSheet() {
  const kinds = [
    ['habit', 'habit', 'Habit', 'Täglich oder ein paar Mal pro Woche. Auch zum Lassen.', () => habitSheet()],
    ['counter', 'counter', 'Zähler', 'Antippen zählt hoch, zum Beispiel Gläser Wasser.', () => counterSheet()],
    ['challenge', 'target', 'Challenge', 'Ein Zeitraum mit Zielen, etwa 14 Stunden Uni in einer Woche.', () => challengeSheet()],
  ];
  const s = sheet(h('div', { class: 'create-grid' }, kinds.map(([k, ic, title, desc, run], i) => h('button', { class: `create-card k-${k}`, style: { '--i': i }, onclick: () => { s.close(); setTimeout(run, 120); } },
    h('span', { class: 'create-icon' }, icon(ic, 22)), h('span', { class: 'create-title' }, title), h('span', { class: 'create-desc' }, desc)))),
  { title: h('span', {}, 'Neu in ', h('b', {}, 'Habits')), cls: 'create-sheet' });
}

// shared bits of the editors
const segOf = (opts, cur, onPick) => {
  const seg = h('div', { class: 'seg wide hb-seg' }, opts.map(([v, l]) => h('button', { type: 'button', 'aria-selected': v === cur, onclick: e => { seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b === e.currentTarget)); onPick(v); } }, l)));
  return seg;
};
const swatchesOf = (cur, onPick) => {
  const w = h('div', { class: 'swatches' }, L.COLORS.map(c => h('button', { type: 'button', class: `swatch g-${c}${c === cur ? ' on' : ''}`, 'aria-label': COLOR_NAME[c], title: COLOR_NAME[c], onclick: e => { w.querySelectorAll('.swatch').forEach(b => b.classList.toggle('on', b === e.currentTarget)); onPick(c); } })));
  return w;
};
const field = (label, el, hint) => h('label', { class: 'lbl' }, label, el, hint ? h('span', { class: 'hb-hint' }, hint) : null);
const nextColor = list => { const used = new Set(list.map(x => x.data.color)); return L.COLORS.find(c => !used.has(c)) || L.COLORS[list.length % L.COLORS.length]; };
function newItem(type, title, data) {
  const now = Date.now();
  return db.create(type, null, { title, order: now, data });
}
function moveInList(list, it, dir) {
  const i = list.findIndex(x => x.id === it.id), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  const a = list[i], b = list[j];
  const oa = a.order ?? a.created, ob = b.order ?? b.created;
  db.update(a.id, { order: ob === oa ? ob + dir : ob });
  db.update(b.id, { order: oa });
}
async function removeWithUndo(it, label, after) {
  if (!await confirmSheet(`„${it.title || label}“ mit allen Einträgen löschen?`, 'Löschen')) return;
  const ids = db.remove(it.id);
  after?.();
  toast(`${label} gelöscht`, { label: 'Rückgängig', run: () => db.restore(ids) });
}

// ---------- habit editor ----------
export function habitSheet(hb0) {
  const isNew = !hb0;
  const hb = hb0 && L.getAny(hb0.id);
  const d = hb ? structuredClone(hb.data) : { target: 7, neg: false, limit: 0, color: nextColor(L.habits()), created: todayKey(), pauses: [], log: {} };
  const name = h('input', { class: 'field', value: hb?.title || '', placeholder: 'z. B. Sport, Lesen, Kein Zucker', maxlength: 60, autocomplete: 'off', enterKeyHint: 'done' });
  const freq = segOf([[0, 'Frei'], ...[1, 2, 3, 4, 5, 6, 7].map(n => [n, n === 7 ? 'Täglich' : n + '×'])], d.free ? 0 : d.target, v => { d.free = !v; d.target = v || 7; freeHint.hidden = !d.free; });
  const freeHint = h('span', { class: 'hb-hint', hidden: !d.free }, 'Ohne Ziel: einfach abhaken, wenn du es gemacht hast. Nichts gilt als verpasst.');
  const limit = segOf([0, 1, 2, 3].map(n => [n, n ? n + '×' : 'Keiner']), d.limit || 0, v => { d.limit = v; });
  const posBox = h('div', { class: 'hb-field' }, h('span', { class: 'lbl-t' }, 'Wie oft pro Woche?'), freq, freeHint);
  const negBox = h('div', { class: 'hb-field' }, h('span', { class: 'lbl-t' }, 'Erlaubte Ausrutscher pro Woche'), limit,
    h('span', { class: 'hb-hint' }, 'Jeder Tag zählt von selbst als geschafft. Tippe ihn an, wenn du doch nachgegeben hast.'));
  const showKind = () => { posBox.hidden = d.neg; negBox.hidden = !d.neg; remindBox.hidden = d.neg; };
  const time = h('input', { class: 'field hb-time', type: 'time', value: d.remind?.time || '08:00', 'aria-label': 'Uhrzeit' });
  const remindOn = h('button', { type: 'button', class: 'hb-switch', role: 'switch', 'aria-checked': String(!!d.remind), 'aria-label': 'Erinnern', onclick: () => { const on = remindOn.getAttribute('aria-checked') !== 'true'; remindOn.setAttribute('aria-checked', String(on)); time.disabled = !on; } });
  time.disabled = !d.remind;
  const remindBox = h('div', { class: 'hb-field' }, h('div', { class: 'hb-remind' }, h('span', { class: 'lbl-t' }, icon('bell', 15), 'Erinnern um'), time, remindOn),
    h('span', { class: 'hb-hint' }, 'Kommt nur, wenn das Habit an dem Tag noch offen ist. Bei 3× pro Woche nur, bis das Wochenziel erreicht ist.'));
  const kind = isNew ? h('div', { class: 'hb-field' }, h('span', { class: 'lbl-t' }, 'Art'), segOf([[false, 'Machen'], [true, 'Vermeiden']], false, v => { d.neg = v; showKind(); })) : null;
  const save = () => {
    const title = name.value.trim();
    if (!title) { name.focus(); toast('Bitte einen Namen eingeben'); return; }
    const on = remindOn.getAttribute('aria-checked') === 'true' && !d.neg;
    const data = { ...d, free: !d.neg && !!d.free, target: d.neg || d.free ? 7 : d.target, limit: d.neg ? d.limit || 0 : 0, remind: on ? { time: time.value || '08:00', tz: Intl.DateTimeFormat().resolvedOptions().timeZone } : null };
    if (isNew) newItem('habit', title, data);
    else db.update(hb.id, it => { it.title = title; Object.assign(it.data, { free: data.free, target: data.target, limit: data.limit, color: data.color, remind: data.remind }); });
    s.close();
    if (isNew) toast(`„${title}“ angelegt`);
    if (data.remind) warnIfPushOff();
  };
  name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
  const s = sheet(h('div', { class: 'hb-sheet' },
    field('Name', name),
    kind, posBox, negBox,
    h('div', { class: 'hb-field' }, h('span', { class: 'lbl-t' }, 'Farbe'), swatchesOf(d.color, c => { d.color = c; })),
    remindBox,
    !isNew ? pauseBox(hb, () => s.close()) : null,
    !isNew && hb.data.neg ? h('p', { class: 'hb-hint' }, 'Art: Vermeiden. Lässt sich nachträglich nicht ändern.') : null,
    !isNew ? h('p', { class: 'hb-hint' }, 'Änderst du das Ziel, werden auch vergangene Wochen damit bewertet.') : null,
    h('div', { class: 'row-actions hb-actions' },
      h('button', { class: 'btn primary', onclick: save }, isNew ? 'Anlegen' : 'Speichern'),
      !isNew ? h('button', { class: 'btn ghost', 'aria-label': 'Nach oben', title: 'Nach oben', onclick: () => moveInList(L.habits(), hb, -1) }, icon('up', 18)) : null,
      !isNew ? h('button', { class: 'btn ghost', 'aria-label': 'Nach unten', title: 'Nach unten', onclick: () => moveInList(L.habits(), hb, 1) }, icon('down', 18)) : null,
      !isNew ? h('button', { class: 'btn ghost danger-text', onclick: () => { s.close(); removeWithUndo(hb, 'Habit', () => { if (location.hash.startsWith('#/habit/')) go('#/habits', { replace: true }); }); } }, 'Löschen') : null)),
  { title: isNew ? 'Neues Habit' : 'Habit bearbeiten', cls: 'hb-edit' });
  showKind();
  if (isNew) setTimeout(() => name.focus(), 80);
}

function pauseBox(hb, close) {
  const p = L.openPause(hb);
  if (p) {
    const planned = p.from > todayKey();
    return h('div', { class: 'hb-pause on' }, icon('pause', 16),
      h('span', {}, h('b', {}, planned ? 'Pause geplant' : 'Pausiert'), h('br'), `${planned ? 'ab' : 'seit'} ${L.fmtDate(p.from)}`),
      h('button', { type: 'button', class: 'btn small primary', onclick: () => {
        const yesterday = key(addDays(new Date(), -1));
        db.update(hb.id, it => {
          const q = it.data.pauses.find(x => !x.to);
          if (q.from > yesterday) it.data.pauses = it.data.pauses.filter(x => x !== q); // not begun yet, or only today
          else q.to = yesterday;                                                       // today counts again
        });
        close(); toast('Weiter geht’s');
      } }, planned ? 'Abbrechen' : 'Fortsetzen'));
  }
  const from = h('input', { class: 'field', type: 'date', value: todayKey(), 'aria-label': 'Pausieren ab' });
  return h('div', { class: 'hb-field' },
    h('span', { class: 'lbl-t' }, 'Pausieren'),
    h('div', { class: 'hb-pause' }, from, h('button', { type: 'button', class: 'btn', onclick: () => {
      const f = from.value || todayKey();
      db.update(hb.id, it => { (it.data.pauses ||= []).push({ from: f, to: null }); });
      close(); toast(f > todayKey() ? `Pause ab ${L.fmtDate(f)} geplant` : 'Pausiert. Gute Besserung!');
    } }, icon('pause', 16), 'Pausieren')),
    h('span', { class: 'hb-hint' }, 'Zum Beispiel bei Krankheit: Pausierte Tage zählen nicht als verpasst, und die Serie bleibt.'));
}

// ---------- counter editor ----------
export function counterSheet(c0) {
  const isNew = !c0;
  const c = c0 && L.getAny(c0.id);
  const d = c ? structuredClone(c.data) : { reset: 'day', step: 1, goal: 0, color: nextColor(L.counters()), created: todayKey(), log: {} };
  const name = h('input', { class: 'field', value: c?.title || '', placeholder: 'z. B. Gläser Wasser', maxlength: 60, autocomplete: 'off' });
  const hint = h('span', { class: 'hb-hint' }, L.RESET_HINT[d.reset]);
  const num = v => (v ? String(v).replace('.', ',') : '');
  const step = h('input', { class: 'field', inputmode: 'decimal', value: num(d.step), autocomplete: 'off' });
  const goal = h('input', { class: 'field', inputmode: 'decimal', value: num(d.goal), placeholder: 'kein Ziel', autocomplete: 'off' });
  const save = () => {
    const title = name.value.trim();
    if (!title) { name.focus(); toast('Bitte einen Namen eingeben'); return; }
    const st = L.parseAmount(step.value), gl = L.parseAmount(goal.value);
    if (!(st > 0)) { step.focus(); toast('Der Schritt muss größer als 0 sein'); return; }
    if (!Number.isFinite(gl) || gl < 0) { goal.focus(); toast('Das Ziel ist keine gültige Zahl'); return; }
    if (isNew) newItem('counter', title, { ...d, step: st, goal: gl });
    else db.update(c.id, it => { it.title = title; Object.assign(it.data, { reset: d.reset, color: d.color, step: st, goal: gl }); });
    s.close();
  };
  const s = sheet(h('div', { class: 'hb-sheet' },
    field('Name', name),
    h('div', { class: 'hb-field' }, h('span', { class: 'lbl-t' }, 'Fängt neu an'), segOf(L.RESETS, d.reset, v => { d.reset = v; hint.textContent = L.RESET_HINT[v]; }), hint),
    h('div', { class: 'hb-two' }, field('Schritt pro Tipp', step), field('Ziel', goal)),
    h('div', { class: 'hb-field' }, h('span', { class: 'lbl-t' }, 'Farbe'), swatchesOf(d.color, v => { d.color = v; })),
    h('div', { class: 'row-actions hb-actions' },
      h('button', { class: 'btn primary', onclick: save }, isNew ? 'Anlegen' : 'Speichern'),
      !isNew ? h('button', { class: 'btn ghost', 'aria-label': 'Nach vorn', title: 'Nach vorn', onclick: () => moveInList(L.counters(), c, -1) }, icon('back', 18)) : null,
      !isNew ? h('button', { class: 'btn ghost', 'aria-label': 'Nach hinten', title: 'Nach hinten', onclick: () => moveInList(L.counters(), c, 1) }, icon('chevron', 18)) : null,
      !isNew ? h('button', { class: 'btn ghost danger-text', onclick: () => { s.close(); removeWithUndo(c, 'Zähler', () => { if (location.hash.startsWith('#/zaehler/')) go('#/habits', { replace: true }); }); } }, 'Löschen') : null)),
  { title: isNew ? 'Neuer Zähler' : 'Zähler bearbeiten', cls: 'hb-edit' });
  if (isNew) setTimeout(() => name.focus(), 80);
}

// ---------- challenge editor ----------
export function challengeSheet(c0) {
  const isNew = !c0;
  const c = c0 && L.getAny(c0.id);
  const d = c ? structuredClone(c.data) : { start: todayKey(), days: 7, goals: [], log: {} };
  const name = h('input', { class: 'field', value: c?.title || '', placeholder: 'z. B. Fokus-Woche', maxlength: 60, autocomplete: 'off' });
  const start = h('input', { class: 'field', type: 'date', value: d.start });
  const end = h('input', { class: 'field', type: 'date', value: key(addDays(parse(d.start), d.days - 1)) });
  const durTxt = h('b', { class: 'hb-dur' });
  const dur = () => { const n = start.value && end.value ? L.daysBetween(start.value, end.value) + 1 : 0; durTxt.textContent = n > 0 ? `${n} ${n === 1 ? 'Tag' : 'Tage'}` : 'Ende liegt vor dem Start'; return n; };
  start.addEventListener('change', () => { if (start.value) end.value = key(addDays(parse(start.value), Math.max(1, d.days) - 1)); dur(); });
  end.addEventListener('change', () => { const n = dur(); if (n > 0) d.days = n; });
  const presets = h('div', { class: 'hb-chips' }, [7, 14, 30].map(n => h('button', { type: 'button', class: 'chip', onclick: () => { d.days = n; if (start.value) end.value = key(addDays(parse(start.value), n - 1)); dur(); } }, `${n} Tage`)));
  const rows = h('div', { class: 'hb-goals' });
  const habitOpts = sel => [h('option', { value: '' }, 'Selbst eintragen'), ...L.habits().map(x => h('option', { value: x.id, selected: x.id === sel }, 'Aus Habit: ' + (x.title || 'Habit')))];
  const goalRow = g => {
    const gn = h('input', { class: 'field', value: g.name || '', placeholder: 'Ziel, z. B. Uni', maxlength: 40, autocomplete: 'off' });
    const gt = h('input', { class: 'field', inputmode: 'decimal', value: g.target && !(g.habit && g.target === d.days) ? String(g.target).replace('.', ',') : '', placeholder: 'Menge', autocomplete: 'off' });
    const gu = h('input', { class: 'field', value: g.habit ? '' : g.unit || '', placeholder: 'Einheit', maxlength: 12, autocomplete: 'off' });
    const src = h('select', { class: 'field', 'aria-label': 'Quelle' }, habitOpts(g.habit));
    const row = h('div', { class: 'hb-goal' + (g.habit ? ' linked' : '') }, gn,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Ziel entfernen', onclick: () => row.remove() }, icon('x', 18)),
      src, h('div', { class: 'hb-two' }, gt, gu),
      h('span', { class: 'hb-hint linked-only' }, 'Zählt die erledigten Tage aus dem Habit. Menge leer heißt jeden Tag.'));
    src.addEventListener('change', () => { row.classList.toggle('linked', !!src.value); gt.placeholder = src.value ? 'jeden Tag' : 'Menge'; if (src.value && !gn.value) gn.value = src.selectedOptions[0].textContent.replace('Aus Habit: ', ''); });
    if (g.habit) gt.placeholder = 'jeden Tag';
    row.read = () => ({ id: g.id || db.uid(), name: gn.value.trim(), habit: src.value || null, unit: src.value ? 'Tage' : gu.value.trim(), targetRaw: gt.value });
    return row;
  };
  (d.goals.length ? d.goals : [{}]).forEach(g => rows.append(goalRow(g)));
  const save = () => {
    const title = name.value.trim();
    if (!title) { name.focus(); toast('Bitte einen Namen eingeben'); return; }
    const n = dur();
    if (!start.value || n < 1) { end.focus(); toast('Bitte einen gültigen Zeitraum wählen'); return; }
    if (n > 365) { end.focus(); toast('Höchstens ein Jahr'); return; }
    const goals = [];
    for (const r of rows.children) {
      const g = r.read();
      if (!g.name) continue;
      const t = L.parseAmount(g.targetRaw);
      if (!Number.isFinite(t) || (!g.habit && !(t > 0))) { toast(`Bitte eine Menge für „${g.name}“ eintragen`); return; }
      goals.push({ id: g.id, name: g.name, habit: g.habit, unit: g.unit, target: g.habit ? (t > 0 ? t : n) : t });
    }
    if (!goals.length) { toast('Mindestens ein Ziel eintragen'); return; }
    const data = { start: start.value, days: n, goals };
    if (isNew) newItem('challenge', title, { ...data, log: {} });
    else db.update(c.id, it => { it.title = title; Object.assign(it.data, data); });
    s.close();
  };
  const s = sheet(h('div', { class: 'hb-sheet' },
    field('Name', name),
    h('div', { class: 'hb-two' }, field('Start', start), field('Ende', end)),
    h('div', { class: 'hb-durrow' }, durTxt, presets),
    h('div', { class: 'hb-field' }, h('span', { class: 'lbl-t' }, 'Ziele für den ganzen Zeitraum'), rows,
      h('button', { type: 'button', class: 'hb-addline', onclick: () => { const r = goalRow({}); rows.append(r); r.querySelector('input').focus(); } }, icon('plus', 16), 'Ziel')),
    h('div', { class: 'row-actions hb-actions' },
      h('button', { class: 'btn primary', onclick: save }, isNew ? 'Anlegen' : 'Speichern'),
      !isNew ? h('button', { class: 'btn ghost danger-text', onclick: () => { s.close(); removeWithUndo(c, 'Challenge', () => { if (location.hash.startsWith('#/challenge/')) go('#/habits', { replace: true }); }); } }, 'Löschen') : null)),
  { title: isNew ? 'Neue Challenge' : 'Challenge bearbeiten', cls: 'hb-edit' });
  dur();
  if (isNew) setTimeout(() => name.focus(), 80);
}

// ---------- charts (plain DOM, no library) ----------
function bars({ items, max, cls = '' }) {
  const top = max || Math.max(1, ...items.map(i => Math.max(i.value, i.target || 0)));
  return h('div', { class: 'hb-bars ' + cls, style: { '--n': items.length } }, items.map(it => h('div', { class: 'hb-bar ' + (it.cls || ''), title: it.tip || '' },
    h('div', { class: 'hb-bar-track' },
      it.target ? h('i', { class: 'hb-bar-target', style: { height: Math.min(100, it.target / top * 100) + '%' } }) : null,
      h('i', { class: 'hb-bar-fill', style: { height: Math.min(100, it.value / top * 100) + '%' } })),
    h('span', { class: 'hb-bar-lbl' }, it.label))),
  );
}
function heatmap({ weeks = 26, cellOf }) {
  const end = parse(thisMonday());
  const start = addDays(end, -7 * (weeks - 1));
  const cols = [];
  let lastMonth = -1;
  const months = [];
  for (let w = 0; w < weeks; w++) {
    const mon = addDays(start, 7 * w);
    const m = addDays(mon, 3).getMonth();
    months.push(h('span', {}, m !== lastMonth ? L.MONTHS[m] : ''));
    lastMonth = m;
    cols.push(h('div', { class: 'hm-col' }, Array.from({ length: 7 }, (_, i) => {
      const k = key(addDays(mon, i));
      if (k > todayKey()) return h('i', { class: 'hm-c future' });
      const c = cellOf(k);
      return h('i', { class: `hm-c l${c.lvl} ${c.cls || ''}`, title: c.tip });
    })));
  }
  const el = h('div', { class: 'hm' }, h('div', { class: 'hm-days' }, L.DAYS.map((d, i) => h('span', {}, i % 2 ? '' : d))),
    h('div', { class: 'hm-scroll' }, h('div', { class: 'hm-months', style: { '--w': weeks } }, months), h('div', { class: 'hm-grid' }, cols)));
  // newest weeks in view
  requestAnimationFrame(() => { const sc = el.querySelector('.hm-scroll'); if (sc) sc.scrollLeft = sc.scrollWidth; });
  return el;
}
const tileStat = (v, l, sub, trend) => h('div', { class: 'hb-tile' }, h('b', {}, v, trend || null), h('span', {}, l), sub ? h('small', {}, sub) : null);
function trendPts(now, prev, span) {
  if (now == null || prev == null) return null;
  const d = Math.round((now - prev) * 100);
  return h('em', { class: 'hb-trend ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'flat'), title: 'im Vergleich zu ' + (L.SPAN_PREV[span] || 'davor') }, d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '±0');
}
const card = (title, sub, ...kids) => h('section', { class: 'hb-card' }, h('div', { class: 'hb-card-h stack' }, h('h3', {}, title), sub ? h('p', {}, sub) : null), kids);
function spanSeg(onPick) {
  return segOf(L.SPANS, ui.span, v => { ui.span = v; keep('hive-habit-span', v); onPick(); });
}

// ---------- one habit ----------
export function habitView(id) {
  if (L.getAny(id)?.type !== 'habit') return null;
  const more = iconBtn('more', 'Mehr', e => {
    const hb = L.getAny(id);
    menu(e.currentTarget, [
      { icon: 'rename', label: 'Bearbeiten', run: () => habitSheet(hb) },
      { icon: 'pause', label: L.openPause(hb) ? 'Pause beenden' : 'Pausieren', run: () => habitSheet(hb) },
      '-',
      { icon: 'trash', label: 'Löschen', danger: true, run: () => removeWithUndo(hb, 'Habit', () => go('#/habits', { replace: true })) },
    ]);
  });
  const edit = iconBtn('rename', 'Bearbeiten', () => habitSheet(L.getAny(id)));
  const pg = page({ back: { href: '#/habits', label: 'Habits' }, title: '', actions: [edit, more], cls: 'hb-page' });
  const body = h('div', { class: 'group-wrap hb-detail' });
  pg.body.append(body);
  let week = thisMonday();
  function build() {
    const hb = L.getAny(id);
    if (!hb) return;
    pg.setTitle(hb.title || 'Habit');
    const mon = parse(week), keys = weekKeys(mon), ev = L.weekEval(hb, mon), isCur = week === thisMonday();
    const st = L.habitStats(hb), P = L.period(ui.span);
    const r = L.habitRange(hb, P.from, P.to), pr = P.prevFrom ? L.habitRange(hb, P.prevFrom, P.prevTo) : null;
    const dd = L.habitDaily(hb, P.from, P.to);
    const items = L.buckets(P).map(bk => {
      if (!P.monthly) { const e = L.weekEval(hb, parse(bk.from)); return { label: bk.label, value: e.done, target: e.target, cls: e.state, tip: `${bk.tip}: ${e.done} von ${e.target}` }; }
      const m = L.habitRange(hb, bk.from, bk.to);
      return { label: bk.label, value: m.done, target: m.target, cls: !m.target ? '' : m.done >= m.target ? 'ok' : m.open ? 'open' : 'fail', tip: `${bk.tip}: ${m.done}× erledigt` };
    });
    const wd = [0, 0, 0, 0, 0, 0, 0];
    (hb.data.neg ? L.logKeys(hb) : L.doneKeys(hb)).filter(k => k >= P.from && k <= P.to).forEach(k => wd[L.wdIndex(k)]++);
    const p = L.openPause(hb);
    const rem = hb.data.remind && !hb.data.neg;
    fill(body,
      h('div', { class: `hb-hero g-${hb.data.color || 'stone'}` },
        h('span', { class: 'hb-hero-ic' }, icon('habit', 24)),
        h('div', {}, h('h1', { class: 'large-title' }, hb.title || 'Habit'),
          h('p', { class: 'rc-sub' }, L.habitFreq(hb), p ? ` · ${p.from > todayKey() ? 'Pause ab' : 'pausiert seit'} ${L.fmtDate(p.from)}` : '',
            rem ? [' · ', h('button', { class: 'hb-remchip', onclick: () => habitSheet(hb) }, icon('bell', 12), hb.data.remind.time)] : null))),
      h('section', { class: 'hb-card hb-weekcard' },
        h('div', { class: 'hb-card-h' },
          h('button', { class: 'icon-btn', 'aria-label': 'Vorherige Woche', onclick: () => { week = key(addDays(mon, -7)); build(); } }, icon('back', 18)),
          h('h3', {}, isCur ? 'Diese Woche' : `KW ${L.isoWeek(mon)} · ${L.fmtRange(mon)}`),
          h('span', { class: `hb-badge b-${ev.state}` }, ev.state === 'none' ? '' : ev.state === 'paused' ? 'Pause' : hb.data.neg ? (ev.slips ? `${ev.slips}× ausgerutscht` : 'sauber') : hb.data.free ? `${ev.done}× erledigt` : `${ev.done} von ${ev.target}`),
          h('button', { class: 'icon-btn', 'aria-label': 'Nächste Woche', disabled: isCur, onclick: () => { week = key(addDays(mon, 7)); build(); } }, icon('chevron', 18))),
        h('div', { class: `hb-bigweek g-${hb.data.color || 'stone'}` }, keys.map((k, i) => h('div', { class: 'hb-bigday' },
          h('span', {}, L.DAYS[i]), dayCell(hb, k, ev.state, { size: 'lg', onToggle: () => build() }), h('small', {}, parse(k).getDate()))))),
      h('div', { class: 'hb-spanrow' }, spanSeg(build)),
      h('div', { class: 'hb-tiles' },
        hb.data.free ? [
          tileStat(String(dd.done), 'Erledigt', 'im Zeitraum'),
          tileStat(dd.act ? fmtNum(Math.round(dd.done / dd.act * 70) / 10) : '–', 'Pro Woche', 'im Schnitt'),
          tileStat(String(ev.done), 'Diese Woche', 'erledigt'),
          tileStat(String(st.total), 'Gesamt', 'seit Beginn')] : [
        tileStat(r.rate == null ? '–' : Math.round(r.rate * 100) + ' %', 'Erfüllungsquote', `${r.ok} von ${r.closed} Wochen`, trendPts(r.rate, pr?.rate, ui.span)),
        tileStat(String(dd.done), hb.data.neg ? 'Saubere Tage' : 'Erledigt', 'im Zeitraum'),
        tileStat(String(st.cur), 'Aktuelle Serie', st.cur === 1 ? 'Woche erfüllt' : 'Wochen in Folge'),
        tileStat(String(st.best), 'Rekord', 'Wochen am Stück')]),
      h('div', { class: `g-${hb.data.color || 'stone'}` },
        card(`Verlauf pro ${P.monthly ? 'Monat' : 'Woche'}`, hb.data.neg ? 'saubere Tage' : hb.data.free ? 'erledigt' : 'erledigt, Linie = Ziel', bars({ items, max: P.monthly ? undefined : 7 })),
        card('Kalender', 'letzte 12 Monate', heatmap({ weeks: 52, cellOf: k => {
          const dn = L.isDone(hb, k), miss = L.isMiss(hb, k);
          return { lvl: dn ? 4 : 0, cls: miss ? 'miss' : k < hb.data.created ? 'pre' : L.isPaused(hb, k) && !dn ? 'paused' : '', tip: `${L.fmtDate(k)}: ${dn ? (hb.data.neg ? 'sauber' : 'erledigt') : miss ? (hb.data.neg ? 'ausgerutscht' : 'verpasst') : '–'}` };
        } })),
        card('Nach Wochentag', hb.data.neg ? 'Ausrutscher' : 'wie oft erledigt', bars({ cls: 'short', items: wd.map((v, i) => ({ label: L.DAYS[i], value: v, tip: `${L.DAYS_LONG[i]}: ${v}×` })) }))));
  }
  build();
  return { el: pg.el, update: build, onLocal: debounce(build, 150) };
}

// ---------- one counter ----------
export function counterView(id) {
  if (L.getAny(id)?.type !== 'counter') return null;
  const edit = iconBtn('rename', 'Bearbeiten', () => counterSheet(L.getAny(id)));
  const pg = page({ back: { href: '#/habits', label: 'Habits' }, title: '', actions: [edit], cls: 'hb-page' });
  const body = h('div', { class: 'group-wrap hb-detail' });
  pg.body.append(body);
  function build() {
    const c = L.getAny(id); if (!c) return;
    pg.setTitle(c.title || 'Zähler');
    const t = L.counterTotals(c), P = L.period(ui.span);
    const sum = L.counterSum(c, P.from, P.to), dn = L.daysIn(P.from, P.to, c.data.created);
    const daily = P.weeks <= 4;
    const items = L.buckets(P, daily).map(bk => { const v = L.counterSum(c, bk.from, bk.to); return { label: bk.label, value: v, cls: bk.cur ? 'cur' : '', tip: `${bk.tip}: ${fmtNum(v)}` }; });
    const max = Math.max(1, ...L.logKeys(c).map(k => L.logVal(c, k)));
    const wsum = [0, 0, 0, 0, 0, 0, 0], wcnt = [0, 0, 0, 0, 0, 0, 0];
    for (let d = parse(L.maxK(P.from, c.data.created)); key(d) <= todayKey(); d = addDays(d, 1)) { const i = (d.getDay() + 6) % 7; wcnt[i]++; wsum[i] += L.logVal(c, key(d)); }
    const today = L.logVal(c, todayKey());
    fill(body,
      h('div', { class: `hb-hero g-${c.data.color || 'sky'}` }, h('span', { class: 'hb-hero-ic' }, icon('counter', 24)),
        h('div', {}, h('h1', { class: 'large-title' }, c.title || 'Zähler'), h('p', { class: 'rc-sub' }, `fängt ${{ never: 'nie', day: 'täglich', week: 'jeden Montag', month: 'jeden Monat', year: 'jedes Jahr' }[c.data.reset]} neu an · +${fmtNum(c.data.step)} pro Tipp`))),
      h('div', { class: 'hb-today-edit' }, h('span', {}, 'Heute ', h('b', {}, fmtNum(today))),
        h('button', { class: 'btn small', onclick: () => {
          const input = h('input', { class: 'field', inputmode: 'decimal', value: today ? String(today).replace('.', ',') : '', autocomplete: 'off' });
          const ok = () => { const v = L.parseAmount(input.value); if (!Number.isFinite(v) || v < 0) { input.focus(); return; } L.setLog(id, todayKey(), v); s.close(); };
          input.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
          const s = sheet(h('div', { class: 'hb-sheet' }, input, h('div', { class: 'row-actions' }, h('button', { class: 'btn primary', onclick: ok }, 'Übernehmen'))), { title: 'Wert für heute', cls: 'small' });
          setTimeout(() => input.focus(), 60);
        } }, 'Korrigieren')),
      h('div', { class: 'hb-spanrow' }, spanSeg(build)),
      h('div', { class: 'hb-tiles' },
        tileStat(fmtNum(t.cur), 'Aktuell', L.RESET_NOW[c.data.reset] + (c.data.goal ? ` · Ziel ${fmtNum(c.data.goal)}` : '')),
        tileStat(fmtNum(sum), 'Summe', 'im Zeitraum'),
        tileStat(dn ? fmtNum(sum / dn) : '–', 'Pro Tag', `über ${dn} Tage`),
        tileStat(fmtNum(t.max), 'Rekord-Tag', t.maxDay ? L.fmtDate(t.maxDay) : '–')),
      h('div', { class: `g-${c.data.color || 'sky'}` },
        card(`Verlauf pro ${daily ? 'Tag' : P.monthly ? 'Monat' : 'Woche'}`, null, bars({ items })),
        card('Kalender', 'letzte 12 Monate', heatmap({ weeks: 52, cellOf: k => { const v = L.logVal(c, k); return { lvl: v ? Math.min(4, Math.ceil(v / max * 4)) : 0, cls: k < c.data.created ? 'pre' : '', tip: `${L.fmtDate(k)}: ${fmtNum(v)}` }; } })),
        card('Nach Wochentag', 'Schnitt pro Tag', bars({ items: wsum.map((s, i) => { const a = wcnt[i] ? Math.round(s / wcnt[i] * 10) / 10 : 0; return { label: L.DAYS[i], value: a, tip: `${L.DAYS_LONG[i]}: im Schnitt ${fmtNum(a)}` }; }) }))));
  }
  build();
  return { el: pg.el, update: build, onLocal: debounce(build, 150) };
}

// ---------- one challenge ----------
export function challengeView(id) {
  if (L.getAny(id)?.type !== 'challenge') return null;
  const edit = iconBtn('rename', 'Bearbeiten', () => challengeSheet(L.getAny(id)));
  const pg = page({ back: { href: '#/habits', label: 'Habits' }, title: '', actions: [edit], cls: 'hb-page' });
  const body = h('div', { class: 'group-wrap hb-detail' });
  pg.body.append(body);
  function build() {
    const c = L.getAny(id); if (!c) return;
    pg.setTitle(c.title || 'Challenge');
    const s = L.challengeSummary(c), goals = c.data.goals || [];
    const days = Array.from({ length: s.N }, (_, i) => key(addDays(parse(c.data.start), i)));
    const manual = goals.filter(g => !L.linkedHabit(g));
    const status = s.over ? (s.reached === goals.length ? 'geschafft' : 'beendet') : s.started ? `Tag ${s.dayNo} von ${s.N}` : `startet ${L.fmtDate(c.data.start)}`;
    fill(body,
      h('div', { class: 'hb-hero' }, h('span', { class: 'hb-hero-ic accent' }, icon('target', 24)),
        h('div', {}, h('h1', { class: 'large-title' }, c.title || 'Challenge'), h('p', { class: 'rc-sub' }, `${L.fmtDate(c.data.start)} bis ${L.fmtDate(s.end)} · ${status}`))),
      h('div', { class: 'hb-tiles three' },
        tileStat(s.pct + ' %', 'Fortschritt', 'Schnitt aller Ziele'),
        tileStat(`${s.reached}/${goals.length}`, 'Ziele erreicht', s.over ? 'Endstand' : 'bisher'),
        tileStat(String(s.over ? s.N : s.started ? s.N - s.dayNo + 1 : s.N), s.over ? 'Tage lang' : s.started ? 'Tage übrig' : 'Tage', s.started && !s.over ? 'mit heute' : '')),
      h('section', { class: 'chc' }, h('div', { class: 'chc-goals' }, goals.map((g, i) => goalLine(c, g, i, s)))),
      goals.map((g, i) => {
        const hb = L.linkedHabit(g);
        let acc = 0;
        const items = days.map((k, j) => {
          const v = hb ? (L.isDone(hb, k) ? 1 : 0) : L.goalDay(c, g, k);
          acc += v;
          return { label: s.N <= 14 ? L.DAYS[L.wdIndex(k)] : (j % 7 === 0 ? String(parse(k).getDate()) : ''), value: acc, target: g.target * (j + 1) / s.N, cls: k > todayKey() ? 'future' : 'cur', tip: `${L.fmtDate(k)}: ${L.amt(v, hb ? 'Tage' : g.unit)}, gesamt ${L.amt(acc, hb ? 'Tage' : g.unit)}` };
        });
        return h('div', { class: `g-${hb ? hb.data.color : L.COLORS[(i + 3) % L.COLORS.length]}` },
          card(g.name || 'Ziel', (hb ? 'Erledigte Tage aus dem Habit' : 'Summe über die Zeit') + ', Linie = Soll', bars({ items, max: Math.max(g.target, acc), cls: 'short' })));
      }),
      manual.length && s.started ? card('Tage', 'antippen zum Nachtragen', h('div', { class: 'rows hb-daylist' }, days.filter(k => k <= todayKey()).reverse().map(k =>
        h('button', { class: 'hb-dayrow', onclick: e => manual.length === 1 ? goalEntrySheet(c, manual[0], k) : menu(e.currentTarget, manual.map(g => ({ label: g.name, run: () => goalEntrySheet(c, g, k) }))) },
          h('span', { class: 'hb-dayname' }, k === todayKey() ? 'Heute' : L.fmtDate(k)),
          h('span', { class: 'hb-dayvals' }, manual.map(g => { const v = L.goalDay(c, g, k); return v ? h('span', {}, `${g.name} ${L.amt(v, g.unit)}`) : null; })),
          icon('plus', 16))))) : null);
  }
  build();
  return { el: pg.el, update: build, onLocal: debounce(build, 150) };
}

// ---------- statistics ----------
export function statsView() {
  const pg = page({ back: { href: '#/habits', label: 'Habits' }, title: 'Statistik', cls: 'hb-page' });
  const body = h('div', { class: 'group-wrap hb-detail' });
  pg.body.append(body);
  function build() {
    const hs = L.habits(), cs = L.counters(), chs = L.challenges();
    const P = L.period(ui.span), cm = parse(thisMonday());
    if (!hs.length && !cs.length && !chs.length) {
      fill(body, h('h1', { class: 'large-title' }, 'Statistik'), emptyState({ icon: 'chart', title: 'Noch nichts auszuwerten', text: 'Sobald du Habits abhakst, siehst du hier Quote, Serien und Verlauf.' }),
        h('div', { class: 'row-actions center' }, h('button', { class: 'btn', onclick: importSheet }, icon('download', 18), 'Aus Pixelhabits übernehmen')));
      return;
    }
    const agg = (a, b) => hs.reduce((s, hb) => { const r = L.habitRange(hb, a, b), d = L.habitDaily(hb, a, b); s.ok += r.ok; s.closed += r.closed; s.done += d.done; s.act += d.act; return s; }, { ok: 0, closed: 0, done: 0, act: 0 });
    const cur = agg(P.from, P.to), prev = P.prevFrom ? agg(P.prevFrom, P.prevTo) : null;
    const rate = cur.closed ? cur.ok / cur.closed : null, prate = prev?.closed ? prev.ok / prev.closed : null;
    const nowEv = hs.map(hb => L.weekEval(hb, cm)).filter(L.rated);
    const stats = hs.map(hb => ({ hb, st: L.habitStats(hb), r: L.habitRange(hb, P.from, P.to), pr: P.prevFrom ? L.habitRange(hb, P.prevFrom, P.prevTo) : null }));
    const best = stats.length ? stats.reduce((a, b) => (b.st.cur > a.st.cur ? b : a)) : null;
    const items = L.buckets(P).map(bk => {
      let ok = 0, n = 0;
      for (const hb of hs) for (const m of L.mondaysIn(bk.from, bk.to)) { const e = L.weekEval(hb, parse(m)); if (L.rated(e)) { n++; if (e.state === 'ok') ok++; } }
      return { label: bk.label, value: n ? Math.round(ok / n * 100) : 0, cls: bk.cur ? 'cur' : '', tip: `${bk.tip}: ${ok} von ${n} erfüllt` };
    });
    fill(body,
      h('h1', { class: 'large-title' }, 'Statistik'),
      h('div', { class: 'hb-spanrow' }, spanSeg(build)),
      hs.length ? [
        h('div', { class: 'hb-tiles' },
          tileStat(rate == null ? '–' : Math.round(rate * 100) + ' %', 'Erfüllungsquote', `${cur.ok} von ${cur.closed} Habit-Wochen`, trendPts(rate, prate, ui.span)),
          tileStat(String(cur.done), 'Erledigt', cur.act ? `${fmtNum(cur.done / cur.act * 7)} pro Habit und Woche` : ''),
          tileStat(`${nowEv.filter(e => e.state === 'ok').length}/${nowEv.length}`, 'Diese Woche', 'Habits erfüllt'),
          tileStat(String(best?.st.cur || 0), 'Beste Serie', best?.st.cur ? best.hb.title : 'Wochen am Stück')),
        h('div', { class: 'g-amber hb-accent' },
          card(`Erfüllte Habits pro ${P.monthly ? 'Monat' : 'Woche'}`, 'in Prozent', bars({ items, max: 100 })),
          card('Jahresübersicht', 'Anteil erledigter Habits pro Tag', heatmap({ weeks: 52, cellOf: k => {
            const act = hs.filter(hb => !hb.data.free && hb.data.created <= k && !L.isPaused(hb, k));
            const d = act.filter(hb => L.isDone(hb, k)).length, n = act.length;
            return { lvl: !n || !d ? 0 : d === n ? 4 : Math.min(3, Math.ceil(d / n * 3)), cls: n ? '' : 'pre', tip: n ? `${L.fmtDate(k)}: ${d} von ${n}` : L.fmtDate(k) };
          } }))),
        h('section', { class: 'home-sec' }, h('h2', { class: 'section-label' }, 'Habits'),
          h('div', { class: 'rows' }, stats.map(({ hb, st, r, pr }) => h('a', { class: `hb-statrow g-${hb.data.color || 'stone'}`, href: '#/habit/' + hb.id },
            h('span', { class: 'hb-dot' }),
            h('span', { class: 'hb-statmain' }, h('span', { class: 'hb-name' }, hb.title), h('span', { class: 'hb-meta' }, L.pausedNow(hb) ? 'pausiert' : L.habitFreq(hb), st.cur ? ` · Serie ${st.cur}` : '')),
            h('span', { class: 'hb-mini' }, Array.from({ length: 8 }, (_, i) => h('i', { class: L.weekEval(hb, addDays(cm, -7 * (7 - i))).state }))),
            h('span', { class: 'hb-rate' }, r.rate == null ? '–' : Math.round(r.rate * 100) + ' %', trendPts(r.rate, pr?.rate, ui.span))))))] : null,
      cs.length ? h('section', { class: 'home-sec' }, h('h2', { class: 'section-label' }, 'Zähler'),
        h('div', { class: 'rows' }, cs.map(c => {
          const s = L.counterSum(c, P.from, P.to), dn = L.daysIn(P.from, P.to, c.data.created);
          return h('a', { class: `hb-statrow g-${c.data.color || 'sky'}`, href: '#/zaehler/' + c.id }, h('span', { class: 'hb-dot' }),
            h('span', { class: 'hb-statmain' }, h('span', { class: 'hb-name' }, c.title), h('span', { class: 'hb-meta' }, `heute ${fmtNum(L.logVal(c, todayKey()))} · ${dn ? fmtNum(s / dn) : '–'} pro Tag`)),
            h('span', { class: 'hb-rate' }, fmtNum(s)));
        }))) : null,
      chs.length ? h('section', { class: 'home-sec' }, h('h2', { class: 'section-label' }, 'Challenges'),
        h('div', { class: 'rows' }, chs.map(c => {
          const s = L.challengeSummary(c);
          return h('a', { class: 'hb-statrow g-amber', href: '#/challenge/' + c.id }, h('span', { class: 'hb-dot' }),
            h('span', { class: 'hb-statmain' }, h('span', { class: 'hb-name' }, c.title), h('span', { class: 'hb-meta' }, `${L.fmtDate(c.data.start)} bis ${L.fmtDate(s.end)} · ${s.over ? (s.reached === (c.data.goals || []).length ? 'geschafft' : 'beendet') : s.started ? `Tag ${s.dayNo} von ${s.N}` : 'geplant'}`)),
            h('span', { class: 'hb-rate' }, s.pct + ' %'));
        }))) : null,
      h('nav', { class: 'home-foot hb-foot' }, h('a', { href: '#/habits', onclick: e => { e.preventDefault(); importSheet(); } }, icon('download', 16), 'Aus Pixelhabits übernehmen')));
  }
  build();
  return { el: pg.el, update: build, onLocal: debounce(build, 200) };
}
