// Local-first store: everything lives in memory for instant reads and is
// persisted to IndexedDB in the background. Each item tracks `updated` so
// sync can resolve conflicts with last-writer-wins.

const DB_NAME = 'hive';
const DB_VERSION = 1;

let idb;
const items = new Map();
const meta = new Map();
const dirty = new Set();
const listeners = new Set();
let writeQueue = new Map();
let flushScheduled = false;

export const PREFS_ID = '__prefs';

export function uid() {
  const t = Date.now().toString(36);
  const r = crypto.getRandomValues(new Uint32Array(2));
  return t + r[0].toString(36) + r[1].toString(36).slice(0, 4);
}

function reqP(r) {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

export async function open() {
  idb = await new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('items')) d.createObjectStore('items', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const tx = idb.transaction(['items', 'meta'], 'readonly');
  const [all, keys, vals] = await Promise.all([
    reqP(tx.objectStore('items').getAll()),
    reqP(tx.objectStore('meta').getAllKeys()),
    reqP(tx.objectStore('meta').getAll()),
  ]);
  all.forEach(i => items.set(i.id, i));
  keys.forEach((k, i) => meta.set(k, vals[i]));
  (meta.get('dirty') || []).forEach(id => dirty.add(id));
  if (!items.has(PREFS_ID)) {
    items.set(PREFS_ID, { id: PREFS_ID, type: 'prefs', parent: null, title: '', updated: 0, created: 0, deleted: false, data: { learned: {}, freq: {} } });
  }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
}

function scheduleFlush() {
  if (flushScheduled) return;
  flushScheduled = true;
  setTimeout(flush, 120);
}

async function flush() {
  flushScheduled = false;
  if (!writeQueue.size) return;
  const batch = writeQueue;
  writeQueue = new Map();
  const tx = idb.transaction(['items', 'meta'], 'readwrite');
  const st = tx.objectStore('items');
  batch.forEach(v => st.put(v));
  tx.objectStore('meta').put([...dirty], 'dirty');
  await new Promise(res => { tx.oncomplete = res; tx.onerror = res; });
}
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

function emit(source, ids) { listeners.forEach(fn => fn({ source, ids })); }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function getMeta(k, d) { return meta.has(k) ? meta.get(k) : d; }
export function setMeta(k, v) {
  meta.set(k, v);
  const tx = idb.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(v, k);
}

export function get(id) { const i = items.get(id); return i && !i.deleted ? i : null; }
export function getRaw(id) { return items.get(id) || null; }
// habits, counters and challenges have their own tab (js/habits/), calendar entries too (js/calendar/)
const HIDDEN = new Set(['prefs', 'template', 'photo', 'habit', 'counter', 'challenge', 'event']);
export function all() { return [...items.values()].filter(i => !i.deleted && !HIDDEN.has(i.type)); }
export function photos(parent) { return [...items.values()].filter(i => i.type === 'photo' && !i.deleted && i.parent === parent).sort((a, b) => a.created - b.created); }
export function allRaw() { return [...items.values()]; }

export function children(parent, { archived = false } = {}) {
  return all().filter(i => (i.parent || null) === (parent || null) && (archived || !i.archived)).sort(sortItems);
}
// Archived items keep their place in the tree but drop out of every overview.
// `archived` is set only on the item that was archived; its contents follow it.
export function isArchived(id) {
  const seen = new Set();
  for (let cur = get(id); cur && !seen.has(cur.id); cur = cur.parent ? get(cur.parent) : null) {
    if (cur.archived) return true;
    seen.add(cur.id);
  }
  return false;
}
export function active() {
  const memo = new Map();
  const arch = it => {
    if (!it) return false;
    if (memo.has(it.id)) return memo.get(it.id);
    memo.set(it.id, false);
    const v = !!it.archived || (it.parent ? arch(get(it.parent)) : false);
    memo.set(it.id, v);
    return v;
  };
  return all().filter(i => !arch(i));
}
export function archived() { return all().filter(i => i.archived && !(i.parent && isArchived(i.parent))).sort((a, b) => b.archived - a.archived); }
export function archive(id, on = true) { return update(id, it => { it.archived = on ? Date.now() : null; }); }
export function sortItems(a, b) {
  if (!!b.pinned - !!a.pinned) return !!b.pinned - !!a.pinned;
  if (a.type === 'group' && b.type === 'group') {
    const pa = a.data?.prio || 9, pb = b.data?.prio || 9;
    return pa - pb || (a.order ?? 0) - (b.order ?? 0) || a.created - b.created;
  }
  return b.updated - a.updated;
}

export function path(id) {
  const out = [];
  let cur = get(id);
  const seen = new Set();
  while (cur && cur.parent && !seen.has(cur.parent)) {
    seen.add(cur.parent);
    cur = get(cur.parent);
    if (cur) out.unshift(cur);
  }
  return out;
}

function save(item, ids = [item.id]) {
  items.set(item.id, item);
  writeQueue.set(item.id, item);
  dirty.add(item.id);
  scheduleFlush();
  emit('local', ids);
}

export function create(type, parent = null, props = {}) {
  const now = Date.now();
  const base = { note: { body: '', points: [] }, list: { items: [] }, board: { cards: [], view: 'grid' }, group: {} };
  const item = {
    id: uid(), type, parent, title: '', pinned: false, color: null, icon: null,
    order: now, created: now, updated: now, deleted: false,
    data: structuredClone(base[type] || {}), ...props,
  };
  save(item);
  return item;
}

export function update(id, fn) {
  const cur = items.get(id);
  if (!cur) return null;
  const next = structuredClone(cur);
  if (typeof fn === 'function') fn(next); else Object.assign(next, fn);
  next.updated = Math.max(Date.now(), cur.updated + 1);
  save(next);
  return next;
}

function descendants(id) {
  const out = [];
  const live = [...items.values()].filter(i => !i.deleted && i.type !== 'prefs');
  const walk = pid => live.filter(i => i.parent === pid).forEach(c => { out.push(c.id); walk(c.id); });
  walk(id);
  return out;
}

export function remove(id) {
  const ids = [id, ...descendants(id)];
  ids.forEach(i => update(i, { deleted: true }));
  return ids;
}
export function restore(ids) { ids.forEach(i => update(i, { deleted: false })); }

export function move(id, parent) {
  if (id === parent || descendants(id).includes(parent)) return;
  update(id, { parent: parent || null });
}

// --- prefs (synced like an item) ---
export function prefs() { return items.get(PREFS_ID).data; }
export function updatePrefs(fn) { update(PREFS_ID, it => fn(it.data)); }

// --- sync hooks ---
export function dirtyItems() { return [...dirty].map(id => items.get(id)).filter(Boolean); }
// joining another sync space: everything local has to go up once
export function markAllDirty() {
  items.forEach((it, id) => dirty.add(id));
  idb.transaction('meta', 'readwrite').objectStore('meta').put([...dirty], 'dirty');
}
export function markClean(sent) {
  sent.forEach(s => { const cur = items.get(s.id); if (cur && cur.updated === s.updated) dirty.delete(s.id); });
  scheduleFlush();
  writeQueue.size || flush();
}
export function applyRemote(list) {
  const changed = [];
  for (const r of list) {
    if (!r || !r.id || !r.type) continue;
    r.data ||= {};
    const cur = items.get(r.id);
    if (cur && LOGGED.has(r.type) && cur.type === r.type) {
      const m = mergeLogged(cur, r);
      if (m === cur) continue;
      items.set(r.id, m); writeQueue.set(r.id, m); changed.push(r.id);
      if (m === r) dirty.delete(r.id); else dirty.add(r.id);
      continue;
    }
    if (cur && cur.updated >= r.updated) continue;
    items.set(r.id, r);
    writeQueue.set(r.id, r);
    dirty.delete(r.id);
    changed.push(r.id);
  }
  if (changed.length) { scheduleFlush(); emit('remote', changed); }
  return changed.length;
}

// Habits, counters and challenges keep their days in data.log as
// { key: [value, changedAt] }. Two devices may tick different days of the same
// habit offline, so the log merges key by key (newest change wins); everything
// else comes from the newer version. Returns cur or r when one of them already
// is the result, otherwise a new version that still has to go up.
const LOGGED = new Set(['habit', 'counter', 'challenge']);
function mergeLogged(cur, r) {
  const a = cur.data?.log || {}, b = r.data?.log || {};
  const log = { ...a };
  let fromB = false, fromA = false;
  for (const [k, e] of Object.entries(b)) {
    const x = log[k];
    if (!x || (e[1] || 0) > (x[1] || 0)) { log[k] = e; fromB = true; }
  }
  for (const k of Object.keys(a)) if (!b[k] || (a[k][1] || 0) > (b[k][1] || 0)) { fromA = true; break; }
  const newer = r.updated > cur.updated ? r : cur;
  if (newer === cur && !fromB) return cur;
  if (newer === r && !fromA) return r;
  return { ...newer, data: { ...newer.data, log }, updated: Math.max(Date.now(), cur.updated + 1, r.updated + 1) };
}

export function exportAll() { return [...items.values()]; }
export function importAll(list) {
  let n = 0;
  for (const r of list) {
    if (!r || !r.id || !r.type) continue;
    const cur = items.get(r.id);
    if (cur && cur.updated >= r.updated) continue;
    const it = { ...r, updated: Date.now() };
    items.set(it.id, it); writeQueue.set(it.id, it); dirty.add(it.id); n++;
  }
  scheduleFlush(); emit('remote', []);
  return n;
}
