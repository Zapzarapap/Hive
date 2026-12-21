// Reminders live on the entries themselves (a quickie, a note, a
// point in a note or project) as `remind: { at }`. On every accepted write the
// worker copies them into the `reminders` table, so the cron trigger only has
// to look at that small table, never at the documents.
//
// Keep in step with collect() in public/js/reminders.js. Habits ring daily
// (see habits.js): after one went out, rescheduleHabits() sets the next time.

import { nextHabitReminder, habitBody } from './habits.js';

const firstLine = s => String(s || '').split('\n').map(l => l.trim()).find(Boolean) || '';
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const valid = r => r && Number.isFinite(r.at) && r.at > 0;

// -> [{ key, at, title, body, href }]
export function collect(doc) {
  if (!doc || doc.deleted || doc.archived || !doc.data) return [];
  if (doc.type === 'habit') {
    const at = nextHabitReminder(doc);
    return at ? [{ key: 'h', at, title: clip(firstLine(doc.title) || 'Habit', 120), body: habitBody(doc, at), href: '#/habit/' + doc.id }] : [];
  }
  if (doc.type === 'counter' || doc.type === 'challenge') return [];
  const out = [];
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

// After habit reminders went out: each gets its next time right away, read
// from the stored habit (the cron sends nothing twice: the old time is marked).
export async function rescheduleHabits(env, sent) {
  const rows = sent.filter(r => r.rkey === 'h');
  if (!rows.length) return;
  const { results } = await env.DB.prepare('SELECT id, doc FROM items WHERE id IN (SELECT value FROM json_each(?1))')
    .bind(JSON.stringify(rows.map(r => r.item_id))).all();
  const docs = new Map(results.map(x => [x.id, JSON.parse(x.doc)]));
  const stmts = [];
  for (const r of rows) {
    const doc = docs.get(r.item_id);
    const at = doc && !doc.deleted && !doc.archived ? nextHabitReminder(doc) : null;
    if (at) stmts.push(env.DB.prepare('UPDATE reminders SET at = ?1, body = ?2, sent = 0 WHERE item_id = ?3 AND rkey = ?4 AND at = ?5').bind(at, habitBody(doc, at), r.item_id, r.rkey, r.at));
  }
  if (stmts.length) await env.DB.batch(stmts);
}
