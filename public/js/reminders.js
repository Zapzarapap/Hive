// Reminders: any thought, note or point can carry `remind: { at }`. The sync
// worker copies them into its own table and a cron trigger sends each one as
// a push message at its time, so they arrive while Hive is closed.
//
// collect() must stay in step with worker/src/reminders.js.
import * as db from './db.js';
import * as sync from './sync.js';
import { h, icon, sheet, toast, haptic } from './ui.js';
import { nextReminder } from './habits/logic.js';
import { nextReminder as nextCalReminder } from './calendar/rules.js';

export const remindOf = x => (x?.remind && Number.isFinite(x.remind.at) ? x.remind : null);

// ---------- text ----------
const time = d => d.toLocaleTimeString('de-DE', { hour: 'numeric', minute: '2-digit' });
const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function whenText(at) {
  const d = new Date(at), now = new Date();
  const days = Math.round((dayStart(d) - dayStart(now)) / 864e5);
  if (days === 0) return 'Heute, ' + time(d);
  if (days === 1) return 'Morgen, ' + time(d);
  if (days === -1) return 'Gestern, ' + time(d);
  if (days > 1 && days < 7) return d.toLocaleDateString('de-DE', { weekday: 'short' }).replace(/\.?$/, '.') + ', ' + time(d);
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) }) + ', ' + time(d);
}
export const isDue = r => !!r && r.at <= Date.now();

// the small chip on an entry; due ones take the accent
export function bellChip(r, onclick, cls = '') {
  const b = h('button', { class: 'remind-chip ' + cls, type: 'button', onpointerdown: e => e.preventDefault(), onclick: e => { e.stopPropagation(); onclick(e); } }, icon('bell', 13), h('span', {}));
  b.sync = rr => {
    b.hidden = !rr;
    if (!rr) return;
    b.classList.toggle('due', isDue(rr));
    b.lastChild.textContent = whenText(rr.at);
    b.setAttribute('aria-label', 'Erinnerung ' + whenText(rr.at));
  };
  b.sync(r);
  return b;
}

// ---------- picking a time ----------
const at = (d, hh, mm = 0) => { const x = new Date(d); x.setHours(hh, mm, 0, 0); return x.getTime(); };
const plusDays = (n, base = new Date()) => { const x = new Date(base); x.setDate(x.getDate() + n); return x; };
function presets() {
  const now = new Date(), out = [];
  const inHour = Math.ceil((Date.now() + 3600e3) / 300e3) * 300e3;
  out.push(['In einer Stunde', inHour]);
  // still up after midnight: "tomorrow morning" is the morning that comes next, today at nine
  const night = now.getHours() < 5;
  if (night) out.push(['Heute früh', at(now, 9)]);
  if (now.getHours() < 17) out.push(['Heute Abend', at(now, 18)]);
  if (!night) out.push(['Morgen früh', at(plusDays(1), 9)]);
  const wd = now.getDay();
  if (wd >= 1 && wd <= 4) out.push(['Am Wochenende', at(plusDays(6 - wd), 9)]);
  out.push(['Nächste Woche', at(plusDays(((8 - wd) % 7) || 7), 9)]);
  return out;
}
const localInput = ms => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 6e4); return d.toISOString().slice(0, 16); };

// onSet(ms) sets or moves it, onSet(null) removes it
export function reminderSheet({ subject, current, onSet }) {
  const cur = remindOf({ remind: current });
  const pick = ms => { s.close(); haptic(8); onSet(ms); toast('Erinnerung ' + whenText(ms)); warnIfPushOff(); };
  const rows = presets().map(([label, ms]) => h('button', { class: 'rm-opt', onclick: () => pick(ms) }, h('span', {}, label), h('span', { class: 'rm-when' }, whenText(ms))));
  const input = h('input', { class: 'field rm-input', type: 'datetime-local', value: localInput(cur && !isDue(cur) ? cur.at : Math.ceil((Date.now() + 3600e3) / 300e3) * 300e3), 'aria-label': 'Datum und Uhrzeit' });
  const setOwn = () => {
    const ms = new Date(input.value).getTime();
    if (!Number.isFinite(ms)) { input.focus(); return; }
    if (ms <= Date.now()) { toast('Die Zeit liegt schon in der Vergangenheit'); return; }
    pick(ms);
  };
  const hint = h('div', { class: 'rm-hint', hidden: true });
  const s = sheet(h('div', { class: 'rm-sheet' },
    subject ? h('p', { class: 'rm-subject' }, subject) : null,
    cur ? h('div', { class: 'rm-current' + (isDue(cur) ? ' due' : '') }, icon('bell', 16), h('span', {}, (isDue(cur) ? 'War fällig ' : 'Erinnert ') + whenText(cur.at))) : null,
    h('div', { class: 'rm-opts' }, rows),
    h('div', { class: 'rm-own' }, input, h('button', { class: 'btn', onclick: setOwn }, 'Setzen')),
    hint,
    cur ? h('div', { class: 'row-actions' },
      h('button', { class: 'btn ghost', onclick: () => { s.close(); onSet(null); toast(isDue(cur) ? 'Erledigt' : 'Erinnerung entfernt'); } }, icon(isDue(cur) ? 'check' : 'x', 18), isDue(cur) ? 'Erledigt' : 'Erinnerung entfernen')) : null),
  { title: cur ? 'Erinnerung' : 'Erinnern', cls: 'rm-sheet-wrap' });
  pushHint(hint, s);
}

// Without push on this device a reminder would arrive nowhere: say so right
// where it is set. `s` is the open sheet, `hint` a hidden .rm-hint in it.
export function pushHint(hint, s) {
  pushStatus().then(st => {
    if (st === 'on' || s.closed) return;
    const go = () => { s.close(); location.hash = '#/settings/' + (sync.config().token ? 'remind' : 'sync'); };
    const msg = {
      'no-sync': ['Erinnerungen kommen über die Synchronisierung. Die ist noch aus.', 'Einrichten', go],
      'needs-install': ['Mitteilungen gibt es, wenn Hive auf dem Home-Bildschirm liegt.', null],
      denied: ['Mitteilungen sind für Hive in den iOS-Einstellungen aus.', null],
      off: ['Mitteilungen sind auf diesem Gerät noch aus.', 'Einschalten', async () => { try { await enablePush(); hint.hidden = true; toast('Mitteilungen sind an'); } catch (e) { toast(e.message); } }],
      unsupported: ['Dieser Browser kann keine Mitteilungen empfangen.', null],
    }[st];
    if (!msg) return;
    hint.replaceChildren(icon('bell', 16), h('span', {}, msg[0]), msg[1] ? h('button', { class: 'link-btn', onclick: msg[2] }, msg[1]) : '');
    hint.hidden = false;
  });
}

// Right after a reminder is set: if it can't arrive on this device, say so
// plainly in a sheet of its own (a line inside the form is easy to miss),
// with the way to turn notifications on right there.
let lastWarn = 0;
export async function warnIfPushOff() {
  const st = await pushStatus().catch(() => 'on');
  if (st === 'on' || Date.now() - lastWarn < 5 * 60e3) return;
  lastWarn = Date.now();
  const toSettings = part => { w.close(); location.hash = '#/settings/' + part; };
  const text = {
    off: 'Diese Erinnerung kommt auf diesem Gerät nicht an, solange Mitteilungen aus sind. Einmal einschalten reicht.',
    'no-sync': 'Erinnerungen verschickt der Sync-Server. Solange die Synchronisierung aus ist, kommt keine Mitteilung.',
    'needs-install': 'Auf dem iPhone kommen Mitteilungen nur, wenn Hive auf dem Home-Bildschirm liegt: in Safari auf Teilen, dann „Zum Home-Bildschirm“. Danach Hive von dort öffnen und Mitteilungen erlauben.',
    denied: 'Mitteilungen für Hive sind in den iOS-Einstellungen ausgeschaltet. Unter Einstellungen > Mitteilungen > Hive lassen sie sich wieder erlauben.',
    unsupported: 'Dieser Browser kann keine Mitteilungen empfangen. Die Erinnerung kommt nur auf deinen anderen Geräten an.',
  }[st];
  if (!text) return;
  const enable = h('button', { class: 'btn primary', onclick: async () => {
    enable.disabled = true;
    try { await enablePush(); w.close(); toast('Mitteilungen sind an'); } catch (e) { toast(e.message); enable.disabled = false; }
  } }, icon('bell', 18), 'Jetzt einschalten');
  const main = st === 'off' ? enable
    : st === 'no-sync' ? h('button', { class: 'btn primary', onclick: () => toSettings('sync') }, 'Synchronisierung einrichten')
    : null;
  const w = sheet(h('div', { class: 'rm-warn' },
    h('div', { class: 'rm-warn-icon' }, icon('bell', 26)),
    h('p', {}, text),
    h('div', { class: 'row-actions wrap' }, main, h('button', { class: 'btn' + (main ? ' ghost' : ' primary'), onclick: () => w.close() }, main ? 'Später' : 'Verstanden'))),
  { title: 'Mitteilungen sind aus', cls: 'rm-warn-wrap' });
}

// ---------- every reminder in the data (for the list in settings) ----------
const firstLine = s => String(s || '').split('\n').map(l => l.trim()).find(Boolean) || '';
export function collect(doc) {
  if (!doc || doc.deleted || doc.archived || !doc.data) return [];
  if (doc.type === 'habit') { const at = nextReminder(doc); return at ? [{ key: 'h', at, title: firstLine(doc.title) || 'Habit', body: 'Habit', item: doc, href: '#/habit/' + doc.id }] : []; }
  if (doc.type === 'event') { const n = nextCalReminder(doc.data, Date.now()); return n ? [{ key: 'e', at: n.at, title: firstLine(doc.title) || 'Termin', body: 'Kalender', item: doc, href: '#/kalender/' + n.day }] : []; }
  const out = [];
  const inCal = doc.type === 'note' && nextCalReminder(doc.data.cal, Date.now());
  if (inCal) out.push({ key: 'k', at: inCal.at, title: firstLine(doc.title) || 'Notiz', body: 'Kalender', item: doc });
  const docTitle = firstLine(doc.title);
  if (doc.type === 'board') for (const c of doc.data.cards || []) if (remindOf(c)) out.push({ key: 'c:' + c.id, at: c.remind.at, title: firstLine(c.text).replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, '$1').trim() || 'Quickie', body: 'Quickie', item: doc });
  if (remindOf(doc.data)) out.push({ key: 'i', at: doc.data.remind.at, title: docTitle || 'Notiz', body: firstLine(doc.data.body), item: doc });
  for (const p of doc.data.points || []) if (remindOf(p) && !p.done) out.push({ key: 'p:' + p.id, at: p.remind.at, title: firstLine(p.text) || 'Punkt', body: docTitle, item: doc });
  return out;
}
export function upcoming() {
  return [...db.all().filter(i => !db.isArchived(i.id)), ...db.allRaw().filter(i => (i.type === 'habit' || i.type === 'event') && !i.deleted)].flatMap(collect).filter(r => r.at > Date.now() - 864e5).sort((a, b) => a.at - b.at);
}

// ---------- push on this device ----------
const API = p => sync.config().url.replace(/\/+$/, '') + p;
async function call(path, body) {
  const c = sync.config();
  const r = await fetch(API(path), { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + c.token }, body: body ? JSON.stringify(body) : undefined })
    .catch(() => { throw new Error('Server nicht erreichbar'); });
  if (!r.ok) throw new Error('Server antwortet mit ' + r.status);
  return r.json();
}
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const registration = () => navigator.serviceWorker?.getRegistration();

// 'on' | 'off' | 'denied' | 'no-sync' | 'needs-install' | 'unsupported'
export async function pushStatus() {
  const c = sync.config();
  if (!c.url || !c.token) return 'no-sync';
  if (!supported()) return ios && !standalone() ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await (await registration())?.pushManager.getSubscription().catch(() => null);
  return sub && Notification.permission === 'granted' && db.getMeta('push-on', false) ? 'on' : 'off';
}

// must run inside a tap: iOS only asks from a user gesture
export async function enablePush() {
  if (!sync.config().token) throw new Error('Erst die Synchronisierung einrichten');
  if (!supported()) throw new Error(ios && !standalone() ? 'Erst Hive zum Home-Bildschirm hinzufügen' : 'Dieser Browser kann keine Mitteilungen empfangen');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Mitteilungen wurden abgelehnt. In den iOS-Einstellungen unter Mitteilungen > Hive lassen sie sich wieder erlauben.' : 'Mitteilungen nicht erlaubt');
  const reg = await navigator.serviceWorker.ready;
  const { key } = await call('/api/push/key');
  if (!key) throw new Error('Der Server kann noch keine Mitteilungen senden');
  let sub = await reg.pushManager.getSubscription();
  // a key change on the server makes the old subscription useless
  if (sub && b64u(sub.options?.applicationServerKey) !== key) { await sub.unsubscribe().catch(() => {}); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
  await call('/api/push/subscribe', { subscription: sub.toJSON() });
  db.setMeta('push-on', true);
  db.setMeta('push-token', sync.config().token);
}
export async function disablePush() {
  const sub = await (await registration())?.pushManager.getSubscription();
  db.setMeta('push-on', false);
  if (!sub) return;
  await call('/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}
export const testPush = () => call('/api/push/test', {});

// after a new sync code this device has to be registered under the new one
export async function refresh() {
  if (!db.getMeta('push-on', false) || !sync.config().token) return;
  if (db.getMeta('push-token', '') === sync.config().token && db.getMeta('push-day', '') === new Date().toDateString()) return;
  const sub = await (await registration())?.pushManager.getSubscription().catch(() => null);
  if (!sub || Notification.permission !== 'granted') { db.setMeta('push-on', false); return; }
  try {
    await call('/api/push/subscribe', { subscription: sub.toJSON() });
    db.setMeta('push-token', sync.config().token);
    db.setMeta('push-day', new Date().toDateString());
  } catch {}
}

const b64u = buf => (buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

// ---------- iPhone widget (Scriptable) ----------
export async function widgetScript() {
  const code = await sync.myCode();
  const res = await fetch('scriptable/hive-widget.js').catch(() => null);
  if (!res?.ok) throw new Error('Skript nicht gefunden');
  const src = await res.text();
  return src.replace("const CODE = ''", `const CODE = '${code}'`).replace("const SERVER = ''", `const SERVER = '${sync.config().url.replace(/\/+$/, '')}'`);
}
