// Hive sync worker: a tiny last-writer-wins document store on D1.
//
//   GET  /api/ping              -> { ok: true }
//   POST /api/sync { since, changes[] } -> { cursor, changes[], more }
//   POST /api/share { id }       -> { token }          (owner, creates a public link)
//   DELETE /api/share/:token                         (owner, revokes it)
//   GET  /api/meta?url=…         -> { title, site }  (owner, link preview)
//   GET  /api/push/key           -> { key }          (VAPID public key)
//   POST /api/push/subscribe { subscription }        (owner, this device gets reminders)
//   POST /api/push/unsubscribe { endpoint }
//   POST /api/push/test                              (owner, a test message to all devices)
//   GET  /api/reminders          -> { now, reminders[] } (owner, upcoming, for the widget)
//   GET  /api/s/:token           -> list document    (public, token is the key)
//   POST /api/s/:token { op }    -> list document    (public: toggle / add)
//
// Every sync code is its own space, like in the Rezepte app: a device makes a
// random 40-character code, and every device with that code shares the data.
// The original key (SYNC_TOKEN) and the code derived from it keep the old
// space (space = ''). Row ids are "<space>:<id>" so spaces never collide.
//
// Reminders: a cron trigger runs every minute, sends due reminders as Web
// Push to every device of that space and marks them sent (see reminders.js).
//
// Every accepted write gets a monotonically increasing `rev`. Clients pull
// everything with rev > their cursor. Conflicts resolve per item by `updated`.

import { reminderStmts, rescheduleHabits } from './reminders.js';
import { sendPush } from './webpush.js';

const MAX_PUSH = 500;
const PAGE = 1000;
const MAX_BYTES = 4e6;

export default {
  async fetch(req, env) {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    try {
      if (!url.pathname.startsWith('/api/')) return json({ name: 'hive-sync' }, 200, cors);
      const pub = url.pathname.match(/^\/api\/s\/([\w-]{16,64})$/);
      if (pub) return await shared(req, env, pub[1], cors);
      if (url.pathname === '/api/push/key') return json({ key: env.VAPID_PUBLIC || null }, 200, cors);
      const space = await spaceOf(req, env);
      if (space === null) return json({ error: 'unauthorized' }, 401, cors);
      if (url.pathname === '/api/share' && req.method === 'POST') return json(await createShare(await req.json(), env, space), 200, cors);
      const del = url.pathname.match(/^\/api\/share\/([\w-]+)$/);
      if (del && req.method === 'DELETE') { await env.DB.prepare('DELETE FROM shares WHERE token = ?1 AND item_id IN (SELECT id FROM items WHERE space = ?2)').bind(del[1], space).run(); return json({ ok: true }, 200, cors); }
      if (url.pathname === '/api/ping') {
        const n = await env.DB.prepare('SELECT count(*) AS n FROM items WHERE space = ?1').bind(space).first();
        return json({ ok: true, time: Date.now(), items: n?.n || 0 }, 200, cors);
      }
      if (url.pathname === '/api/meta' && req.method === 'GET') return json(await linkMeta(url.searchParams.get('url')), 200, cors);
      if (url.pathname === '/api/sync' && req.method === 'POST') return json(await sync(await req.json(), env, space), 200, cors);
      if (url.pathname.startsWith('/api/push/') && req.method === 'POST') return json(await push(url.pathname.slice(10), await req.json().catch(() => ({})), env, space), 200, cors);
      if (url.pathname === '/api/reminders' && req.method === 'GET') return json(await upcoming(env, space), 200, cors);
      return json({ error: 'not found' }, 404, cors);
    } catch (e) {
      return json({ error: String(e?.message || e) }, e.status || 500, cors);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendDue(env));
  },
};

const rowId = (space, id) => space ? space + ':' + id : id;

async function sync(body, env, space) {
  const since = Number(body?.since) || 0;
  const changes = Array.isArray(body?.changes) ? body.changes.slice(0, MAX_PUSH) : [];
  const valid = changes.filter(c => c && typeof c.id === 'string' && c.id.length < 100 && Number.isFinite(c.updated));

  if (valid.length) {
    const stmts = [];
    for (const c of valid) {
      stmts.push(env.DB.prepare(
        `INSERT INTO items (id, rev, updated, doc, space)
         VALUES (?1, (SELECT v + 1 FROM counter WHERE k = 'rev'), ?2, ?3, ?4)
         ON CONFLICT(id) DO UPDATE SET rev = excluded.rev, updated = excluded.updated, doc = excluded.doc
         WHERE excluded.updated > items.updated`
      ).bind(rowId(space, c.id), c.updated, JSON.stringify(c), space));
      stmts.push(env.DB.prepare(`UPDATE counter SET v = v + 1 WHERE k = 'rev'`));
      stmts.push(...reminderStmts(env, space, rowId(space, c.id), c));
    }
    await env.DB.batch(stmts);
  }

  // pick the page by size first (photos are large), then load only those docs
  const { results: sizes } = await env.DB.prepare(
    `SELECT rev, length(doc) AS n FROM items WHERE space = ?3 AND rev > ?1 ORDER BY rev LIMIT ?2`
  ).bind(since, PAGE + 1, space).all();
  let upto = since, bytes = 0, count = 0;
  for (const r of sizes.slice(0, PAGE)) {
    if (count && bytes + r.n > MAX_BYTES) break;
    upto = r.rev; bytes += r.n; count++;
  }
  const more = sizes.length > count;
  const { results: page } = count ? await env.DB.prepare(
    `SELECT rev, doc FROM items WHERE space = ?3 AND rev > ?1 AND rev <= ?2 ORDER BY rev`
  ).bind(since, upto, space).all() : { results: [] };
  const cursor = page.length ? page[page.length - 1].rev : since;
  return { cursor, more, changes: page.map(r => JSON.parse(r.doc)) };
}

// ---------- reminders and push ----------
const bad = msg => Object.assign(new Error(msg), { status: 400 });

async function push(op, body, env, space) {
  if (op === 'subscribe') {
    const s = body?.subscription;
    const endpoint = String(s?.endpoint || ''), p256dh = String(s?.keys?.p256dh || ''), auth = String(s?.keys?.auth || '');
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth) throw bad('bad subscription');
    await env.DB.prepare(
      `INSERT INTO push_subs (endpoint, space, p256dh, auth, created) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(endpoint) DO UPDATE SET space = excluded.space, p256dh = excluded.p256dh, auth = excluded.auth`
    ).bind(endpoint, space, p256dh, auth, Date.now()).run();
    return { ok: true };
  }
  if (op === 'unsubscribe') {
    await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?1 AND space = ?2').bind(String(body?.endpoint || ''), space).run();
    return { ok: true };
  }
  if (op === 'test') {
    const sent = await notify(env, space, { title: 'Hive', body: 'So sehen deine Erinnerungen aus.', href: '#/settings', tag: 'test' });
    return { ok: true, sent };
  }
  throw bad('unknown');
}

async function upcoming(env, space) {
  const now = Date.now();
  const { results } = await env.DB.prepare(
    `SELECT title, body, at, href FROM reminders WHERE space = ?1 AND at > ?2 ORDER BY at LIMIT 20`
  ).bind(space, now - 12 * 3600e3).all();
  return { now, reminders: results };
}

// send to every device of a space; forget devices the push service no longer knows
async function notify(env, space, msg) {
  const { results: subs } = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subs WHERE space = ?1').bind(space).all();
  let sent = 0;
  await Promise.all(subs.map(async sub => {
    try {
      const st = await sendPush(sub, msg, env);
      if (st === 404 || st === 410) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?1').bind(sub.endpoint).run();
      else if (st >= 200 && st < 300) sent++;
    } catch {}
  }));
  return sent;
}

async function sendDue(env) {
  if (!env.VAPID_PRIVATE) return;
  const now = Date.now();
  // missed by more than a day (worker was off): mark, don't send stale ones
  await env.DB.prepare('UPDATE reminders SET sent = 1 WHERE sent = 0 AND at < ?1').bind(now - 864e5).run();
  const { results } = await env.DB.prepare(
    'SELECT item_id, rkey, space, at, title, body, href FROM reminders WHERE sent = 0 AND at <= ?1 ORDER BY at LIMIT 200'
  ).bind(now).all();
  if (!results.length) return;
  // mark first: a slow push service must never lead to a second message
  await env.DB.batch(results.map(r => env.DB.prepare('UPDATE reminders SET sent = 1 WHERE item_id = ?1 AND rkey = ?2 AND at = ?3').bind(r.item_id, r.rkey, r.at)));
  await Promise.all(results.map(r => notify(env, r.space, { title: r.title, body: r.body, href: r.href, tag: r.item_id + ':' + r.rkey, at: r.at })));
  await rescheduleHabits(env, results);
}

// ---------- sharing ----------
async function createShare(body, env, space) {
  const id = rowId(space, String(body?.id || ''));
  const existing = await env.DB.prepare('SELECT token FROM shares WHERE item_id = ?1').bind(id).first();
  if (existing) return { token: existing.token };
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await env.DB.prepare('INSERT INTO shares (token, item_id, created) VALUES (?1, ?2, ?3)').bind(token, id, Date.now()).run();
  return { token };
}

async function shared(req, env, token, cors) {
  const row = await env.DB.prepare(
    'SELECT i.id, i.doc FROM shares s JOIN items i ON i.id = s.item_id WHERE s.token = ?1'
  ).bind(token).first();
  if (!row) return json({ error: 'not found' }, 404, cors);
  let doc = JSON.parse(row.doc);
  if (doc.deleted || doc.type !== 'list') return json({ error: 'not found' }, 404, cors);
  if (req.method === 'POST') {
    const body = await req.json().catch(() => ({}));
    const items = doc.data?.items || [];
    if (body.op === 'toggle') {
      const it = items.find(i => i.id === body.id);
      if (it) { it.done = !!body.done; it.doneAt = Date.now(); }
    } else if (body.op === 'add' && Array.isArray(body.items)) {
      for (const n of body.items.slice(0, 50)) {
        const name = String(n?.name || '').trim().slice(0, 120);
        if (!name) continue;
        const ex = items.find(i => i.name.toLowerCase() === name.toLowerCase());
        if (ex) { ex.done = false; if (n.qty) ex.qty = String(n.qty).slice(0, 20); continue; }
        items.push({ id: crypto.randomUUID().slice(0, 12), name, qty: String(n.qty || '').slice(0, 20), cat: String(n.cat || 'other').slice(0, 20), done: false, added: Date.now() });
      }
    } else return json({ error: 'bad op' }, 400, cors);
    doc.data = { ...doc.data, items };
    doc.updated = Math.max(Date.now(), (doc.updated || 0) + 1);
    await env.DB.batch([
      env.DB.prepare(`UPDATE items SET rev = (SELECT v + 1 FROM counter WHERE k = 'rev'), updated = ?2, doc = ?3 WHERE id = ?1`).bind(row.id, doc.updated, JSON.stringify(doc)),
      env.DB.prepare(`UPDATE counter SET v = v + 1 WHERE k = 'rev'`),
    ]);
  }
  return json({ title: doc.title, data: { items: doc.data?.items || [] }, updated: doc.updated }, 200, cors);
}

// ---------- link preview: title and site name of a web page ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m).replace(/\s+/g, ' ').trim();
async function linkMeta(raw) {
  let target;
  try { target = new URL(raw); } catch { return { error: 'bad url' }; }
  if (!/^https?:$/.test(target.protocol)) return { error: 'bad url' };
  const r = await fetch(target.href, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (compatible; HiveLinkPreview/1.0)', accept: 'text/html,application/xhtml+xml', 'accept-language': 'de,en;q=.8' }, cf: { cacheTtl: 86400, cacheEverything: true } });
  const out = { url: r.url || target.href, site: null, title: null };
  if (!r.ok || !(r.headers.get('content-type') || '').includes('html') || !r.body) { r.body?.cancel(); return out; }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let html = '', size = 0;
  while (size < 300000) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length; html += dec.decode(value, { stream: true });
    if (/<\/head>/i.test(html)) break;
  }
  reader.cancel().catch(() => {});
  const tag = name => {
    for (const m of html.matchAll(/<meta\s[^>]*>/gi)) {
      const t = m[0], key = (t.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i) || [])[1];
      if (key && key.toLowerCase() === name) { const c = t.match(/content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i); if (c) return decode(c[1] ?? c[2]); }
    }
    return null;
  };
  const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  out.title = (tag('og:title') || tag('twitter:title') || (t && decode(t[1])) || '').slice(0, 200) || null;
  out.site = (tag('og:site_name') || tag('application-name') || '').slice(0, 80) || null;
  return out;
}

// ---------- sync code ----------
// Besides the key itself, every device may use the sync code: 40 characters
// from the same alphabet as Niklas' other apps, derived from the key. All
// devices show the same code; entering it connects a new device.
const CODE_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
async function syncCode(secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  let out = '';
  for (let i = 0; out.length < 40; i++) {
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('hive-code:' + i)));
    for (const b of mac) if (b < 248 && out.length < 40) out += CODE_ABC[b % 31];
  }
  return out;
}

// '' for the original key or its code, a hash for any other valid code, null otherwise
async function spaceOf(req, env) {
  const expected = env.SYNC_TOKEN;
  let got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (expected) {
    if (/^[a-z0-9]{40}$/.test(got) && got === await syncCode(expected)) got = expected;
    const enc = new TextEncoder();
    const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(got)), crypto.subtle.digest('SHA-256', enc.encode(expected))]);
    if (crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(a, b) : equal(new Uint8Array(a), new Uint8Array(b))) return '';
  }
  if (!/^[abcdefghjkmnpqrstuvwxyz23456789]{40}$/.test(got)) return null;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hive-space:' + got)));
  return [...h.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function equal(a, b) { let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }

function corsHeaders(req, env) {
  const origin = req.headers.get('origin') || '*';
  const allowed = (env.ALLOWED_ORIGIN || '*').split(',').map(s => s.trim());
  const ok = allowed.includes('*') || allowed.includes(origin);
  return {
    'access-control-allow-origin': ok ? origin : allowed[0],
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });
}
