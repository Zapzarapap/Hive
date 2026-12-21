// One-time move from Pixelhabits: its JSON backup (or, in the same browser,
// its stored data) becomes Hive habits, counters and challenges with their
// whole history. Ids stay the same (prefixed), so importing twice updates
// instead of doubling; days merge like any synced change.
import * as db from '../db.js';
import { h, icon, sheet, toast, confirmSheet } from '../ui.js';
import { okKey, todayKey } from './logic.js';

const LS_KEY = 'pixelhabits.v1';
// Pixelhabits' colours -> the nearest of Hive's
const COLOR_MAP = { '#4caf6d': 'sage', '#3f8fd8': 'sky', '#e8913a': 'clay', '#d75f93': 'rose', '#8a6bd8': 'iris', '#2fa79c': 'teal', '#d6ad2b': 'amber', '#7c8798': 'stone' };
const colorOf = (c, d) => COLOR_MAP[String(c || '').toLowerCase()] || d;

export function hasLocalPixelhabits() {
  try { const d = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); return !!(d && (d.habits?.length || d.counters?.length)); } catch { return false; }
}

// Pixelhabits data -> Hive items
export function convert(src) {
  if (!src || !Array.isArray(src.habits)) throw new Error('Keine Pixelhabits-Daten');
  const now = Date.now(), t = now;
  const days = m => Object.fromEntries(Object.entries(m && typeof m === 'object' ? m : {}).filter(([k, v]) => okKey(k) && Number(v) > 0).map(([k, v]) => [k, [Number(v), t]]));
  const base = (id, type, title, i, data) => ({ id: 'ph' + id, type, parent: null, title: String(title || '').slice(0, 80), pinned: false, color: null, icon: null, order: i, created: now, updated: now, deleted: false, data });
  const out = [];
  src.habits.filter(x => x && x.id).forEach((x, i) => out.push(base(x.id, 'habit', x.name || 'Habit', i, {
    target: x.neg ? 7 : Math.min(7, Math.max(1, parseInt(x.target, 10) || 7)),
    neg: !!x.neg, limit: x.neg ? Math.min(3, Math.max(0, parseInt(x.limit, 10) || 0)) : 0,
    color: colorOf(x.color, 'sage'), created: okKey(x.created) ? x.created : todayKey(),
    pauses: (Array.isArray(x.pauses) ? x.pauses : []).filter(p => p && okKey(p.from)).map(p => ({ from: p.from, to: okKey(p.to) ? p.to : null })),
    log: days(src.done?.[x.id]), remind: null,
  })));
  (src.counters || []).filter(x => x && x.id).forEach((x, i) => out.push(base(x.id, 'counter', x.name || 'Zähler', i, {
    reset: ['never', 'day', 'week', 'month', 'year'].includes(x.reset) ? x.reset : x.view === 'total' ? 'never' : x.view === 'week' ? 'week' : 'day',
    step: Number(x.step) > 0 ? Number(x.step) : 1, goal: Number(x.goal) > 0 ? Number(x.goal) : 0,
    color: colorOf(x.color, 'sky'), created: okKey(x.created) ? x.created : todayKey(), log: days(src.counts?.[x.id]),
  })));
  (src.challenges || []).filter(x => x && x.id && okKey(x.start)).forEach((x, i) => {
    const n = Math.min(365, Math.max(1, parseInt(x.days, 10) || 7));
    const goals = (Array.isArray(x.goals) ? x.goals : []).filter(g => g && g.id).map(g => ({
      id: String(g.id), name: String(g.name || 'Ziel'), habit: g.habit ? 'ph' + g.habit : null,
      unit: g.habit ? 'Tage' : String(g.unit || ''), target: Number(g.target) > 0 ? Number(g.target) : g.habit ? n : 1,
    }));
    const log = {};
    goals.forEach(g => { for (const [k, v] of Object.entries(src.cvals?.[g.id] || {})) if (okKey(k) && Number(v) > 0) log[g.id + '|' + k] = [Number(v), t]; });
    out.push(base(x.id, 'challenge', x.name || 'Challenge', i, { start: x.start, days: n, goals, log }));
  });
  return out;
}

function run(src) {
  let items;
  try { items = convert(src); } catch (e) { toast(e.message); return; }
  const n = { habit: 0, counter: 0, challenge: 0 };
  items.forEach(i => n[i.type]++);
  const parts = [n.habit && `${n.habit} Habits`, n.counter && `${n.counter} Zähler`, n.challenge && `${n.challenge} Challenges`].filter(Boolean);
  if (!parts.length) { toast('In der Datei sind keine Habits'); return; }
  confirmSheet(`${parts.join(', ')} mit dem ganzen Verlauf übernehmen? Schon Übernommenes wird aktualisiert, nicht verdoppelt.`, 'Übernehmen').then(ok => {
    if (!ok) return;
    // existing copies: keep their days, add the imported ones
    const fresh = items.map(it => {
      const cur = db.getRaw(it.id);
      if (!cur || cur.deleted) return it;
      return { ...it, data: { ...it.data, remind: cur.data.remind ?? it.data.remind, color: cur.data.color || it.data.color, log: { ...it.data.log, ...cur.data.log } } };
    });
    db.importAll(fresh.map(it => ({ ...it, updated: Math.max(Date.now(), (db.getRaw(it.id)?.updated || 0) + 1) })));
    toast(`${parts.join(', ')} übernommen`);
  });
}

export function importSheet() {
  const local = hasLocalPixelhabits();
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    let data;
    try { data = JSON.parse(await f.text()); } catch { toast('Die Datei ist kein Pixelhabits-Backup'); return; }
    s.close(); run(data);
  } });
  const s = sheet(h('div', { class: 'hb-sheet' },
    h('ol', { class: 'steps-help' },
      h('li', {}, 'In Pixelhabits oben rechts auf „Einstellungen“ tippen und „Backup exportieren“ wählen.'),
      h('li', {}, 'Die Datei sichern, auf dem iPhone zum Beispiel in „Dateien“.'),
      h('li', {}, 'Hier die Datei auswählen. Alle Habits, Zähler und Challenges kommen mit dem ganzen Verlauf herüber.')),
    h('div', { class: 'row-actions wrap' },
      h('button', { class: 'btn primary', onclick: () => file.click() }, icon('upload', 18), 'Backup auswählen'),
      local ? h('button', { class: 'btn', onclick: () => { s.close(); try { run(JSON.parse(localStorage.getItem(LS_KEY))); } catch { toast('Daten nicht lesbar'); } } }, 'Aus diesem Browser') : null),
    file,
    h('p', { class: 'muted' }, 'Danach synchronisieren sich die Habits über deinen Hive-Code auf alle Geräte. Pixelhabits selbst bleibt unverändert.')),
  { title: 'Aus Pixelhabits übernehmen' });
}
