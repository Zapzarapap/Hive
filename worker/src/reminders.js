// Reminders live on the entries themselves (a quickie, a note, a
// point in a note or project) as `remind: { at }`. On every accepted write the
// worker copies them into the `reminders` table, so the cron trigger only has
// to look at that small table, never at the documents.
//
// Keep in step with collect() in public/js/reminders.js. Habits (habits.js) and
// repeating calendar entries (calendar.js) ring again and again: after one went
// out, reschedule() sets the next time.

import { nextHabitReminder, habitBody } from './habits.js';
import { nextReminder, spanOf } from './calendar.js';

const firstLine = s => String(s || '').split('\n').map(l => l.trim()).find(Boolean) || '';
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const valid = r => r && Number.isFinite(r.at) && r.at > 0;

// A calendar entry (type 'event') or a note shown in the calendar (data.cal).
// Looking back two minutes keeps a reminder that is due but not sent yet.
const JUST = 120000;
function calRow(doc, now = Date.now() - JUST) {
  const w = doc.type === 'event' ? doc.data : doc.data.cal, n = nextReminder(w, now);
  if (!n) return null;
  const [y, m, d] = n.day.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const time = !w.from ? (spanOf(w) ? '' : ', ganztägig') : w.to ? `, ${w.from}–${w.to}` : w.kind === 'abgabe' ? `, bis ${w.from}` : `, ${w.from}`;
  const kind = doc.type === 'event' ? { abgabe: 'Abgabe: ', geburtstag: 'Geburtstag: ' }[w.kind] || '' : '';
  return { key: doc.type === 'event' ? 'e' : 'k', at: n.at, title: clip(kind + (firstLine(doc.title) || (doc.type === 'event' ? 'Termin' : 'Notiz')), 120), body: clip(day + time + (w.loc ? ' · ' + firstLine(w.loc) : ''), 160), href: doc.type === 'event' ? '#/kalender/' + n.day : '#/i/' + doc.id };
}

// -> [{ key, at, title, body, href }]
export function collect(doc) {
  if (!doc || doc.deleted || doc.archived || !doc.data) return [];
  if (doc.type === 'habit') {
    const at = nextHabitReminder(doc);
    return at ? [{ key: 'h', at, title: clip(firstLine(doc.title) || 'Habit', 120), body: habitBody(doc, at), href: '#/habit/' + doc.id }] : [];
  }
  if (doc.type === 'counter' || doc.type === 'challenge') return [];
  if (doc.type === 'event') { const r = calRow(doc); return r ? [r] : []; }
  const out = [];
  if (doc.type === 'note' && doc.data.cal) { const r = calRow(doc); if (r) out.push(r); }
  const href = doc.type === 'board' && doc.data.main ? '#/a/notes' : '#/i/' + doc.id;
  const docTitle = clip(firstLine(doc.title), 80);
  if (doc.type === 'board') {
    for (const c of doc.data.cards || []) {
      if (!valid(c?.remind)) continue;
      out.push({ key: 'c:' + c.id, at: c.remind.at, title: clip(firstLine(c.text).replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, '$1').trim() || 'Quickie', 120), body: 'Quickie', href });
    }
  }
  if (valid(doc.data.remind)) {
    out.push({ key: 'i', at: doc.data.remind.at, title: docTitle || 'Notiz', body: clip(firstLine(doc.data.body), 120), href });
  }
  for (const p of doc.data.points || []) {
    if (!valid(p?.remind) || p.done) continue;
    out.push({ key: 'p:' + p.id, at: p.remind.at, title: clip(firstLine(p.text) || 'Punkt', 120), body: docTitle, href });
  }
  return out.slice(0, 200);
}

// Statements that bring the reminders table in line with one written item.
// They only act if the item row now holds exactly this version, so a write
// that lost against a newer one changes nothing. A reminder keeps its "sent"
// mark as long as its time stays the same.
export function reminderStmts(env, space, rowId, doc) {
  const list = collect(doc);
  const guard = 'EXISTS (SELECT 1 FROM items WHERE id = ?1 AND updated = ?2)';
  const stmts = [
    env.DB.prepare(`DELETE FROM reminders WHERE item_id = ?1 AND ${guard} AND rkey NOT IN (SELECT value FROM json_each(?3))`)
      .bind(rowId, doc.updated, JSON.stringify(list.map(r => r.key))),
  ];
  for (const r of list) {
    stmts.push(env.DB.prepare(
      `INSERT INTO reminders (item_id, rkey, space, at, title, body, href, sent)
       SELECT ?1, ?3, ?4, ?5, ?6, ?7, ?8, 0 WHERE ${guard}
       ON CONFLICT(item_id, rkey) DO UPDATE SET at = excluded.at, title = excluded.title, body = excluded.body, href = excluded.href,
         sent = CASE WHEN reminders.at = excluded.at THEN reminders.sent ELSE 0 END`
    ).bind(rowId, doc.updated, r.key, space, r.at, r.title, r.body, r.href));
  }
  return stmts;
}

// After a habit or calendar reminder went out: it gets its next time right away,
// read from the stored item (nothing goes out twice: the old time is marked).
export async function reschedule(env, sent) {
  const rows = sent.filter(r => ['h', 'e', 'k'].includes(r.rkey));
  if (!rows.length) return;
  const { results } = await env.DB.prepare('SELECT id, doc FROM items WHERE id IN (SELECT value FROM json_each(?1))')
    .bind(JSON.stringify(rows.map(r => r.item_id))).all();
  const docs = new Map(results.map(x => [x.id, JSON.parse(x.doc)]));
  const stmts = [];
  for (const r of rows) {
    const doc = docs.get(r.item_id);
    if (!doc || doc.deleted || doc.archived) continue;
    if (r.rkey !== 'h') {
      const n = calRow(doc, Math.max(Date.now(), r.at));
      if (n) stmts.push(env.DB.prepare('UPDATE reminders SET at = ?1, body = ?2, href = ?3, sent = 0 WHERE item_id = ?4 AND rkey = ?5 AND at = ?6').bind(n.at, n.body, n.href, r.item_id, r.rkey, r.at));
      continue;
    }
    const at = nextHabitReminder(doc);
    if (at) stmts.push(env.DB.prepare('UPDATE reminders SET at = ?1, body = ?2, sent = 0 WHERE item_id = ?3 AND rkey = ?4 AND at = ?5').bind(at, habitBody(doc, at), r.item_id, r.rkey, r.at));
  }
  if (stmts.length) await env.DB.batch(stmts);
}
