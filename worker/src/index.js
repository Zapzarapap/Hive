// Kladde sync worker: a tiny last-writer-wins document store on D1.
//
//   GET  /api/ping              -> { ok: true }
//   POST /api/sync { since, changes[] } -> { cursor, changes[], more }
//
// Every accepted write gets a monotonically increasing `rev`. Clients pull
// everything with rev > their cursor. Conflicts resolve per item by `updated`.

const MAX_PUSH = 500;
const PAGE = 1000;

export default {
  async fetch(req, env) {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    try {
      if (!url.pathname.startsWith('/api/')) return json({ name: 'kladde-sync' }, 200, cors);
      if (!(await authorized(req, env))) return json({ error: 'unauthorized' }, 401, cors);
      if (url.pathname === '/api/ping') return json({ ok: true, time: Date.now() }, 200, cors);
      if (url.pathname === '/api/sync' && req.method === 'POST') return json(await sync(await req.json(), env), 200, cors);
      return json({ error: 'not found' }, 404, cors);
    } catch (e) {
      return json({ error: String(e?.message || e) }, 500, cors);
    }
  },
};

async function sync(body, env) {
  const since = Number(body?.since) || 0;
  const changes = Array.isArray(body?.changes) ? body.changes.slice(0, MAX_PUSH) : [];
  const valid = changes.filter(c => c && typeof c.id === 'string' && c.id.length < 100 && Number.isFinite(c.updated));

  if (valid.length) {
    const stmts = [];
    for (const c of valid) {
      stmts.push(env.DB.prepare(
        `INSERT INTO items (id, rev, updated, doc)
         VALUES (?1, (SELECT v + 1 FROM counter WHERE k = 'rev'), ?2, ?3)
         ON CONFLICT(id) DO UPDATE SET rev = excluded.rev, updated = excluded.updated, doc = excluded.doc
         WHERE excluded.updated > items.updated`
      ).bind(c.id, c.updated, JSON.stringify(c)));
      stmts.push(env.DB.prepare(`UPDATE counter SET v = v + 1 WHERE k = 'rev'`));
    }
    await env.DB.batch(stmts);
  }

  const { results } = await env.DB.prepare(
    `SELECT rev, doc FROM items WHERE rev > ?1 ORDER BY rev LIMIT ?2`
  ).bind(since, PAGE + 1).all();
  const more = results.length > PAGE;
  const page = results.slice(0, PAGE);
  const cursor = page.length ? page[page.length - 1].rev : since;
  return { cursor, more, changes: page.map(r => JSON.parse(r.doc)) };
}

async function authorized(req, env) {
  const expected = env.SYNC_TOKEN;
  if (!expected) return false;
  const got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(got)), crypto.subtle.digest('SHA-256', enc.encode(expected))]);
  return crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(a, b) : equal(new Uint8Array(a), new Uint8Array(b));
}
function equal(a, b) { let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }

function corsHeaders(req, env) {
  const origin = req.headers.get('origin') || '*';
  const allowed = (env.ALLOWED_ORIGIN || '*').split(',').map(s => s.trim());
  const ok = allowed.includes('*') || allowed.includes(origin);
  return {
    'access-control-allow-origin': ok ? origin : allowed[0],
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });
}
