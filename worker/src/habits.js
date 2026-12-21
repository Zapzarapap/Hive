// Habit reminders: data.remind = { time: 'HH:MM', tz } on a habit item.
// The next time it should ring is worked out here, in the habit's time zone:
// on every write of the habit and again right after a reminder went out.
// It rings only on days where the habit is still open; for "3× per week" only
// while the week's goal isn't reached, never while paused or for "Vermeiden".
//
// Keep in step with wantsReminder()/nextReminder() in public/js/habits/logic.js.

const pad = n => String(n).padStart(2, '0');
const keyOf = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
const addDays = (k, n) => { const [y, m, d] = k.split('-').map(Number); return keyOf(y, m, d + n); };
const weekday = k => { const [y, m, d] = k.split('-').map(Number); return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; };

function zoneOk(tz) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } }
// local wall time in tz -> parts
function partsIn(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute };
}
// the moment a wall-clock time on a local day happens in tz
function atLocal(k, hh, mm, tz) {
  const [y, m, d] = k.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) {
    const p = partsIn(guess, tz);
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm);
    guess -= shown - Date.UTC(y, m - 1, d, hh, mm);
  }
  return guess;
}

const ticked = (h, k) => { const e = h.data.log?.[k]; return !!(e && e[0]); };
const paused = (h, k) => (h.data.pauses || []).some(p => p && k >= p.from && (!p.to || k <= p.to));
const weekDone = (h, k) => { const mon = addDays(k, -weekday(k)); let n = 0; for (let i = 0; i < 7; i++) if (ticked(h, addDays(mon, i))) n++; return n; };
function wants(h, k) {
  const d = h.data;
  if (d.neg || k < (d.created || '') || paused(h, k) || ticked(h, k)) return false;
  const target = Number(d.target) || 7;
  return target >= 7 || weekDone(h, k) < target;
}

export function nextHabitReminder(doc, now = Date.now()) {
  const r = doc?.data?.remind;
  if (!r || !/^\d{1,2}:\d{2}$/.test(r.time || '')) return null;
  const tz = zoneOk(r.tz) ? r.tz : 'Europe/Berlin';
  const [hh, mm] = r.time.split(':').map(Number);
  const p = partsIn(now, tz);
  const today = keyOf(p.y, p.m, p.d);
  for (let i = 0; i < 15; i++) {
    const k = addDays(today, i);
    const at = atLocal(k, hh, mm, tz);
    if (at <= now) continue;
    if (wants(doc, k)) return at;
  }
  return null;
}

export function habitBody(doc, at) {
  const target = Number(doc.data.target) || 7;
  if (target >= 7) return 'Heute noch offen';
  const tz = zoneOk(doc.data.remind?.tz) ? doc.data.remind.tz : 'Europe/Berlin';
  const p = partsIn(at, tz);
  const left = target - weekDone(doc, keyOf(p.y, p.m, p.d));
  return left === 1 ? 'Diese Woche noch einmal' : `Diese Woche noch ${left}×`;
}
