// Calendar data. An entry is an item of type 'event' (its "when" is in data,
// see rules.js). A note that is shown in the calendar stays a note: it carries
// the same fields in data.cal, so there is never a second copy of it.
import * as db from '../db.js';
import { displayTitle } from '../shell.js';
import { addDays, diffDays, startsOn, spanOf, roundOn } from './rules.js';

export const KINDS = {
  termin: { name: 'Termin', icon: 'cal', color: 'sky' }, abgabe: { name: 'Abgabe', icon: 'due', color: 'clay' }, geburtstag: { name: 'Geburtstag', icon: 'cake', color: 'rose' },
  arbeit: { name: 'Arbeit', icon: 'briefcase', color: 'iris' }, freizeit: { name: 'Freizeit', icon: 'heart', color: 'sage' }, reise: { name: 'Reise', icon: 'plane', color: 'teal' },
  notiz: { name: 'Notiz', icon: 'note', color: 'amber' }, feiertag: { name: 'Feiertag', icon: 'star', color: 'stone' },
};
export const PICK = ['termin', 'abgabe', 'geburtstag', 'arbeit', 'freizeit', 'reise'];

const pad = n => String(n).padStart(2, '0');
export const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => keyOf(new Date());
export const myZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
export const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
export const hhmm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const dateOf = k => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
export const fmt = (k, o) => dateOf(k).toLocaleDateString('de-DE', o);

// ---------- entries ----------
const eventEntry = it => ({ ...it.data, id: it.id, title: it.title || 'Ohne Titel', kind: KINDS[it.data.kind] ? it.data.kind : 'termin' });
const noteEntry = it => ({ ...it.data.cal, id: 'n:' + it.id, note: it.id, title: displayTitle(it), kind: 'notiz' });
export const rawEvents = () => db.allRaw().filter(i => i.type === 'event' && !i.deleted && i.data?.date);
export const calNotes = () => db.active().filter(i => i.type === 'note' && i.data?.cal?.date);
export function entries() { return [...rawEvents().map(eventEntry), ...calNotes().map(noteEntry)]; }
export function getEntry(id) { const it = db.get(id); return it?.type === 'event' ? eventEntry(it) : null; }

export const isWhole = e => !e.from;
export const colorOf = e => 'g-' + (e.color || KINDS[e.kind].color);
// runs over several days, so it is drawn as a bar
export const isBar = e => isWhole(e) || spanOf(e) > 0;
export const timeText = e => {
  if (isWhole(e)) return 'Ganztägig';
  if (!e.to) return e.kind === 'abgabe' ? 'bis ' + e.from : e.from;
  return `${e.from}–${e.to}`;
};
export const whenText = e => {
  const o = { weekday: 'short', day: 'numeric', month: 'short' }, s = spanOf(e);
  return fmt(e.date, o) + (s ? ' – ' + fmt(e.end, { day: 'numeric', month: 'short' }) : isWhole(e) ? ', ganztägig' : ', ' + timeText(e));
};
const rank = e => (e.kind === 'feiertag' ? -3 : spanOf(e) ? -2 : isWhole(e) ? -1 : mins(e.from));

// every day of a range -> its entries, in the order they are shown.
// Each gets `day0`: the first day of this round (differs from date in a series).
export function agenda(from, n) {
  const to = addDays(from, n - 1), days = Array.from({ length: n }, () => []);
  for (const e of [...holidays(from, to), ...entries()]) {
    const s = spanOf(e);
    if (e.date > to || (!e.repeat && addDays(e.date, s) < from)) continue;
    if (!e.repeat) {
      if (!startsOn(e, e.date)) continue;
      for (let i = Math.max(0, diffDays(from, e.date)), z = Math.min(n - 1, diffDays(from, e.date) + s); i <= z; i++) days[i].push({ ...e, day0: e.date });
    } else for (let i = 0; i < n; i++) { const a = roundOn(e, addDays(from, i)); if (a) days[i].push({ ...e, day0: a }); }
  }
  days.forEach(d => d.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, 'de')));
  return days;
}

// ---------- writing ----------
const clean = w => Object.fromEntries(Object.entries(w).filter(([, v]) => v != null && v !== ''));
export function saveEvent(id, { title, ...data }) {
  const d = clean({ ...data, tz: myZone() });
  if (!id) return db.create('event', null, { title, data: d });
  // fields the form doesn't know (from an import) stay
  return db.update(id, it => { it.title = title; const keep = { uid: it.data.uid }; it.data = clean({ ...keep, ...d }); });
}
export function patchWhen(e, w) {
  const put = t => { Object.assign(t, w, { tz: myZone() }); for (const k of Object.keys(t)) if (t[k] == null) delete t[k]; };
  if (e.note) db.update(e.note, it => put(it.data.cal)); else db.update(e.id, it => put(it.data));
}
export function setNoteCal(id, w) { db.update(id, it => { if (w) it.data.cal = clean({ ...w, tz: myZone() }); else delete it.data.cal; }); }
export function skipDay(id, day) { db.update(id, it => { it.data.skip = [...new Set([...(it.data.skip || []), day])].sort(); }); }

// ---------- public holidays (all of Germany, plus the two eves) ----------
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 19 * l) / 433);
  const mo = Math.floor((h + l - 7 * m + 90) / 25), da = (h + l - 7 * m + 33 * mo + 19) % 32;
  return `${y}-${pad(mo)}-${pad(da)}`;
}
export const showHolidays = () => db.prefs().calHolidays !== false;
export function holidays(from, to) {
  if (!showHolidays()) return [];
  const out = [];
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
    const o = easter(y);
    for (const [date, title] of [[`${y}-01-01`, 'Neujahr'], [addDays(o, -2), 'Karfreitag'], [o, 'Ostersonntag'], [addDays(o, 1), 'Ostermontag'], [`${y}-05-01`, 'Tag der Arbeit'], [addDays(o, 39), 'Christi Himmelfahrt'], [addDays(o, 50), 'Pfingstmontag'],
      [`${y}-10-03`, 'Tag der Deutschen Einheit'], [`${y}-12-24`, 'Heiligabend'], [`${y}-12-25`, '1. Weihnachtstag'], [`${y}-12-26`, '2. Weihnachtstag'], [`${y}-12-31`, 'Silvester']])
      if (date >= from && date <= to) out.push({ id: 'h:' + date, date, end: date, title, kind: 'feiertag' });
  }
  return out;
}
