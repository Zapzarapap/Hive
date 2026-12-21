// Fixed areas: one Braindump, and one place each for notes, shopping lists
// and projects. Everything at the top level belongs to exactly one area;
// whatever sits inside a group or project follows its top-level ancestor.
import * as db from './db.js';

export const AREAS = {
  braindump: { name: 'Braindump', icon: 'board', href: '#/braindump' },
  notes: { name: 'Notizen', icon: 'note', href: '#/a/notes', kinds: ['note', 'checklist', 'group'], empty: 'Notizen und Checklisten. Mit Gruppen hältst du sie zusammen.' },
  lists: { name: 'Einkaufslisten', icon: 'cart', href: '#/a/lists', kinds: ['list', 'group'], empty: 'Jede Liste sortiert sich von selbst nach Abteilungen.' },
  projects: { name: 'Projekte', icon: 'project', href: '#/a/projects', kinds: ['project', 'group'], empty: 'Projekte mit Schritten, Ziel und Material. Gruppen wie „Holzprojekte“ halten sie zusammen.' },
};
export const AREA_ORDER = ['braindump', 'notes', 'lists', 'projects'];

const isMain = it => it?.type === 'board' && !!it.data?.main;

// where a thing lands when it sits at the top level
export function naturalArea(it) {
  if (!it) return 'notes';
  if (it.type === 'board') return 'braindump';
  if (it.type === 'list') return 'lists';
  if (it.type === 'group') return it.data?.project ? 'projects' : (AREAS[it.area] && it.area !== 'braindump' ? it.area : 'notes');
  return 'notes';
}
export function rootOf(it) { return it ? db.path(it.id)[0] || it : null; }
export function areaOf(it) { return it ? naturalArea(rootOf(it)) : null; }

// top-level things of an area (the braindump itself is not listed)
export function areaRoots(area, opts) {
  return db.children(null, opts).filter(i => i.type !== 'board' && naturalArea(i) === area);
}
// everything that lives in an area, at any depth
export function inArea(area) {
  return db.active().filter(i => i.type !== 'board' && areaOf(i) === area);
}

export function braindump() { return db.active().find(isMain) || null; }
export function ensureBraindump() {
  return braindump() || db.create('board', null, { title: 'Braindump', data: { cards: [], view: 'grid', main: true } });
}

// ---------- normalising ----------
// Brings older data into the area model. Runs at start and after a sync, and
// only writes when something is off, so devices settle on the same state.
const slug = s => (s || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 30);
const linkRe = name => new RegExp('\\[\\[' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\]\\]', 'i');

function inferArea(g) {
  let notes = 0, lists = 0, projects = 0;
  const walk = id => db.children(id, { archived: true }).forEach(k => {
    if (k.type === 'group' && k.data?.project) projects++;
    else if (k.type === 'list') lists++;
    else if (k.type === 'note') notes++;
    if (k.type === 'group') walk(k.id);
  });
  walk(g.id);
  return projects ? 'projects' : lists > notes ? 'lists' : 'notes';
}

export function normalize() {
  let changed = 0;
  // 1. top-level groups carry their area
  for (const g of db.children(null, { archived: true })) {
    if (g.type !== 'group' || g.data?.project || (g.area && AREAS[g.area] && g.area !== 'braindump')) continue;
    db.update(g.id, { area: inferArea(g) }); changed++;
  }
  // 2. exactly one braindump; other boards pour their thoughts into it
  const boards = db.active().filter(i => i.type === 'board');
  if (!boards.length) return changed;
  const mains = boards.filter(isMain);
  let main;
  if (mains.length) main = [...mains].sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1))[0];
  else main = [...boards].sort((a, b) => (!!a.parent - !!b.parent) || (b.data.cards || []).length - (a.data.cards || []).length || a.created - b.created || (a.id < b.id ? -1 : 1))[0];
  const others = boards.filter(b => b.id !== main.id);
  const have = new Set((main.data.cards || []).map(c => c.id));
  const add = [];
  for (const b of others) {
    const proj = db.path(b.id).concat(b).reverse().find(x => x.type === 'group' && x.data?.project);
    const holder = b.parent && db.get(b.parent);
    const name = b.title?.trim() && b.title.trim() !== 'Braindump' ? b.title.trim() : holder && !proj ? holder.title?.trim() : '';
    const tag = slug(name);
    for (const c of b.data.cards || []) {
      if (have.has(c.id)) continue;
      let text = c.text || '';
      if (proj?.title?.trim() && !linkRe(proj.title.trim()).test(text)) text += ` [[${proj.title.trim()}]]`;
      else if (tag && !text.toLowerCase().includes('#' + tag)) text += ' #' + tag;
      add.push({ ...c, text });
      have.add(c.id);
    }
  }
  if (!main.data.main || main.parent || main.title !== 'Braindump' || add.length) {
    db.update(main.id, it => { it.data.main = true; it.parent = null; it.title = 'Braindump'; it.data.cards = [...(it.data.cards || []), ...add]; });
    changed++;
  }
  for (const b of others) {
    if ((b.data.cards || []).length) db.update(b.id, it => { it.archived = Date.now(); if (it.data) it.data.main = false; });
    else db.remove(b.id);
    changed++;
  }
  return changed;
}
