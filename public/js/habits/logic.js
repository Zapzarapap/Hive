// Habits, counters and challenges: dates, evaluation and statistics.
// Ported from Pixelhabits so a habit is judged exactly as it was there.
//
// Storage: each habit, counter and challenge is one Hive item (type
// 'habit' | 'counter' | 'challenge'), synced like every other item. Daily
// values sit in item.data.log as { key: [value, changedAt] }; sync merges
// the log key by key (db.js), so ticking on two devices never loses a day.
import * as db from '../db.js';

export const HABIT_TYPES = ['habit', 'counter', 'challenge'];
export const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const DAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const MONTHS_LONG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
// the Hive group palette, in the order new habits get them
export const COLORS = ['sage', 'sky', 'clay', 'iris', 'teal', 'amber', 'rose', 'plum', 'olive', 'stone'];

// ---------- dates (local days as 'YYYY-MM-DD') ----------
const pad = n => String(n).padStart(2, '0');
export const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));
export const todayKey = () => key(new Date());
export const thisMonday = () => key(mondayOf(new Date()));
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
export const okKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
export const wdIndex = k => (parse(k).getDay() + 6) % 7;
export const minK = (a, b) => (a < b ? a : b), maxK = (a, b) => (a > b ? a : b);
export function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 864e5 + 1) / 7);
}
export const fmtDay = d => `${d.getDate()}. ${MONTHS[d.getMonth()]}`;
export const fmtDate = k => { const d = parse(k); return `${DAYS[wdIndex(k)]}, ${fmtDay(d)}`; };
export function fmtRange(mon) {
  const sun = addDays(mon, 6);
  return mon.getMonth() === sun.getMonth() ? `${mon.getDate()}.–${sun.getDate()}. ${MONTHS[sun.getMonth()]}` : `${fmtDay(mon)} – ${fmtDay(sun)}`;
}
export const fmtNum = n => Number(n).toLocaleString('de-DE', { maximumFractionDigits: 1 });

// "3,5" · "1:30" · "70.000" · "2 h" -> number (empty = 0, invalid = NaN)
export function parseAmount(s) {
  s = String(s ?? '').replace(/\s/g, '').replace(/h$/i, '');
  if (!s) return 0;
  const m = /^(\d+):(\d{1,2})$/.exec(s);
  let v;
  if (m) v = +m[1] + +m[2] / 60;
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) v = Number(s.replace(/\./g, ''));
  else v = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Math.round(v * 100) / 100;
}

// ---------- the items ----------
const live = type => db.allRaw().filter(i => i.type === type && !i.deleted && !i.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.created - b.created);
// daily first, then by how often per week; "Vermeiden" after the daily ones
// they resemble; within a group the order you set
// habits without a goal ("frei") come last
const freqRank = h => h.data.free ? 8 : h.data.neg ? 1.5 : 8 - (h.data.target || 7);
export const habits = () => live('habit').map((h, i) => [h, i]).sort((a, b) => freqRank(a[0]) - freqRank(b[0]) || a[1] - b[1]).map(x => x[0]);
export const counters = () => live('counter');
export const challenges = () => live('challenge').sort((a, b) => (a.data.start > b.data.start ? -1 : a.data.start < b.data.start ? 1 : 0));
export const getAny = id => { const it = db.getRaw(id); return it && !it.deleted && HABIT_TYPES.includes(it.type) ? it : null; };

export const logVal = (it, k) => { const e = it.data.log?.[k]; return e ? e[0] : 0; };
// write one day's value (0 clears it, but stays as a dated entry for the merge)
export function setLog(id, k, v) {
  return db.update(id, it => { (it.data.log ||= {})[k] = [v, Date.now()]; });
}
export const logKeys = it => Object.keys(it.data.log || {}).filter(k => it.data.log[k][0]);

// ---------- habit logic ----------
export const isSlip = (h, k) => logVal(h, k) === 1; // stored tick (for "Vermeiden" = a slip)
export const isPaused = (h, k) => (h.data.pauses || []).some(p => k >= p.from && (!p.to || k <= p.to));
// done? normal: ticked. avoid: every active day up to today without a slip
export const isDone = (h, k) => h.data.neg ? k >= h.data.created && k <= todayKey() && !isPaused(h, k) && !isSlip(h, k) : isSlip(h, k);
export const freqLabel = t => t >= 7 ? 'täglich' : `${t}× pro Woche`;
export const habitFreq = h => h.data.free ? 'ohne Ziel' : h.data.neg ? (h.data.limit ? `vermeiden, max. ${h.data.limit}× pro Woche` : 'vermeiden') : freqLabel(h.data.target);
// a missed day: a slip, or an open past day of a daily habit
export const isMiss = (h, k) => h.data.neg ? k >= h.data.created && k <= todayKey() && !isPaused(h, k) && isSlip(h, k)
  : !h.data.free && !isDone(h, k) && !isPaused(h, k) && h.data.target >= 7 && k < todayKey() && k >= h.data.created;
export function doneKeys(h) {
  if (!h.data.neg) return logKeys(h);
  const out = [], today = todayKey();
  for (let d = parse(h.data.created); key(d) <= today; d = addDays(d, 1)) if (isDone(h, key(d))) out.push(key(d));
  return out;
}
export const openPause = h => (h.data.pauses || []).find(p => !p.to);
export const pausedNow = h => isPaused(h, todayKey());
export const rated = e => e.state !== 'none' && e.state !== 'paused' && e.state !== 'free';

export function toggleDay(h, k) {
  const on = !isSlip(h, k);
  db.update(h.id, it => {
    (it.data.log ||= {})[k] = [on ? 1 : 0, Date.now()];
    if (on && !it.data.neg && k < it.data.created) it.data.created = k; // filling in before the start is fine
  });
  return on;
}

// one week: ok | fail | open | future | paused | none
export function weekEval(h, mon) {
  const today = todayKey(), created = h.data.created;
  const days = Array.from({ length: 7 }, (_, i) => key(addDays(mon, i)));
  const active = days.filter(k => k >= created);
  if (!active.length) return { state: 'none', done: 0, target: 0, missing: 0 };
  const liveDays = active.filter(k => !isPaused(h, k));
  const done = days.filter(k => isDone(h, k)).length;
  if (!liveDays.length) return { state: 'paused', done, target: 0, missing: 0 };
  // no goal: just ticks, a week is never missed
  if (h.data.free) return { state: 'free', done, target: 0, missing: 0, slips: 0 };
  // weeks cut by the start or a pause count in part: 4×/week on 3 active days -> 2
  const target = h.data.neg ? Math.max(0, liveDays.length - (h.data.limit || 0)) : Math.min(h.data.target, Math.ceil(h.data.target * liveDays.length / 7));
  const slips = h.data.neg ? liveDays.filter(k => k <= today && isSlip(h, k)).length : 0;
  let state;
  if (done >= target) state = 'ok';
  else if (days[6] < today) state = 'fail';
  else if (days[0] > today) state = 'future';
  else {
    const left = days.filter(k => k >= today && k >= created && !isPaused(h, k) && !isDone(h, k)).length;
    state = done + left < target ? 'fail' : 'open'; // out of reach = missed
  }
  return { state, done, target, missing: Math.max(0, target - done), slips };
}

export function habitStats(h) {
  const ws = [];
  const end = parse(thisMonday());
  for (let m = mondayOf(parse(h.data.created)); m <= end; m = addDays(m, 7)) ws.push(weekEval(h, m));
  const closed = ws.filter(e => e.state === 'ok' || e.state === 'fail');
  const ok = closed.filter(e => e.state === 'ok').length;
  let cur = 0;
  for (let i = ws.length - 1; i >= 0; i--) {
    if ((i === ws.length - 1 && ws[i].state === 'open') || ws[i].state === 'paused') continue; // a pause keeps the streak
    if (ws[i].state === 'ok') cur++; else break;
  }
  let best = 0, run = 0;
  for (const e of ws) { if (e.state === 'ok') best = Math.max(best, ++run); else if (e.state === 'fail') run = 0; }
  return { rate: closed.length ? ok / closed.length : null, ok, closedN: closed.length, cur, best, total: doneKeys(h).length };
}

// ---------- counters ----------
export const RESETS = [['never', 'Nie'], ['day', 'Täglich'], ['week', 'Wöchentlich'], ['month', 'Monatlich'], ['year', 'Jährlich']];
export const RESET_NOW = { never: 'gesamt', day: 'heute', week: 'diese Woche', month: 'diesen Monat', year: 'dieses Jahr' };
export const RESET_PREV = { day: 'gestern', week: 'letzte Woche', month: 'letzten Monat', year: 'letztes Jahr' };
export const RESET_HINT = {
  never: 'Die Zahl zählt dauerhaft hoch.',
  day: 'Die Zahl startet jeden Tag neu.',
  week: 'Die Zahl startet jeden Montag neu.',
  month: 'Die Zahl startet am Ersten jedes Monats neu.',
  year: 'Die Zahl startet am 1. Januar neu.',
};
export function counterWindow(c, prev = false) {
  const t = parse(todayKey());
  let a, b;
  const r = c.data.reset;
  if (r === 'day') { a = b = prev ? addDays(t, -1) : t; }
  else if (r === 'week') { a = addDays(mondayOf(t), prev ? -7 : 0); b = addDays(a, 6); }
  else if (r === 'month') { a = new Date(t.getFullYear(), t.getMonth() - (prev ? 1 : 0), 1); b = new Date(a.getFullYear(), a.getMonth() + 1, 0); }
  else if (r === 'year') { a = new Date(t.getFullYear() - (prev ? 1 : 0), 0, 1); b = new Date(a.getFullYear(), 11, 31); }
  else return { from: '0000-00-00', to: prev ? '0000-00-00' : '9999-99-99' };
  return { from: key(a), to: key(b) };
}
export function counterTotals(c) {
  const today = todayKey(), cw = counterWindow(c), pw = counterWindow(c, true);
  let total = 0, cur = 0, prev = 0, max = 0, maxDay = null;
  for (const k of logKeys(c)) {
    const v = logVal(c, k);
    total += v;
    if (k >= cw.from && k <= cw.to) cur += v;
    if (k >= pw.from && k <= pw.to) prev += v;
    if (v > max) { max = v; maxDay = k; }
  }
  return { total, today: logVal(c, today), cur, prev, max, maxDay };
}
export function bump(c, d) {
  const k = todayKey();
  const v = Math.max(0, Math.round((logVal(c, k) + d) * 100) / 100);
  setLog(c.id, k, v);
  return v;
}
export const counterSum = (c, a, b) => logKeys(c).reduce((s, k) => (k >= a && k <= b ? s + logVal(c, k) : s), 0);

// ---------- challenges ----------
export const chEnd = c => key(addDays(parse(c.data.start), c.data.days - 1));
export const linkedHabit = g => (g.habit && getAny(g.habit)?.type === 'habit' ? getAny(g.habit) : null);
export const goalKey = (g, k) => g.id + '|' + k;
export const goalDay = (c, g, k) => logVal(c, goalKey(g, k));
export function goalDone(c, g) {
  const end = chEnd(c), h = linkedHabit(g);
  if (h) {
    let n = 0;
    for (let d = parse(c.data.start), e = minK(end, todayKey()); key(d) <= e; d = addDays(d, 1)) if (isDone(h, key(d))) n++;
    return n;
  }
  let s = 0;
  for (let d = parse(c.data.start); key(d) <= end; d = addDays(d, 1)) s += goalDay(c, g, key(d));
  return Math.round(s * 100) / 100;
}
export function challengeSummary(c) {
  const today = todayKey(), end = chEnd(c), N = c.data.days;
  const started = c.data.start <= today, over = end < today;
  const dayNo = over ? N : started ? daysBetween(c.data.start, today) + 1 : 0;
  let sum = 0, reached = 0;
  const goals = c.data.goals || [];
  goals.forEach(g => { const d = goalDone(c, g); sum += Math.min(1, d / g.target); if (d >= g.target) reached++; });
  return { N, dayNo, started, over, end, reached, pct: goals.length ? Math.round(sum / goals.length * 100) : 0 };
}
export const isRunning = c => { const s = challengeSummary(c); return s.started && !s.over; };
export const amt = (v, u) => `${fmtNum(v)}${u ? ' ' + (fmtNum(v) === '1' && u === 'Tage' ? 'Tag' : u) : ''}`;

// ---------- statistics ----------
export const SPANS = [['4w', '4 Wochen'], ['3m', '3 Monate'], ['1y', '12 Monate'], ['all', 'Gesamt']];
export const SPAN_PREV = { '4w': 'den 4 Wochen davor', '3m': 'den 3 Monaten davor', '1y': 'den 12 Monaten davor' };
function earliestKey() {
  let e = todayKey();
  habits().forEach(h => { e = minK(e, h.data.created); });
  counters().forEach(c => { e = minK(e, c.data.created); });
  challenges().forEach(c => { e = minK(e, c.data.start); });
  return e;
}
// the chosen span: n weeks up to this one, plus as many before it
export function period(span) {
  const cm = parse(thisMonday());
  const weeks = span === '4w' ? 4 : span === '3m' ? 13 : span === '1y' ? 52
    : Math.max(4, Math.floor(daysBetween(key(mondayOf(parse(earliestKey()))), key(cm)) / 7) + 1);
  const from = key(addDays(cm, -7 * (weeks - 1)));
  return {
    span, from, to: todayKey(), weeks, monthly: weeks > 13,
    prevFrom: span === 'all' ? null : key(addDays(parse(from), -7 * weeks)),
    prevTo: key(addDays(parse(from), -1)),
  };
}
export function buckets(P, daily = false) {
  const out = [], today = todayKey();
  if (daily) {
    for (let d = parse(P.from); key(d) <= today; d = addDays(d, 1)) {
      const k = key(d);
      out.push({ from: k, to: k, label: `${d.getDate()}.`, tip: fmtDate(k), cur: k === today });
    }
  } else if (!P.monthly) {
    for (let m = parse(P.from); key(m) <= today; m = addDays(m, 7)) {
      const k = key(m);
      out.push({ from: k, to: key(addDays(m, 6)), label: String(isoWeek(m)), tip: `KW ${isoWeek(m)}`, cur: k === thisMonday() });
    }
  } else {
    const f = parse(P.from);
    for (let d = new Date(f.getFullYear(), f.getMonth(), 1); key(d) <= today; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      const e = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      out.push({ from: maxK(key(d), P.from), to: key(e), cur: key(e) >= today, label: MONTHS[d.getMonth()].slice(0, 1), tip: `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}` });
    }
  }
  return out;
}
export function mondaysIn(a, b) {
  const out = [], cm = thisMonday();
  for (let m = mondayOf(parse(a)); key(m) <= minK(b, cm); m = addDays(m, 7)) if (key(m) >= a) out.push(key(m));
  return out;
}
export function daysIn(a, b, from) {
  const s = maxK(a, from), e = minK(b, todayKey());
  return s > e ? 0 : daysBetween(s, e) + 1;
}
export function habitRange(h, a, b) {
  let ok = 0, closed = 0, done = 0, target = 0, open = false;
  for (const m of mondaysIn(a, b)) {
    const e = weekEval(h, parse(m));
    if (!rated(e)) continue;
    if (e.state === 'ok') ok++;
    if (e.state === 'ok' || e.state === 'fail') closed++;
    if (e.state === 'open') open = true;
    done += e.done; target += e.target;
  }
  return { ok, closed, rate: closed ? ok / closed : null, done, target, open };
}
export function habitDaily(h, a, b) {
  let act = 0, done = 0;
  const s = maxK(a, h.data.created), e = minK(b, todayKey());
  for (let d = parse(s); key(d) <= e; d = addDays(d, 1)) {
    const k = key(d);
    if (isDone(h, k)) done++;
    if (!isPaused(h, k)) act++;
  }
  return { done, act, perDay: act ? done / act : null };
}

// ---------- reminders ----------
// A habit reminder is a time of day: data.remind = { time: 'HH:MM', tz }.
// It comes on days where the habit is still open; for "3× per week" only while
// the week's goal isn't reached. Keep in step with worker/src/habits.js.
export function wantsReminder(h, k) {
  if (h.data.neg || k < h.data.created || isPaused(h, k) || isDone(h, k)) return false;
  if (h.data.target >= 7) return true;
  return weekEval(h, mondayOf(parse(k))).done < h.data.target;
}
export function nextReminder(h, now = Date.now()) {
  const r = h.data.remind;
  if (!r || !/^\d{1,2}:\d{2}$/.test(r.time || '') || h.deleted || h.archived) return null;
  const [hh, mm] = r.time.split(':').map(Number);
  const base = new Date(now);
  for (let i = 0; i < 15; i++) {
    const d = addDays(base, i);
    const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm).getTime();
    if (at <= now) continue;
    if (wantsReminder(h, key(d))) return at;
  }
  return null;
}
