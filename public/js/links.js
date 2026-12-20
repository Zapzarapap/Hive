// Web links inside notes and projects: shown as clean cards with title and
// site. Titles come from the sync worker (/api/meta) and are cached locally;
// without sync or offline the card falls back to the domain and path.
import * as db from './db.js';
import { config } from './sync.js';
import { h, icon, fill } from './ui.js';

const URL_RE = /\bhttps?:\/\/[^\s<>"'`\]]+/gi;
const KEY = 'hive-linkmeta';
const cache = JSON.parse(localStorage.getItem(KEY) || '{}');
const pending = new Map();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch {} };

export function urlsIn(text) {
  const out = [];
  for (const m of (text || '').matchAll(URL_RE)) {
    let u = m[0].replace(/[.,;:!?]+$/, '');
    if (u.endsWith(')') && !u.includes('(')) u = u.slice(0, -1);
    try { new URL(u); if (!out.includes(u)) out.push(u); } catch {}
  }
  return out;
}

const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
function fallbackTitle(u) {
  try {
    const p = new URL(u).pathname.split('/').filter(Boolean).pop();
    if (!p) return host(u);
    const t = decodeURIComponent(p).replace(/\.(html?|php|aspx?)$/i, '').replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : host(u);
  } catch { return u; }
}

function load(u) {
  const c = cache[u];
  if (c && (c.title || Date.now() - c.ts < 864e5)) return Promise.resolve(c);
  if (pending.has(u)) return pending.get(u);
  const cfg = config();
  if (!cfg.url || !cfg.token || !navigator.onLine) return Promise.resolve(null);
  const p = fetch(cfg.url.replace(/\/+$/, '') + '/api/meta?url=' + encodeURIComponent(u), { headers: { authorization: 'Bearer ' + cfg.token } })
    .then(r => (r.ok ? r.json() : null))
    .then(m => { if (!m || m.error) return null; cache[u] = { title: m.title, site: m.site, ts: Date.now() }; persist(); return cache[u]; })
    .catch(() => null)
    .finally(() => pending.delete(u));
  pending.set(u, p);
  return p;
}

function apply(el, u, m) {
  el.querySelector('.lc-title').textContent = m?.title || fallbackTitle(u);
  const site = (m?.site || '').trim(), hs = host(u).toLowerCase();
  el.querySelector('.lc-site').textContent = site && !hs.includes(site.toLowerCase().replace(/\s+/g, '')) ? `${site} · ${host(u)}` : host(u);
}

// one card per link
export function linkCard(u, { compact = false } = {}) {
  const el = h('a', { class: 'link-card' + (compact ? ' compact' : ''), href: u, target: '_blank', rel: 'noopener noreferrer', 'data-key': 'u-' + u },
    h('span', { class: 'lc-icon' }, icon('globe', compact ? 15 : 18)),
    h('span', { class: 'lc-main' }, h('span', { class: 'lc-title' }), h('span', { class: 'lc-site' })),
    h('span', { class: 'lc-go' }, icon('arrowUpRight', 15)));
  apply(el, u, cache[u]);
  if (!cache[u]?.title) load(u).then(m => m && apply(el, u, m));
  return el;
}

// cards for all links found by getTexts(); refresh() re-reads the texts
export function linkCards(getTexts) {
  const el = h('div', { class: 'link-cards' });
  let sig = null;
  const refresh = () => {
    const urls = [...new Set(getTexts().flatMap(urlsIn))];
    const s = urls.join('\n');
    if (s === sig) return; sig = s;
    el.hidden = !urls.length;
    fill(el, urls.map(u => linkCard(u)));
  };
  refresh();
  el.refresh = refresh;
  return el;
}

// all links inside a project (its notes, points, ideas, lists), compact
function textsOf(it) {
  const d = it.data || {};
  return [d.body, ...(d.points || []).map(p => p.text), ...(d.cards || []).map(c => c.text), ...(d.items || []).map(i => i.name), d.goal].filter(Boolean);
}
export function projectUrls(gid) {
  const out = [];
  const walk = it => { textsOf(it).flatMap(urlsIn).forEach(u => { if (!out.includes(u)) out.push(u); }); db.all().filter(c => c.parent === it.id).forEach(walk); };
  const g = db.get(gid); if (g) walk(g);
  return out;
}
export function sourcesSection(gid) {
  const list = h('div', { class: 'sources' });
  const el = h('section', { class: 'sources-sec' }, h('h2', { class: 'section-label' }, icon('globe', 15), 'Quellen'), list);
  let sig = null;
  const refresh = (enabled = true) => {
    const urls = enabled ? projectUrls(gid) : [], s = urls.join('\n');
    if (s === sig) return; sig = s;
    el.hidden = !urls.length;
    fill(list, urls.map(u => linkCard(u, { compact: true })));
  };
  refresh();
  el.refresh = refresh;
  return el;
}
