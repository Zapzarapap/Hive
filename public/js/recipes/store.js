// Recipes: their own collection, apart from the rest of Hive. They are kept on
// this device (IndexedDB meta, never in Hive's own sync) and shared through the
// Rezepte app's worker with their own code, so the same code works in both apps
// and a shared collection never exposes notes or projects.
import * as db from '../db.js';
import './data.js';
import { cleanCode, newCode, showCode } from '../synccode.js';

export const RB = globalThis.RB;
export { showCode };
const SYNC_URL = 'https://rezepte-sync.justmyshittyaccoounts.workers.dev';

let recipes = [], meta = {};
const listeners = new Set();
export const status = { state: 'off', last: null, error: '' };
const statusListeners = new Set();

export function load() {
  const saved = db.getMeta('recipes', null);
  if (saved) {
    recipes = (saved.recipes || []).map(RB.normalize);
    meta = saved.meta || {};
  } else adoptRezepteApp();
  const c = config();
  status.state = c.code ? 'idle' : 'off'; status.last = c.last || null;
}

// Same origin as the Rezepte app: in a browser that used it, take its recipes and code over once.
function adoptRezepteApp() {
  try {
    const raw = JSON.parse(localStorage.getItem('rezeptbuch.v1') || 'null');
    const cfg = JSON.parse(localStorage.getItem('rezeptbuch.sync') || 'null');
    if (raw?.recipes?.length) { recipes = raw.recipes.map(RB.normalize); meta = { deleted: raw.meta?.deleted || {} }; persist(); }
    if (cfg?.code && !config().code) db.setMeta('recipes-sync', { code: cfg.code });
  } catch {}
}
export const rezepteAppCode = () => { try { return JSON.parse(localStorage.getItem('rezeptbuch.sync') || 'null')?.code || ''; } catch { return ''; } };

export const all = () => recipes;
export const get = id => recipes.find(r => r.id === id) || null;
export const getMetaInfo = () => meta;
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = source => listeners.forEach(fn => fn(source));

function persist() { db.setMeta('recipes', { recipes, meta }); }

let syncTimer = 0, applying = false;
// Replace the whole collection. Removed recipes are remembered so the deletion reaches other devices.
export function save(next, nextMeta = { ...meta, changed: Date.now() }) {
  const gone = recipes.filter(r => !next.some(x => x.id === r.id));
  if (gone.length) nextMeta = { ...nextMeta, deleted: { ...Object.fromEntries(gone.map(r => [r.id, Date.now()])), ...nextMeta.deleted } };
  recipes = next; meta = nextMeta;
  persist();
  emit(applying ? 'remote' : 'local');
  if (!applying && config().code) { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 1500); }
}
export function put(r) { save(recipes.filter(x => x.id !== r.id).concat(r)); }
export function remove(id) { save(recipes.filter(x => x.id !== id)); }
export function markBackup() { save(recipes, { ...meta, backup: Date.now() }); }

// ---------- sync (same protocol as the Rezepte app) ----------
export const config = () => db.getMeta('recipes-sync', {});
function setConfig(c) { db.setMeta('recipes-sync', c); }
export function onStatus(fn) { statusListeners.add(fn); fn(status); return () => statusListeners.delete(fn); }
function setStatus(state, error = '') { status.state = state; status.error = error; statusListeners.forEach(fn => fn(status)); }

async function api(code, method, body) {
  let res;
  try {
    res = await fetch(SYNC_URL, {
      method,
      headers: { 'X-Sync-Code': code, 'X-App': 'rezepte', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error('Keine Verbindung'); }
  if (res.status === 409) return { conflict: true };
  if (!res.ok) throw new Error('Server antwortet mit ' + res.status);
  return res.json();
}

let running = false, again = false;
export async function syncNow({ join = false } = {}) {
  const c = config();
  if (!c.code) { setStatus('off'); return { ok: false }; }
  if (!navigator.onLine) { setStatus('offline'); return { ok: false }; }
  if (running) { again = true; return { ok: true }; }
  running = true; setStatus('syncing');
  let empty = false;
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const remote = await api(c.code, 'GET');
      if (join && attempt === 0 && !remote.data) empty = true;
      const merged = RB.mergeData({ recipes: [...recipes], deleted: meta.deleted || {} }, remote.data || {});
      const byId = (x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
      const same = JSON.stringify(merged.recipes) === JSON.stringify([...recipes].sort(byId));
      if (!same || JSON.stringify(merged.deleted) !== JSON.stringify(meta.deleted || {})) {
        applying = true;
        try { save(merged.recipes, { ...meta, changed: same ? meta.changed : Date.now(), deleted: merged.deleted }); } finally { applying = false; }
      }
      if (remote.data && JSON.stringify(merged) === JSON.stringify(remote.data)) break;
      const put = await api(c.code, 'PUT', { data: merged, base: remote.updated_at });
      if (!put.conflict) break;
      if (attempt === 3) throw new Error('Gleichzeitige Änderungen, bitte nochmal versuchen');
    }
    status.last = Date.now();
    setConfig({ ...config(), last: status.last });
    setStatus('ok');
    return { ok: true, empty };
  } catch (e) {
    setStatus(navigator.onLine ? 'error' : 'offline', e.message);
    return { ok: false, error: e.message };
  } finally {
    running = false;
    if (again) { again = false; setTimeout(syncNow, 300); }
  }
}

export async function connect(input) {
  const code = cleanCode(input);
  if (code.length < 32) throw new Error('Der Code ist zu kurz. Bitte komplett eingeben.');
  setConfig({ code });
  const r = await syncNow({ join: true });
  if (!r.ok) throw new Error(r.error || 'Verbinden fehlgeschlagen');
  return r;
}
export async function createCode() {
  setConfig({ code: newCode() });
  await syncNow();
  return config().code;
}
export function disconnect() { setConfig({}); setStatus('off'); }

export function init() {
  load();
  addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  syncNow();
}
