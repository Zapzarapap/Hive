// Calendar rules: which day an entry falls on, and when it reminds.
// Pure functions without imports, because the app and the worker both need
// them: worker/src/calendar.js is an identical copy (test: diff the two).
//
// An entry ("when"): {
//   date, end      first and last day, YYYY-MM-DD
//   from, to       HH:MM, or null for the whole day; a deadline has no `to`;
//                  `to` <= `from` on one day runs past midnight
//   repeat         null | { f: 'd'|'w'|'m'|'y', n, days?: [0=Mo..6], nth?: [n, wd], until? }
//   skip           days of the series that were taken out
//   before         minutes before the start to remind, null = never
//   tz             time zone the wall times belong to
// }

const pad = n => String(n).padStart(2, '0');
const utc = k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
const keyOf = ms => new Date(ms).toISOString().slice(0, 10);
export const isDay = k => typeof k === 'string' && /^\d{4}-\d\d-\d\d$/.test(k) && keyOf(utc(k)) === k;
export const isTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
export const addDays = (k, n) => keyOf(utc(k) + n * 864e5);
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const weekday = k => (new Date(utc(k)).getUTCDay() + 6) % 7;
export const monday = k => addDays(k, -weekday(k));
const months = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + +b.slice(5, 7) - +a.slice(5, 7);
const monthLen = k => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7), 0)).getUTCDate();

// does a round of the series begin on day k?
export function startsOn(w, k) {
  if (k === w.date) return !w.skip?.includes(k);
  const r = w.repeat;
  if (!r || k < w.date || (r.until && k > r.until) || w.skip?.includes(k)) return false;
  const n = r.n || 1, dom = +k.slice(8, 10);
  if (r.f === 'd') return diffDays(w.date, k) % n === 0;
  if (r.f === 'w') return (r.days?.length ? r.days : [weekday(w.date)]).includes(weekday(k)) && (diffDays(monday(w.date), monday(k)) / 7) % n === 0;
  if (r.f === 'm') {
    if (months(w.date, k) % n) return false;
    if (r.nth) return weekday(k) === r.nth[1] && (r.nth[0] > 0 ? Math.ceil(dom / 7) === r.nth[0] : Math.ceil((monthLen(k) - dom + 1) / 7) === -r.nth[0]);
    return dom === +w.date.slice(8, 10);
  }
  if (r.f === 'y') {
    if ((+k.slice(0, 4) - +w.date.slice(0, 4)) % n) return false;
    // 29 February falls on the 28th in other years
    return k.slice(5) === w.date.slice(5) || (w.date.slice(5) === '02-29' && k.slice(5) === '02-28' && monthLen(k) === 28);
  }
  return false;
}

// Days after the first. An entry that only runs past midnight counts as its first day.
export function spanOf(w) {
  const n = w.end && w.end > w.date ? diffDays(w.date, w.end) : 0;
  return n === 1 && w.from && w.to && w.to <= w.from ? 0 : n;
}
// first day of the round that covers day k, or null
export function roundOn(w, k) {
  for (let i = 0, s = spanOf(w); i <= s; i++) { const a = addDays(k, -i); if (a < w.date) return null; if (startsOn(w, a)) return a; }
  return null;
}

// first day on or after k on which a round begins, looking up to four years ahead
export function nextRound(w, k) {
  if (!w.repeat) return w.date >= k && startsOn(w, w.date) ? w.date : null;
  if (w.repeat.f === 'y') { for (let y = +k.slice(0, 4), z = y + 4; y <= z; y++) { const d = isDay(`${y}${w.date.slice(4)}`) ? `${y}${w.date.slice(4)}` : `${y}-02-28`; if (d >= k && startsOn(w, d)) return d; } return null; }
  for (let i = 0; i < 1500; i++) { const d = addDays(k, i); if (w.repeat.until && d > w.repeat.until) return null; if (startsOn(w, d)) return d; }
  return null;
}

// ---------- reminders ----------
function partsIn(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
}
export function zoneOk(tz) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return !!tz; } catch { return false; } }
export function wallIn(ms, tz) { const p = partsIn(ms, tz); return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; }
// the moment a wall-clock time happens in a time zone
export function momentOf(k, time, tz) {
  const want = utc(k) + (+time.slice(0, 2) * 60 + +time.slice(3, 5)) * 6e4;
  let guess = want;
  for (let i = 0; i < 2; i++) { const p = wallIn(guess, tz); guess -= utc(p.day) + (+p.time.slice(0, 2) * 60 + +p.time.slice(3, 5)) * 6e4 - want; }
  return guess;
}

// whole days remind at nine in the morning
const WHOLE_DAY = '09:00';
// next reminder after `after` (ms) -> { at, day } or null
export function nextReminder(w, after) {
  if (!w || !Number.isFinite(w.before) || w.before < 0 || !isDay(w.date)) return null;
  const tz = zoneOk(w.tz) ? w.tz : 'Europe/Berlin', time = isTime(w.from) ? w.from : WHOLE_DAY;
  const days = Math.floor(w.before / 1440), rest = w.before % 1440;
  const at = k => momentOf(addDays(k, -days), time, tz) - rest * 6e4;
  if (!w.repeat) { const t = at(w.date); return t > after && startsOn(w, w.date) ? { at: t, day: w.date } : null; }
  const r = w.repeat, n = r.n || 1;
  let k = addDays(wallIn(after, tz).day, days);
  if (k < w.date) k = w.date;
  const try1 = d => { if (!startsOn(w, d)) return null; const t = at(d); return t > after ? { at: t, day: d } : null; };
  if (r.f === 'y') {
    // look at one day per year instead of walking there
    for (let y = +k.slice(0, 4), to = y + n * (2 + (w.skip?.length || 0)); y <= to; y++) {
      const md = w.date.slice(5), d = isDay(`${y}-${md}`) ? `${y}-${md}` : `${y}-02-28`, hit = try1(d);
      if (hit) return hit;
    }
    return null;
  }
  // long enough for one full round, plus the days that were taken out
  const step = r.f === 'd' ? n : r.f === 'w' ? 7 * n : 31 * n + 62;
  for (let i = 0, to = step * (2 + Math.min(50, w.skip?.length || 0)) + 1; i <= to; i++) {
    const d = addDays(k, i);
    if (r.until && d > r.until) return null;
    const hit = try1(d);
    if (hit) return hit;
  }
  return null;
}
