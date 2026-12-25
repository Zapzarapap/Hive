// Calendar files (.ics, RFC 5545): reading exports from Google, Apple, Outlook
// or Thunderbird, and writing everything in Hive's calendar.
import { addDays, isDay, isTime, momentOf, startsOn, wallIn, weekday, zoneOk } from './rules.js';

const WD = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const dash = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const unesc = s => s.replace(/\\([nN,;\\])/g, (m, c) => (c === 'n' || c === 'N' ? '\n' : c)).trim();
const esc = s => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

// ---------- reading ----------
function parseLine(line) {
  // the value starts at the first colon outside quotes
  let q = false, i = 0;
  for (; i < line.length; i++) { if (line[i] === '"') q = !q; else if (line[i] === ':' && !q) break; }
  const [name, ...ps] = line.slice(0, i).match(/(?:[^;"]|"[^"]*")+/g) || [''];
  const params = Object.fromEntries(ps.map(p => { const [k, ...v] = p.split('='); return [k.toUpperCase(), v.join('=').replace(/^"|"$/g, '')]; }));
  return { name: name.toUpperCase(), params, value: line.slice(i + 1) };
}
// -> { day, time } in `zone`; time is null for whole days
function moment(p, value, zone) {
  const m = value.trim().match(/^(\d{8})(?:T(\d\d)(\d\d)\d\d(Z?))?$/);
  if (!m || !isDay(dash(m[1]))) return null;
  const day = dash(m[1]);
  if (!m[2]) return { day, time: null };
  const time = `${m[2]}:${m[3]}`;
  if (!isTime(time)) return null;
  const tz = m[4] ? 'UTC' : p.TZID;
  if (!tz || tz === zone || !zoneOk(tz)) return { day, time };
  return wallIn(momentOf(day, time, tz), zone);
}
function duration(v) {
  const m = v.trim().match(/^([+-]?)P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  return m ? (m[1] === '-' ? -1 : 1) * ((+m[2] || 0) * 10080 + (+m[3] || 0) * 1440 + (+m[4] || 0) * 60 + (+m[5] || 0)) : null;
}
function shift(day, time, by) { const t = +time.slice(0, 2) * 60 + +time.slice(3, 5) + by, d = Math.floor(t / 1440), r = t - d * 1440; return { day: addDays(day, d), time: `${String(Math.floor(r / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}` }; }

// Rules Hive can't express return null; the entry then comes in once, without repeating.
function rule(value, w, zone) {
  const r = Object.fromEntries(value.trim().split(';').map(x => x.split('=')));
  const f = { DAILY: 'd', WEEKLY: 'w', MONTHLY: 'm', YEARLY: 'y' }[r.FREQ];
  if (!f || r.BYSETPOS || r.BYWEEKNO || r.BYYEARDAY || r.BYHOUR || r.BYMINUTE) return null;
  const out = { f, n: Math.max(1, +r.INTERVAL || 1) };
  const by = r.BYDAY ? r.BYDAY.split(',').map(x => x.match(/^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/)) : null;
  if (by?.some(x => !x)) return null;
  if (by && f === 'w') { if (by.some(x => x[1])) return null; out.days = by.map(x => WD.indexOf(x[2])).sort(); }
  else if (by && f === 'm') { if (by.length !== 1 || !+by[0][1] || r.BYMONTHDAY) return null; out.nth = [+by[0][1], WD.indexOf(by[0][2])]; }
  else if (by && f === 'd' && out.n === 1 && by.every(x => !x[1])) { out.f = 'w'; out.days = by.map(x => WD.indexOf(x[2])).sort(); }
  else if (by) return null;
  const dom = +w.date.slice(8), mon = +w.date.slice(5, 7);
  if (r.BYMONTHDAY && (!['m', 'y'].includes(f) || +r.BYMONTHDAY !== dom)) return null;
  if (r.BYMONTH && (f !== 'y' || +r.BYMONTH !== mon)) return null;
  if (r.UNTIL) { const u = moment({}, r.UNTIL, zone); if (!u) return null; out.until = u.day; }
  if (r.COUNT) {
    // Hive keeps the last day instead of a number of rounds
    let left = Math.min(+r.COUNT || 1, 2000), k = w.date, last = k;
    for (let i = 0; left > 0 && i < 40000; i++, k = addDays(k, 1)) if (startsOn({ date: w.date, repeat: out }, k)) { last = k; left--; }
    out.until = last;
  }
  return out;
}

export function parseIcs(text, zone) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter(Boolean).map(parseLine);
  const out = [];
  let ev = null, inner = [], simplified = 0, skipped = 0;
  for (const l of lines) {
    const v = l.value.trim().toUpperCase();
    if (l.name === 'BEGIN') { if (ev) inner.push(v); else if (v === 'VEVENT') ev = { ex: [] }; continue; }
    if (l.name === 'END') { if (inner.length) inner.pop(); else if (ev && v === 'VEVENT') { const e = build(ev); if (e) out.push(e); else skipped++; ev = null; } continue; }
    if (!ev) continue;
    if (inner.length) { if (inner[0] === 'VALARM' && l.name === 'TRIGGER' && !ev.alarm) ev.alarm = l; continue; }
    if (l.name === 'EXDATE') ev.ex.push(l); else ev[l.name] = l;
  }
  function build(x) {
    if (!x.DTSTART || x.STATUS?.value.trim().toUpperCase() === 'CANCELLED' && !x['RECURRENCE-ID']) return null;
    const a = moment(x.DTSTART.params, x.DTSTART.value, zone);
    if (!a) return null;
    const w = { date: a.day, end: a.day, from: a.time, to: null };
    let b = x.DTEND && moment(x.DTEND.params, x.DTEND.value, zone);
    const len = !b && x.DURATION ? duration(x.DURATION.value) : null;
    if (len > 0) b = a.time ? shift(a.day, a.time, len) : { day: addDays(a.day, Math.ceil(len / 1440)), time: null };
    if (b && a.time && b.time && (b.day > a.day || b.time > a.time)) { w.end = b.day; w.to = b.time; }
    // the end of whole days is exclusive in the file
    else if (b && !a.time && b.day > a.day) w.end = addDays(b.day, -1);
    if (x.RRULE) { const r = rule(x.RRULE.value, w, zone); if (r) w.repeat = r; else simplified++; }
    else if (x.RDATE) simplified++;
    if (x.ex.length && w.repeat) w.skip = x.ex.flatMap(l => l.value.split(',').map(v => moment(l.params, v, zone)?.day)).filter(Boolean).sort();
    const t = x.alarm && !/END/i.test(x.alarm.params.RELATED || '') && duration(x.alarm.value);
    if (typeof t === 'number' && t <= 0) w.before = a.time ? -t : Math.max(0, Math.ceil(-t / 1440)) * 1440;
    const title = unesc(x.SUMMARY?.value || '') || 'Ohne Titel', cats = (x.CATEGORIES?.value || '').toLowerCase();
    const kind = ['abgabe', 'geburtstag', 'arbeit', 'freizeit', 'reise'].find(k => cats.includes(k)) || (/geburtstag|birthday/i.test(title) && !a.time && w.repeat?.f === 'y' ? 'geburtstag' : 'termin');
    const rid = x['RECURRENCE-ID'] && moment(x['RECURRENCE-ID'].params, x['RECURRENCE-ID'].value, zone)?.day;
    return { title, kind, ...w, loc: unesc(x.LOCATION?.value || ''), text: unesc(x.DESCRIPTION?.value || ''), uid: (x.UID?.value || '').trim(), rid, cancelled: x.STATUS?.value.trim().toUpperCase() === 'CANCELLED' };
  }
  // a moved round: take the day out of its series, keep the moved one on its own
  for (const e of out) if (e.rid) { const s = out.find(o => o.uid === e.uid && !o.rid && o.repeat); if (s) s.skip = [...new Set([...(s.skip || []), e.rid])].sort(); }
  return { events: out.filter(e => !e.cancelled), simplified, skipped };
}

// ---------- writing ----------
const flat = k => k.replace(/-/g, '');
const stamp = ms => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
// lines are folded at 75 bytes, never inside a character
function fold(line) {
  const enc = new TextEncoder(); let out = '', n = 0;
  for (const c of line) { const b = enc.encode(c).length; if (n + b > 74) { out += '\r\n '; n = 1; } out += c; n += b; }
  return out;
}
function rrule(r, w, tz) {
  let s = 'FREQ=' + { d: 'DAILY', w: 'WEEKLY', m: 'MONTHLY', y: 'YEARLY' }[r.f] + (r.n > 1 ? ';INTERVAL=' + r.n : '');
  if (r.f === 'w' && r.days?.length) s += ';BYDAY=' + r.days.map(d => WD[d]).join(',');
  if (r.nth) s += ';BYDAY=' + r.nth[0] + WD[r.nth[1]];
  if (r.until) s += ';UNTIL=' + (w.from ? stamp(momentOf(r.until, '23:59', tz)) : flat(r.until));
  return s;
}
// Times are written as UTC for single entries; a series keeps its local time
// across summer time, so it names the zone and brings its definition along.
export function toIcs(list, kindName) {
  const zones = new Set(), body = [];
  for (const e of list) {
    const tz = zoneOk(e.tz) ? e.tz : 'Europe/Berlin', series = !!e.repeat;
    const at = (name, k, t) => {
      if (!t) return `${name};VALUE=DATE:${flat(k)}`;
      if (!series) return `${name}:${stamp(momentOf(k, t, tz))}`;
      zones.add(tz); return `${name};TZID=${tz}:${flat(k)}T${t.replace(':', '')}00`;
    };
    // a deadline is a moment: without an end
    const last = e.from && e.to && e.to <= e.from && !(e.end > e.date) ? addDays(e.date, 1) : e.end || e.date;
    body.push('BEGIN:VEVENT', 'UID:' + (e.uid || e.id.replace(':', '-') + '@hive'), 'DTSTAMP:' + stamp(Date.now()), at('DTSTART', e.date, e.from),
      ...(!e.from ? [at('DTEND', addDays(e.end || e.date, 1), null)] : e.to ? [at('DTEND', last, e.to)] : []),
      ...(series ? ['RRULE:' + rrule(e.repeat, e, tz)] : []),
      ...(series ? (e.skip || []).map(k => at('EXDATE', k, e.from)) : []),
      'SUMMARY:' + esc(e.title), 'CATEGORIES:' + esc(kindName(e)),
      ...(e.loc ? ['LOCATION:' + esc(e.loc)] : []), ...(e.text ? ['DESCRIPTION:' + esc(e.text)] : []),
      ...(Number.isFinite(e.before) ? ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(e.title), `TRIGGER:-PT${e.before}M`, 'END:VALARM'] : []),
      'END:VEVENT');
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hive//Kalender//DE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Hive', ...[...zones].flatMap(vtimezone), ...body, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
// offsets of this year's changes, repeated every year on the same weekday of the month
function vtimezone(tz) {
  const y = new Date().getFullYear(), off = k => (momentOf(k, '12:00', 'UTC') - momentOf(k, '12:00', tz)) / 6e4;
  const o = m => `${m < 0 ? '-' : '+'}${String(Math.floor(Math.abs(m) / 60)).padStart(2, '0')}${String(Math.abs(m) % 60).padStart(2, '0')}`;
  const parts = [], first = `${y}-01-01`;
  for (let i = 1, prev = off(first); i < 365; i++) {
    const k = addDays(first, i), now = off(k);
    if (now === prev) continue;
    const dom = +k.slice(8), nth = dom > 21 ? -1 : Math.ceil(dom / 7), type = now > prev ? 'DAYLIGHT' : 'STANDARD';
    // the change is at 01:00 UTC in Europe, 02:00 local elsewhere
    const at = tz.startsWith('Europe/') ? 60 + prev : 120, t = `${String(Math.floor(at / 60)).padStart(2, '0')}${String(at % 60).padStart(2, '0')}00`;
    parts.push(`BEGIN:${type}`, `DTSTART:1970${flat(k).slice(4, 6)}${flat(nthDay(1970, +k.slice(5, 7), nth, weekday(k))).slice(6)}T${t}`, `TZOFFSETFROM:${o(prev)}`, `TZOFFSETTO:${o(now)}`, `RRULE:FREQ=YEARLY;BYMONTH=${+k.slice(5, 7)};BYDAY=${nth}${WD[weekday(k)]}`, `END:${type}`);
    prev = now;
  }
  if (!parts.length) parts.push('BEGIN:STANDARD', 'DTSTART:19700101T000000', `TZOFFSETFROM:${o(off(first))}`, `TZOFFSETTO:${o(off(first))}`, 'END:STANDARD');
  return ['BEGIN:VTIMEZONE', 'TZID:' + tz, ...parts, 'END:VTIMEZONE'];
}
function nthDay(y, m, nth, wd) {
  const a = `${y}-${String(m).padStart(2, '0')}-01`, first = addDays(a, (wd - weekday(a) + 7) % 7);
  if (nth > 0) return addDays(first, (nth - 1) * 7);
  let k = first; while (addDays(k, 7).slice(0, 7) === a.slice(0, 7)) k = addDays(k, 7);
  return k;
}
