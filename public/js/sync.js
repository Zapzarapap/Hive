// Sync with the Cloudflare Worker. Push dirty items, pull everything newer
// than our cursor. Conflicts resolve per item by `updated` (last writer wins).
import * as db from './db.js';
import { syncCode, cleanCode, isCode, newCode } from './synccode.js';

let running = false, again = false, timer = null;
const listeners = new Set();
export const state = { status: 'off', last: null, error: null };

export function config() { return db.getMeta('sync', { url: '', token: '' }); }
export function setConfig(c) {
  const before = config().token;
  db.setMeta('sync', c); db.setMeta('cursor', 0);
  if (c.token && c.token !== before) db.markAllDirty();
  state.status = c.url && c.token ? 'idle' : 'off'; emit();
}
export function onStatus(fn) { listeners.add(fn); fn(state); return () => listeners.delete(fn); }
function emit() { listeners.forEach(fn => fn(state)); }
function set(status, error = null) { state.status = status; state.error = error; if (status === 'ok') state.last = Date.now(); emit(); }

// Niklas' own worker; a new device only needs the sync code
export const DEFAULT_URL = 'https://hive-sync.justmyshittyaccoounts.workers.dev';

// new device: the sync code (as on every connected device) or an old connect link
export async function connectWith(input, url = DEFAULT_URL) {
  const raw = (input || '').trim();
  const link = raw.match(/#\/connect\/([\w-]+)/)?.[1];
  let c;
  if (link) {
    try { c = JSON.parse(atob(link.replace(/-/g, '+').replace(/_/g, '/'))); } catch { throw new Error('Link ungültig'); }
  } else {
    const code = cleanCode(raw);
    if (!isCode(code)) throw new Error('Der Code hat 40 Zeichen');
    c = { url, token: code };
  }
  if (!c?.url || !c?.token) throw new Error('Unvollständig');
  let info;
  try { info = await test(c); } catch (e) { throw new Error(e.message === 'Schlüssel stimmt nicht' ? 'Code stimmt nicht' : e.message); }
  setConfig({ url: c.url, token: c.token });
  await syncNow();
  return { ...c, empty: !link && info?.items === 0 };
}

// first device: make a new code, like "Neuen Code erzeugen" in Rezepte
export async function createCode(url = DEFAULT_URL) {
  const c = { url, token: newCode() };
  await test(c);
  setConfig(c);
  await syncNow();
  return c;
}
export const myCode = () => syncCode(config().token || '');
export function connectLink() {
  const c = config();
  const b = btoa(JSON.stringify({ url: c.url, token: c.token })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.origin + location.pathname + '#/connect/' + b;
}

function endpoint(c, p) { return c.url.replace(/\/+$/, '') + p; }

// network failures surface in German, not as the browser's "Failed to fetch"
const net = (...a) => fetch(...a).catch(() => { throw new Error('Server nicht erreichbar'); });

export async function test(c) {
  const r = await net(endpoint(c, '/api/ping'), { headers: { authorization: 'Bearer ' + c.token } });
  if (r.status === 401) throw new Error('Schlüssel stimmt nicht');
  if (!r.ok) throw new Error('Server antwortet mit ' + r.status);
  return r.json();
}

export async function syncNow() {
  const c = config();
  if (!c.url || !c.token) { set('off'); return; }
  if (!navigator.onLine) { set('offline'); return; }
  if (running) { again = true; return; }
  running = true;
  set('syncing');
  try {
    let more = true, guard = 0;
    while (more && guard++ < 60) {
      // batch by count and size (photos are a few hundred KB each)
      const sent = [];
      let bytes = 0;
      for (const it of db.dirtyItems()) {
        const n = JSON.stringify(it).length;
        if (sent.length && (sent.length >= 400 || bytes + n > 3e6)) break;
        sent.push({ ...it }); bytes += n;
      }
      const r = await net(endpoint(c, '/api/sync'), {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + c.token },
        body: JSON.stringify({ since: db.getMeta('cursor', 0), changes: sent }),
      });
      if (r.status === 401) throw new Error('Schlüssel stimmt nicht');
      if (!r.ok) throw new Error('Server-Fehler ' + r.status);
      const res = await r.json();
      db.markClean(sent);
      db.applyRemote(res.changes || []);
      db.setMeta('cursor', res.cursor);
      more = res.more || db.dirtyItems().some(d => !sent.some(x => x.id === d.id && x.updated === d.updated));
    }
    set('ok');
  } catch (e) {
    set(navigator.onLine ? 'error' : 'offline', e.message);
  } finally {
    running = false;
    if (again) { again = false; setTimeout(syncNow, 300); }
  }
}

export function init() {
  const c = config();
  state.status = c.url && c.token ? 'idle' : 'off';
  const soon = () => { clearTimeout(timer); timer = setTimeout(syncNow, 1200); };
  db.subscribe(e => { if (e.source === 'local') soon(); });
  addEventListener('online', syncNow);
  addEventListener('offline', () => set('offline'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  setInterval(() => { if (!document.hidden) syncNow(); }, 30000);
  syncNow();
}
