import * as db from './db.js';
import * as sync from './sync.js';
import { typeIcon, haptic, fill, h, icon, sheet, toast, download, debounce, reduced, closeTopOverlay, swipeable, flipSnapshot, flipPlay, confirmSheet, popCheck, checkMark, emptyState, TYPE_ICON, glyph, autogrow } from './ui.js';
import { PRIO, prioMenu, tabBack, page, row, tile, displayTitle, preview, hrefFor, iconBtn, titleField, itemMenu, createSheet, createItem, kindsFor, groupColor, crumbs, backFor, go, goBack, parentHref, appearanceSheet, deleteItem, toMarkdown, takeFocusFlag } from './shell.js';
import { noteView } from './views/note.js';
import { listView } from './views/list.js';
import { boardView, quickiesBlock, classify, tagsOf } from './views/board.js';
import { seedExamples, seedItems, removeSeeds } from './seed.js';
import { materialsSection } from './views/materials.js';
import { cutsSection } from './views/cuts.js';
import { photosSection, pickPhotos } from './photos.js';
import { projectProgress, ring } from './features.js';
import { sharedView } from './views/shared.js';
import { sourcesSection } from './links.js';
import { showCode } from './synccode.js';
import { statusOf, statusMenu, STATUS, stepsSection, goalSheet, closeSheet, isStepsNote } from './projects.js';
import { AREAS, AREA_ORDER, areaOf, areaRoots, inArea, braindump, normalize } from './areas.js';
import { archiveView, reviewView, reviewDue, archiveItem, statusChips, linksSection, installLinkComplete, waitingItems, waitingRows } from './hub.js';
import * as recipes from './recipes/store.js';
import { recipesView, recipeView, recipeForm, recipeDataView, searchRecipes } from './recipes/views.js';
import { discoverView } from './recipes/discover.js';
import * as reminders from './reminders.js';
import { habitsView, habitView, counterView, challengeView, statsView as habitStatsView, newSheet as newHabitThing } from './habits/views.js';
import * as habitLogic from './habits/logic.js';
import { calendarView, searchEntries } from './calendar/views.js';
import { KINDS as CAL_KINDS, colorOf as calColor, whenText as calWhen } from './calendar/store.js';
import { importSheet as pixelhabitsImport } from './habits/import.js';

const main = document.getElementById('main');
const side = document.getElementById('sidebar');
let current = null;
const scrollPos = new Map();

// ---------- theme ----------
// Must match VERSION in sw.js, so the number in settings tells which build is running.
const APP_VERSION = 41;

async function checkUpdate() {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return toast(`Version ${APP_VERSION} ist aktuell`);
  toast('Suche nach Update …');
  try { await reg.update(); } catch (e) {
    if (!navigator.onLine) return toast('Keine Verbindung');
    // online but the update failed: the app's script is unreachable at this address
    return toast('Update nicht möglich' + (e?.message ? ': ' + e.message : ''));
  }
  const nw = reg.installing || reg.waiting;
  if (!nw) return toast(`Version ${APP_VERSION} ist aktuell`);
  const done = () => location.reload();
  if (nw.state === 'activated') return done();
  nw.addEventListener('statechange', () => { if (nw.state === 'activated') done(); });
}

function applyTheme() {
  const t = db.getMeta('theme', 'auto'), a = db.getMeta('accent', 'amber'), z = db.getMeta('textsize', 'm');
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.accent = a;
  document.documentElement.dataset.size = z;
  try { localStorage.setItem('hive-theme', JSON.stringify([t, a, z])); } catch {}
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]').content = dark ? '#15130f' : '#f7f4ec';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ---------- routing ----------
function parse() { return parseHash(location.hash); }
function parseHash(hash) {
  const sm = hash.match(/^#\/s\/([\w-]+)~(.+)$/);
  if (sm) return { name: 'shared', token: sm[1], base: decodeURIComponent(sm[2]) };
  const m = hash.match(/^#\/(\w+)(?:\/([\w-]+))?/);
  return m ? { name: m[1], id: m[2] } : { name: 'home' };
}
// pages that sit at the top of a tab or beside the tabs
const TOP = ['settings', 'shared', 'archive', 'review', 'a', 'rezepte', 'habits', 'kalender'];
const HABIT_PAGES = ['habits', 'habit', 'zaehler', 'challenge', 'habitstats'];
const RECIPE_PAGES = ['rezepte', 'rezept', 'rezeptform', 'entdecken', 'rezeptdaten'];
function depth(r) {
  if (r.name === 'home') return 0;
  if (TOP.includes(r.name)) return r.name === 'settings' && r.id ? 2 : 1;
  if (r.name === 'rezeptform') return 3;
  if (RECIPE_PAGES.includes(r.name) || HABIT_PAGES.includes(r.name)) return 2;
  const it = r.id && db.get(r.id);
  if (it?.type === 'board' && it.data?.main) return 1;
  return 2 + (it ? db.path(r.id).length : 0);
}

function buildView(r) {
  if (r.name === 'shared') return sharedView(r.token, r.base);
  if (r.name === 'g') { const g = db.get(r.id); return g?.type === 'group' ? groupView(g) : null; }
  if (r.name === 'i') { const it = db.get(r.id); return it && !(it.type === 'board' && it.data?.main) ? { note: noteView, list: listView, board: boardView }[it.type]?.(it) : null; }
  if (r.name === 'a') return AREAS[r.id]?.kinds ? areaView(r.id) : null;
  if (r.name === 'settings') return settingsView(r.id);
  if (r.name === 'archive') return archiveView();
  if (r.name === 'review') return reviewView();
  if (r.name === 'rezepte') return recipesView(rootActions(), kitchenSeg('recipes'));
  if (r.name === 'rezept') return recipeView(r.id);
  if (r.name === 'rezeptform') return recipeForm(r.id);
  if (r.name === 'entdecken') return discoverView(r.id);
  if (r.name === 'rezeptdaten') return recipeDataView();
  if (r.name === 'kalender') return calendarView(r.id, { actions: rootActions });
  if (r.name === 'habits') return habitsView(rootActions());
  if (r.name === 'habit') return habitView(r.id);
  if (r.name === 'zaehler') return counterView(r.id);
  if (r.name === 'challenge') return challengeView(r.id);
  if (r.name === 'habitstats') return habitStatsView();
  return null;
}

// The way up from a page: its parent, the recipe list, or the last tab.
function upHref(r) {
  if (HABIT_PAGES.includes(r.name) && r.name !== 'habits') return '#/habits';
  if (r.name === 'rezept' || r.name === 'entdecken' || r.name === 'rezeptdaten') return '#/rezepte';
  if (r.name === 'rezeptform') return r.id && r.id !== 'neu' && recipes.get(r.id) ? '#/rezept/' + r.id : '#/rezepte';
  if (r.name === 'settings' && r.id) return '#/settings';
  if (TOP.includes(r.name)) return homeHref();
  return parentHref(db.get(r.id));
}
// "#/" has no page of its own: it opens the tab used last
const homeHref = () => tabBack().href;

function render() {
  const r = parse();
  if (r.name === 'home') { go(homeHref(), { replace: true }); return; }
  // the quickies (once the braindump) live at the top of Notizen
  if (r.name === 'braindump' || (r.name === 'i' && db.get(r.id)?.type === 'board' && db.get(r.id).data?.main)) { go('#/a/notes', { replace: true }); return; }
  const cm = location.hash.match(/^#\/connect\/([\w-]+)$/);
  if (cm) {
    try {
      const c = JSON.parse(atob(cm[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (c.url && c.token) { sync.setConfig({ url: c.url, token: c.token }); sync.syncNow(); setTimeout(() => toast('Sync verbunden'), 400); }
    } catch { setTimeout(() => toast('Verbindungslink ungültig'), 400); }
    go('#/settings/sync', { replace: true });
    return;
  }
  if (r.name === 'search') { go(homeHref(), { replace: true }); setTimeout(openSearch, 200); return; }
  const view = buildView(r);
  if (!view) { go(homeHref(), { replace: true }); return; }
  if ((r.name === 'g' || r.name === 'i') && r.id) {
    const chips = statusChips(r.id);
    view.el.querySelector('.topbar-actions')?.prepend(chips);
    view.el.dataset.item = r.id;
    view.status = chips.refresh;
  }
  const prev = current;
  if (prev) scrollPos.set(prev.hash, scrollY);
  // switching tabs is instant and keeps each tab's scroll position, like a native tab bar
  const inKitchen = x => tabKey(tabOf(x)) === 'kitchen' && depth(x) === 1;
  const tabSwitch = !!prev && ((viaTab && tabOf(prev.route) !== tabOf(r)) || (inKitchen(prev.route) && inKitchen(r)));
  viaTab = false;
  const dir = !prev ? 'none' : tabSwitch ? 'tab' : depth(r) > depth(prev.route) ? 'forward' : depth(r) < depth(prev.route) ? 'back' : 'swap';
  const hash = location.hash || '#/';
  const swap = () => {
    prev?.view.destroy?.();
    main.replaceChildren(view.el);
    document.body.classList.toggle('full-bleed', !!view.fullBleed);
    document.body.classList.toggle('shared-mode', r.name === 'shared');
    current = { route: r, view, hash };
    if (!prev && !reduced()) { view.el.classList.add('intro'); setTimeout(() => view.el.classList.remove('intro'), 700); }
    scrollTo(0, dir === 'back' || dir === 'tab' ? scrollPos.get(hash) || 0 : 0);
    onScroll();
    renderSidebar();
    renderTabs(r);
  };
  if (skipTransition) {
    skipTransition = false;
    swap();
    if (!reduced()) navAnim(view.el.animate([{ transform: 'translate3d(-24px,0,0)', opacity: .6 }, { transform: 'none', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' }));
  } else {
    // one compositor-only animation per navigation: no snapshots, no layout work
    const fromSide = side.contains(document.activeElement);
    if (!fromSide) document.activeElement?.blur?.();
    swap();
    // keyboard: the next Tab starts at the top of the new page, not back at the sidebar
    if (prev && !fromSide && !matchMedia('(pointer: coarse)').matches) { view.el.tabIndex = -1; view.el.focus({ preventScroll: true }); }
    if (prev && !reduced() && dir !== 'tab') {
      const from = dir === 'forward' ? 'translate3d(28px,0,0)' : dir === 'back' ? 'translate3d(-20px,0,0)' : 'translate3d(0,8px,0)';
      navAnim(view.el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'translate3d(0,0,0)' }], { duration: dir === 'swap' ? 240 : 320, easing: 'cubic-bezier(.22,.9,.3,1)' }));
    }
  }
}
addEventListener('hashchange', render);
// counts running page animations (the edge swipe waits for them to settle)
let navAnims = 0;
function navAnim(a) {
  navAnims++; document.body.classList.add('nav-anim');
  const done = () => { if (--navAnims <= 0) { navAnims = 0; document.body.classList.remove('nav-anim'); } };
  a.finished.then(done, done);
}

// ---------- iPhone: swipe from the left edge to go back ----------
// The edge zone (16px) sits inside the page gutter (>= 20px), so it never
// overlaps swipe-to-delete rows; only rightward drags count as "back".
let skipTransition = false;
(() => {
  let sx = 0, sy = 0, active = false, decided = false, pageEl = null, w = 0;
  const backHref = () => { const r = parse(); if (r.name === 'home' || r.name === 'shared' || TABS.some(t => t.match(r))) return null; return upHref(r); };
  addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || matchMedia('(min-width: 900px)').matches) return;
    const t = e.touches[0];
    if (t.clientX > 16 || !backHref() || document.querySelector('.overlay, .menu-wrap, .card.editing')) return;
    sx = t.clientX; sy = t.clientY; active = true; decided = false; pageEl = main.firstElementChild; w = innerWidth;
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (!active) return;
    const t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (!decided) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; decided = true; if (Math.abs(dy) > Math.abs(dx) || dx <= 0) { active = false; return; } document.body.classList.add('edge-swiping'); pageEl.style.boxShadow = '-1px 0 0 rgba(0,0,0,.06), -16px 0 32px rgba(0,0,0,.08)'; }
    e.preventDefault();
    const x = Math.max(0, dx);
    pageEl.style.transform = `translate3d(${x}px,0,0)`;
  }, { passive: false });
  addEventListener('touchend', e => {
    if (!active) return; active = false;
    if (decided && pageEl) document.body.classList.add('nav-anim');
    document.body.classList.remove('edge-swiping');
    if (!decided || !pageEl) return;
    const dx = (e.changedTouches[0]?.clientX || 0) - sx;
    const el = pageEl;
    if (dx > w * .33) {
      el.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)';
      el.style.transform = `translate3d(${w}px,0,0)`;
      haptic(8);
      setTimeout(() => { skipTransition = true; goBack(backHref()); }, 200);
    } else {
      el.style.transition = 'transform .36s cubic-bezier(.25,1.1,.4,1)';
      el.style.transform = '';
      setTimeout(() => { el.style.transition = ''; el.style.boxShadow = ''; if (!navAnims) document.body.classList.remove('nav-anim'); }, 420);
    }
  });
})();

// ---------- tab bar (phone) ----------
// The areas sit side by side at the bottom, one tap away from anywhere on top level.
const TABS = [
  { key: 'habits', label: 'Habits', icon: 'habit', href: '#/habits', match: r => r.name === 'habits' },
  { key: 'cal', label: 'Kalender', icon: 'cal', href: '#/kalender', match: r => r.name === 'kalender' },
  { key: 'notes', label: 'Notizen', icon: 'note', href: '#/a/notes', match: r => r.name === 'a' && r.id === 'notes' },
  { key: 'projects', label: 'Projekte', icon: 'project', href: '#/a/projects', match: r => r.name === 'a' && r.id === 'projects' },
  // shopping lists and recipes share a tab; it opens the side used last
  { key: 'kitchen', label: 'Küche', icon: 'pan', get href() { return kitchenHome(); }, match: r => r.name === 'rezepte' || (r.name === 'a' && r.id === 'lists') },
];
const KITCHEN = { lists: ['#/a/lists', 'Einkaufslisten'], recipes: ['#/rezepte', 'Rezepte'] };
function kitchenHome() { let k = null; try { k = localStorage.getItem('hive-kitchen'); } catch {} return (KITCHEN[k] || KITCHEN.lists)[0]; }
const kitchenSeg = cur => h('div', { class: 'seg wide kitchen-seg', role: 'tablist', 'aria-label': 'Küche' }, Object.entries(KITCHEN).map(([k, [href, label]]) =>
  h('button', { role: 'tab', 'aria-selected': String(k === cur), onclick: () => { if (k !== cur) go(href, { replace: true }); } }, label)));
// lists and recipes stay two areas with their own way back, but light up one tab
const tabKey = area => (area === 'lists' || area === 'recipes' ? 'kitchen' : area);
// the area a page belongs to; settings, archive and review belong to none
function tabOf(r) {
  if (r.name === 'a') return r.id;
  if (RECIPE_PAGES.includes(r.name)) return 'recipes';
  if (HABIT_PAGES.includes(r.name)) return 'habits';
  if (r.name === 'kalender') return 'cal';
  if ((r.name === 'g' || r.name === 'i') && db.get(r.id)) return areaOf(db.get(r.id));
  return null;
}
const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Bereiche' }, TABS.map(t =>
  h('a', { class: 'tab', href: t.href, 'data-tab': t.key, onclick: e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const r = parse();
    // tapping the open tab again: at its root scroll up, deeper inside go back to its root
    if (t.match(r) && current?.view.today) return current.view.today();
    if (t.match(r)) return scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
    if (tabKey(tabOf(r)) === t.key) return go(t.key === 'kitchen' ? KITCHEN[tabOf(r)][0] : t.href);
    // another tab: back to where you left it
    const last = tabLast.get(t.key), lr = last && parseHash(last);
    viaTab = true;
    go(last && (!lr.id || lr.name === 'a' || db.get(lr.id)) ? last : t.href);
  } }, icon(t.icon, 22), h('span', {}, t.label))));
document.body.append(tabbar);
// keep each tab's last page: coming back to a tab shows where you were
const tabLast = new Map();
let viaTab = false;
function renderTabs(r) {
  const area = r.name === 'shared' ? null : tabOf(r), key = tabKey(area);
  document.body.classList.toggle('has-tabs', r.name !== 'shared');
  if (key) { tabLast.set(key, location.hash || '#/'); try { localStorage.setItem('hive-tab', area); if (key === 'kitchen') localStorage.setItem('hive-kitchen', area); } catch {} }
  tabbar.querySelectorAll('.tab').forEach(a => { const act = a.dataset.tab === key; a.classList.toggle('active', act); act ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
}
// no pinch or double-tap zoom: the app behaves like an installed app, not a web page
addEventListener('gesturestart', e => e.preventDefault());

// ---------- scroll-driven chrome ----------
function onScroll() {
  document.body.classList.toggle('scrolled', scrollY > 4);
  document.body.classList.toggle('title-collapsed', scrollY > 64);
}
addEventListener('scroll', onScroll, { passive: true });

// ---------- sidebar (desktop) ----------
const open = new Set(JSON.parse(localStorage.getItem('side-open') || '[]'));
let opening = null; // the group just unfolded: only its children fade in
const syncDot = h('span', { class: 'sync-dot', title: '' });
const syncLabel = h('span');
const syncLink = h('a', { class: 'side-sync', href: '#/settings/sync', 'aria-label': 'Sync-Status' }, syncLabel, syncDot);
// The frame (head, search, footer) is built once; only the tree is refilled,
// so the scroll position stays put without reading it back (no forced layout).
const sideScroll = h('div', { class: 'side-scroll' });
const sideSettings = h('a', { class: 'icon-btn', href: '#/settings', title: 'Einstellungen', 'aria-label': 'Einstellungen', 'data-fk': 'settings' }, icon('settings', 19));
// the sidebar only exists from 900px; on phones it is rendered when it appears
const wide = matchMedia('(min-width: 900px)');
let sideDirty = true;
wide.addEventListener('change', () => { if (wide.matches && sideDirty) renderSidebar(); });
function renderSidebar() {
  if (!wide.matches) { sideDirty = true; return; }
  sideDirty = false;
  if (!side.firstChild) side.append(
    h('div', { class: 'side-head' }, h('a', { class: 'brand', href: '#/', 'data-fk': 'brand' }, h('img', { src: 'icons/icon.svg', alt: '', width: 26, height: 26 }), h('span', {}, 'Hive')), syncLink),
    h('button', { class: 'side-search', onclick: openSearch, 'data-fk': 'search' }, icon('search', 16), h('span', {}, 'Suchen'), h('kbd', {}, navigator.platform.includes('Mac') ? '⌘K' : 'Strg K')),
    sideScroll,
    h('div', { class: 'side-foot' },
      h('button', { class: 'side-new', onclick: newHere, 'data-fk': 'new' }, icon('plus', 17), 'Neu'),
      sideSettings));
  const r = parse();
  const activeId = r.id;
  const trail = new Set(activeId ? [activeId, ...db.path(activeId).map(g => g.id)] : []);
  // keyboard focus inside the tree survives the rebuild
  const fk = sideScroll.contains(document.activeElement) ? document.activeElement.dataset.fk : null;
  const node = (it, d) => {
    const kids = it.type === 'group' ? db.children(it.id).filter(k => !isStepsNote(k)) : [];
    const isOpen = open.has(it.id) || trail.has(it.id);
    const el = h('div', { class: 'tree-node' },
      h('a', { class: 'tree-row' + (it.id === activeId ? ' active' : ''), href: hrefFor(it), style: { '--d': d }, 'data-fk': 'r' + it.id, 'aria-current': it.id === activeId ? 'page' : null },
        it.type === 'group'
          ? h('button', { class: 'tree-twist' + (isOpen ? ' open' : '') + (kids.length ? '' : ' none'), 'aria-label': 'Aufklappen', 'aria-expanded': kids.length ? String(isOpen) : null, tabIndex: kids.length ? 0 : -1, 'data-fk': 't' + it.id, onclick: e => { e.preventDefault(); e.stopPropagation(); open.has(it.id) ? open.delete(it.id) : (open.add(it.id), opening = it.id); localStorage.setItem('side-open', JSON.stringify([...open])); renderSidebar(); } }, icon('chevron', 14))
          : h('span', { class: 'tree-twist none' }),
        it.type === 'group' ? h('span', { class: `tree-ico g-${groupColor(it)}` }, glyph(it, 14)) : h('span', { class: 'tree-ico t' }, icon(typeIcon(it), 15)),
        h('span', { class: 'tree-label' }, displayTitle(it))),
      isOpen && kids.length ? h('div', { class: 'tree-kids' + (opening === it.id ? ' opening' : '') }, kids.map(k => node(k, d + 1))) : null);
    return el;
  };
  const top = (name, href, ic, label, extra) => h('a', { class: 'tree-row top' + (r.name === name ? ' active' : ''), href, 'data-fk': 'top-' + name, 'aria-current': r.name === name ? 'page' : null }, h('span', { class: 'tree-ico t' }, icon(ic, 15)), h('span', { class: 'tree-label' }, label), extra);
  const curArea = r.name === 'a' ? r.id : activeId && db.get(activeId) ? areaOf(db.get(activeId)) : null;
  const quickies = (braindump()?.data.cards || []).length;
  const habitsOpen = habitLogic.habits().filter(x => !habitLogic.pausedNow(x) && habitLogic.wantsReminder(x, habitLogic.todayKey())).length;
  fill(sideScroll,
    h('a', { class: 'tree-row top' + (HABIT_PAGES.includes(r.name) ? ' active' : ''), href: '#/habits', 'data-fk': 'top-habits', 'aria-current': r.name === 'habits' ? 'page' : null },
      h('span', { class: 'tree-ico t' }, icon('habit', 15)), h('span', { class: 'tree-label' }, 'Habits'), habitsOpen ? h('span', { class: 'tree-count', title: 'heute noch offen' }, habitsOpen) : null),
    top('kalender', '#/kalender', 'cal', 'Kalender'),
    // same order as the tabs on the phone: Notizen, Projekte, Küche
    ['notes', 'projects', 'lists'].map(area => {
      const roots = areaRoots(area), kitchen = area === 'lists';
      return [
        h('a', { class: 'side-label side-area' + (r.name === 'a' && r.id === area ? ' active' : ''), href: AREAS[area].href, 'data-fk': 'area-' + area, 'aria-current': r.name === 'a' && r.id === area ? 'page' : null }, kitchen ? 'Küche' : AREAS[area].name),
        kitchen ? h('a', { class: 'tree-row' + (RECIPE_PAGES.includes(r.name) ? ' active' : ''), href: '#/rezepte', 'data-fk': 'top-rezepte', 'aria-current': r.name === 'rezepte' ? 'page' : null },
          h('span', { class: 'tree-twist none' }), h('span', { class: 'tree-ico t' }, icon('pan', 15)), h('span', { class: 'tree-label' }, 'Rezepte'), recipes.all().length ? h('span', { class: 'tree-count' }, recipes.all().length) : null) : null,
        area === 'notes' && quickies ? h('a', { class: 'tree-row', href: '#/a/notes', 'data-fk': 'quickies' }, h('span', { class: 'tree-twist none' }), h('span', { class: 'tree-ico t' }, icon('board', 15)), h('span', { class: 'tree-label' }, 'Quickies'), h('span', { class: 'tree-count' }, quickies)) : null,
        roots.map(it => node(it, 0)),
        !roots.length && !kitchen && !(area === 'notes' && quickies) ? h('div', { class: 'side-empty' }, 'Noch leer') : null];
    }),
    h('div', { class: 'side-gap' }),
    top('review', '#/review', 'review', 'Wochenrückblick', reviewDue() ? h('span', { class: 'tree-badge' }) : null),
    top('archive', '#/archive', 'archive', 'Archiv'));
  sideSettings.classList.toggle('active', r.name === 'settings');
  if (fk) sideScroll.querySelector(`[data-fk="${fk}"]`)?.focus({ preventScroll: true });
  opening = null;
}
const renderSidebarSoon = debounce(renderSidebar, 400);

// where "Neu" creates things: the open group, or the open area
function newHere() {
  const r = parse();
  if (RECIPE_PAGES.includes(r.name)) return go('#/rezeptform/neu');
  if (HABIT_PAGES.includes(r.name)) return newHabitThing();
  if (r.name === 'kalender') return current?.view.create?.();
  if (r.name === 'a') return createSheet(null, r.id);
  if (r.name === 'g') return createSheet(r.id);
  const it = r.name === 'i' && db.get(r.id);
  if (it && !(it.type === 'board' && it.data?.main)) return it.parent ? createSheet(it.parent) : createSheet(null, areaOf(it));
  createSheet(null);
}

sync.onStatus(s => {
  syncDot.className = 'sync-dot s-' + s.status;
  syncLink.className = 'side-sync s-' + s.status;
  syncLabel.textContent = { offline: 'Offline', error: 'Sync-Fehler' }[s.status] || '';
  syncLink.hidden = s.status === 'off';
  syncLink.title = syncDot.title = { off: 'Sync aus', idle: 'Sync bereit', syncing: 'Synchronisiere …', ok: 'Synchronisiert', error: 'Sync-Fehler: ' + (s.error || ''), offline: 'Offline – Änderungen bleiben lokal' }[s.status];
});

// ---------- tab tops ----------
// Search and settings sit at the top of every tab on phones (the sidebar has them on desktop).
const syncBadges = new Set();
function paintBadge(b, st = sync.state) { b.dataset.sync = st.status; b.title = { ok: 'Synchronisiert', syncing: 'Synchronisiere …', idle: 'Sync bereit', error: 'Sync-Problem', offline: 'Offline' }[st.status] || 'Einstellungen'; }
sync.onStatus(st => syncBadges.forEach(b => b.isConnected ? paintBadge(b, st) : syncBadges.delete(b)));
function rootActions() {
  const settingsBtn = h('a', { class: 'icon-btn only-mobile sync-badge', href: '#/settings', 'aria-label': 'Einstellungen' }, icon('settings', 21));
  paintBadge(settingsBtn); syncBadges.add(settingsBtn);
  return [iconBtn('search', 'Suchen', openSearch, 'only-mobile'), settingsBtn];
}

function clearSeeds() {
  const ids = removeSeeds();
  if (ids.length) toast('Beispielinhalte entfernt', { label: 'Rückgängig', run: () => db.restore(ids) });
}

// notes are deleted by a swipe (with undo), everything else goes to the archive
function rowWithSwipe(it) {
  const el = row(it);
  if (it.type === 'note') {
    el.querySelector('.swipe-bg').replaceWith(h('div', { class: 'swipe-bg' }, icon('trash', 20)));
    swipeable(el, { onDelete: () => deleteItem(it) });
  } else swipeable(el, { onDelete: () => archiveItem(it) });
  return el;
}

// ---------- area ----------
const KIND_LABEL = { thought: ['board', 'Quickie'], note: ['note', 'Notiz'], checklist: ['checklist', 'Checkliste'], list: ['cart', 'Einkaufsliste'], project: ['project', 'Projekt'], group: ['folder', 'Gruppe'] };
function quickCreate(kinds, parent, area) {
  return h('div', { class: 'quick-create' }, kinds.map(t => h('button', { class: 'qc', onclick: () => createItem(t, parent, area) }, icon(KIND_LABEL[t][0], 18), t === 'group' && parent ? 'Untergruppe' : KIND_LABEL[t][1])));
}
function areaView(area) {
  const A = AREAS[area];
  const newBtn = iconBtn('plus', 'Neu', () => createSheet(null, area), 'only-desktop');
  const name = area === 'lists' ? 'Küche' : A.name;
  const pg = page({ title: name, actions: [...rootActions(), newBtn], cls: 'area-page ar-' + area, tab: true });
  const content = h('div', { class: 'group-content' });
  const fab = h('button', { class: 'fab', 'aria-label': 'Neu', onclick: () => createSheet(null, area) }, icon('plus', 26));
  // Notizen: quick input and quickies on top, the notes below; one tag filter for both
  const noteTagsOf = it => tagsOf(`${it.title || ''}\n${it.data?.body || ''}`);
  const qb = area === 'notes' ? quickiesBlock({ noteTags: () => areaRoots('notes').filter(i => i.type === 'note').map(noteTagsOf), onFilter: () => build() }) : null;
  pg.body.append(h('div', { class: 'group-wrap' }, h('div', { class: 'area-head' }, h('span', { class: 'area-ic big' }, icon(area === 'lists' ? 'pan' : A.icon, 24)), h('h1', { class: 'large-title' }, name)),
    area === 'lists' ? kitchenSeg('lists') : null,
    qb ? [qb.box, qb.hint, qb.sec] : null, content));
  pg.el.append(fab);
  let openResting = false;
  function build() {
    let roots = areaRoots(area);
    const tag = qb?.tag();
    if (tag) roots = roots.filter(i => i.type === 'note' && noteTagsOf(i).includes(tag));
    const groups = roots.filter(i => i.type === 'group' && !i.data?.project);
    const projs = roots.filter(i => i.data?.project);
    const entries = roots.filter(i => i.type !== 'group');
    const sec = (label, body, key) => h('section', { class: 'home-sec', 'data-key': key }, label ? h('h2', { class: 'section-label' }, label) : null, body);
    let parts;
    if (area === 'projects') {
      const on = projs.filter(g => statusOf(g) === 'active'), rest = projs.filter(g => statusOf(g) !== 'active');
      const waiting = waitingItems();
      parts = [
        reviewDue() ? h('a', { class: 'review-card', href: '#/review', 'data-key': 'review-card' },
          h('span', { class: 'review-ic' }, icon('review', 20)),
          h('span', { class: 'row-main' }, h('b', {}, 'Wochenrückblick'), h('span', {}, '5 Schritte · etwa 5 Minuten')),
          icon('chevron', 16, 'review-go')) : null,
        on.length ? sec(groups.length ? 'Aktiv' : null, h('div', { class: 'tiles' }, on.map(tile)), 'on') : null,
        groups.length ? sec('Gruppen', h('div', { class: 'tiles' }, groups.map(tile)), 'groups') : null,
        rest.length ? h('details', { class: 'resting', 'data-key': 'resting', open: openResting }, h('summary', { onclick: e => { openResting = !e.currentTarget.parentElement.open; } }, icon('chevron', 14), 'Pausiert & irgendwann', h('small', {}, rest.length)),
          h('div', { class: 'rows' }, rest.map(g => { const r = rowWithSwipe(g); r.querySelector('.row-sub')?.prepend(h('span', { class: 'st-tag' }, STATUS[statusOf(g)].label)); return r; }))) : null,
        waiting.length ? sec([icon('wait', 16), 'Wartet auf'], waitingRows(waiting), 'waiting') : null,
      ];
    } else {
      // shopping lists that live inside a project or another area still show up here
      const elsewhere = area === 'lists' ? db.active().filter(i => i.type === 'list' && areaOf(i) !== 'lists').sort(db.sortItems) : [];
      parts = [
        groups.length ? sec('Gruppen', h('div', { class: 'tiles' }, groups.map(tile)), 'groups') : null,
        entries.length ? sec(groups.length || qb ? (area === 'lists' ? 'Listen' : area === 'notes' ? 'Notizen' : 'Einträge') : null, h('div', { class: 'rows' }, entries.map(rowWithSwipe)), 'entries') : null,
        elsewhere.length ? sec('In Projekten & Gruppen', h('div', { class: 'rows' }, elsewhere.map(it => { const r = rowWithSwipe(it); r.querySelector('.row-sub')?.prepend(h('span', { class: 'row-path' }, db.path(it.id).map(displayTitle).join(' / ') + ' · ')); return r; })), 'elsewhere') : null,
      ];
    }
    const empty = !roots.length && !parts.some(Boolean) && !tag;
    // review and archive live at the foot of Projekte
    if (area === 'projects') parts.push(h('nav', { class: 'home-foot', 'data-key': 'foot' },
      reviewDue() ? null : h('a', { href: '#/review' }, icon('review', 16), 'Wochenrückblick'),
      h('a', { href: '#/archive' }, icon('archive', 16), 'Archiv', db.archived().length ? h('small', {}, db.archived().length) : null)));
    const snap = flipSnapshot(content);
    // Notizen: the quick input above already invites; no big empty box under it
    fill(content, empty && !qb ? [h('div', { class: 'empty-group' }, h('p', {}, A.empty), quickCreate(A.kinds, null, area)), area === 'projects' ? parts[parts.length - 1] : null] : parts);
    flipPlay(content, snap);
  }
  build();
  const local = debounce(() => { qb?.refresh(); build(); }, 250);
  if (qb && sessionStorage.getItem('focusQuick')) { sessionStorage.removeItem('focusQuick'); setTimeout(() => qb.quick.focus(), 60); }
  return { el: pg.el, update: () => { qb?.refresh(); build(); }, onLocal: local, destroy: () => qb?.destroy(), focusQuick: () => qb?.quick.focus() };
}

// ---------- group ----------
function groupView(g) {
  const id = g.id;
  const more = iconBtn('more', 'Mehr', e => itemMenu(e.currentTarget, db.get(id), { onDeleted: () => go(parentHref(g), { replace: true }) }));
  const newBtn = iconBtn('plus', 'Neu', () => createSheet(id), 'only-desktop');
  const pg = page({ back: backFor(g), title: displayTitle(g), actions: [newBtn, more], cls: 'group-page' });
  const emojiBtn = h('button', { class: `group-emoji g-${groupColor(g)}`, 'aria-label': 'Symbol & Farbe', onclick: () => appearanceSheet(db.get(id)) });
  const title = titleField(g, { placeholder: 'Gruppenname', onEnter: () => title.blur() });
  title.addEventListener('input', () => pg.setTitle(title.value || 'Neue Gruppe'));
  const content = h('div', { class: 'group-content' });
  const fab = h('button', { class: 'fab', 'aria-label': 'Neu', onclick: () => createSheet(id) }, icon('plus', 26));
  const projBar = h('div', { class: 'proj-bar' });
  const links = linksSection(id);
  const sources = sourcesSection(id);
  let steps = null;
  const photos = photosSection(id);
  const stepsSlot = h('div', { class: 'steps-slot' });
  let mat = null, cutsSec = null;
  pg.body.append(h('div', { class: 'group-wrap' }, crumbs(g), h('div', { class: 'group-head' }, emojiBtn, title), projBar, stepsSlot, photos, content, sources, links));
  pg.el.append(fab);

  function build() {
    const cur = db.get(id); if (!cur) return;
    const isProj = !!cur.data?.project;
    pg.el.classList.toggle('is-project', isProj);
    if (isProj) {
      const pr = projectProgress(id);
      const st = statusOf(cur);
      fill(projBar, h('div', { class: 'proj-ring' }, ring(pr.pct, 46, 4.5), h('span', {}, Math.round(pr.pct * 100), h('small', {}, '%'))),
        h('div', { class: 'proj-text' }, h('b', {}, pr.total ? (pr.pct >= 1 ? 'Alles erledigt' : pr.done ? 'In Arbeit' : 'Geplant') : 'Projekt'),
          h('button', { class: 'proj-goal' + (cur.data.goal ? '' : ' empty'), onclick: () => goalSheet(db.get(id)) }, h('span', {}, 'Fertig, wenn '), cur.data.goal || '…')),
        pr.total && pr.pct >= 1 && !cur.archived ? h('button', { class: 'btn small proj-done', onclick: () => closeSheet(db.get(id), () => go(parentHref(cur), { replace: true })) }, icon('archive', 15), 'Abschließen') : null,
        h('button', { class: 'st-btn st-' + st, title: 'Status', 'aria-label': 'Status: ' + STATUS[st].label, onclick: e => statusMenu(e.currentTarget, db.get(id)) }, icon(STATUS[st].icon, 14), h('span', {}, STATUS[st].label)),
        h('button', { class: 'prio-btn' + (cur.data.prio ? ' prio-' + cur.data.prio : ''), 'aria-label': 'Priorität', title: 'Priorität', onclick: e => prioMenu(e.currentTarget, db.get(id)) },
          cur.data.prio ? PRIO[cur.data.prio].short : icon('flag', 16)));
    } else projBar.replaceChildren();
    if (isProj) { if (!steps) { steps = stepsSection(id); stepsSlot.replaceChildren(steps.el); } else steps.refresh(); }
    else if (steps) { steps = null; stepsSlot.replaceChildren(); }
    links.refresh(); photos.refresh(); sources.refresh(isProj);
    if (mat?.busy() || cutsSec?.busy()) return;
    if (isProj && cur.data.showMaterials) { mat ||= materialsSection(id); mat.refresh(); } else mat = null;
    if (isProj && cur.data.showCuts) { cutsSec ||= cutsSection(id); cutsSec.refresh(); } else cutsSec = null;
    emojiBtn.className = `group-emoji g-${groupColor(cur)}`;
    emojiBtn.replaceChildren(glyph(cur, 24));
    title.sync(cur.title);
    const kids = db.children(id, { archived: db.isArchived(id) });
    const subs = kids.filter(k => k.type === 'group'), entries = kids.filter(k => k.type !== 'group' && !isStepsNote(k));
    const snap = flipSnapshot(content);
    fill(content, 
      subs.length ? h('section', { class: 'home-sec' }, h('h2', { class: 'section-label' }, subs.every(x => x.data?.project) ? 'Projekte' : 'Untergruppen'), h('div', { class: 'tiles' }, subs.map(tile))) : null,
      entries.length ? h('section', { class: 'home-sec' }, subs.length ? h('h2', { class: 'section-label' }, 'Einträge') : null, h('div', { class: 'rows' }, entries.map(rowWithSwipe))) : null,
      !kids.length && !isProj ? h('div', { class: 'empty-group' },
        h('p', {}, 'Hier ist noch nichts. Was soll rein?'),
        quickCreate(kindsFor(id), id)) : null,
      mat ? mat.el : null,
      cutsSec ? cutsSec.el : null,
      h('div', { class: 'group-actions' },
        !db.photos(id).length ? h('button', { class: 'add-sub', onclick: () => pickPhotos(id) }, icon('camera', 16), 'Fotos') : null,
        isProj && !cur.data.showMaterials ? h('button', { class: 'add-sub', onclick: () => db.update(id, x => { x.data.showMaterials = true; }) }, icon('coins', 16), 'Materialliste mit Kosten') : null,
        isProj && !cur.data.showCuts ? h('button', { class: 'add-sub', onclick: () => db.update(id, x => { x.data.showCuts = true; }) }, icon('ruler', 16), 'Zuschnittliste') : null,
        isProj && cur.data.showCuts && !(cur.data.cuts || []).length ? h('button', { class: 'add-sub', onclick: () => db.update(id, x => { x.data.showCuts = false; }) }, icon('x', 16), 'Zuschnitt ausblenden') : null,
        isProj && cur.data.showMaterials && !(cur.data.materials || []).length ? h('button', { class: 'add-sub', onclick: () => db.update(id, x => { x.data.showMaterials = false; }) }, icon('x', 16), 'Materialliste ausblenden') : null),
    );
    flipPlay(content, snap);
  }
  build();
  if (takeFocusFlag(id)) setTimeout(() => title.focus(), 380);
  return { el: pg.el, update: build, onLocal: debounce(build, 250) };
}

// ---------- search ----------
const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
function textOf(it) {
  const d = it.data || {};
  return [it.title, d.body, ...(d.points || []).map(p => p.text), ...(d.items || []).map(i => i.name), ...(d.cards || []).map(c => c.text)].filter(Boolean).join('\n');
}
function openSearch() {
  if (document.querySelector('.search-sheet')) return;
  const input = h('input', { class: 'search-input', placeholder: 'Suchen …', type: 'search', enterKeyHint: 'go', autocomplete: 'off' });
  const results = h('div', { class: 'search-results' });
  let sel = 0, hits = [];
  const index = db.all().map(it => ({ it, text: textOf(it), f: fold(displayTitle(it) + '\n' + textOf(it)) }));
  const draw = () => {
    const q = fold(input.value.trim());
    const terms = q.split(/\s+/).filter(Boolean);
    hits = !terms.length
      ? index.filter(x => x.it.type !== 'group').sort((a, b) => b.it.updated - a.it.updated).slice(0, 8)
      : index.filter(x => terms.every(t => x.f.includes(t)))
        .map(x => ({ ...x, score: (fold(displayTitle(x.it)).includes(terms[0]) ? 10 : 0) + (fold(displayTitle(x.it)).startsWith(terms[0]) ? 5 : 0) + x.it.updated / 1e13 }))
        .sort((a, b) => b.score - a.score).slice(0, 30);
    hits.forEach(x => { x.href = hrefFor(x.it); });
    const dishes = terms.length ? searchRecipes(terms).slice(0, 12).map(r => ({ r, href: '#/rezept/' + r.id })) : [];
    const dates = terms.length ? searchEntries(terms, fold).slice(0, 12).map(x => ({ ev: x.e, day: x.day, href: '#/kalender/' + x.day })) : [];
    const firstDate = hits.length, firstDish = firstDate + dates.length;
    hits = [...hits, ...dates, ...dishes];
    sel = Math.min(sel, Math.max(0, hits.length - 1));
    fill(results, 
      !terms.length && hits.length ? h('div', { class: 'section-label' }, 'Zuletzt') : null,
      ...hits.map((x, i) => {
        if (x.ev) return [i === firstDate ? h('div', { class: 'section-label' }, 'Kalender') : null,
          h('a', { class: 'search-hit' + (i === sel ? ' sel' : ''), href: x.href, onclick: () => s.close(), onpointermove: () => { if (sel !== i) { sel = i; mark(); } } },
            h('span', { class: `row-icon ${calColor(x.ev)}` }, icon(CAL_KINDS[x.ev.kind].icon, 16)),
            h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, highlight(x.ev.title, terms)), h('span', { class: 'row-sub' }, calWhen({ ...x.ev, date: x.day, end: x.ev.repeat ? x.day : x.ev.end }), x.ev.loc ? ' · ' + x.ev.loc : '')))];
        if (x.r) return [i === firstDish ? h('div', { class: 'section-label' }, 'Rezepte') : null,
          h('a', { class: 'search-hit' + (i === sel ? ' sel' : ''), href: x.href, onclick: () => s.close(), onpointermove: () => { if (sel !== i) { sel = i; mark(); } } },
            h('span', { class: 'row-icon' }, icon('pan', 16)),
            h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, highlight(x.r.title, terms)), h('span', { class: 'row-sub' }, x.r.category)))];
        const p = db.path(x.it.id).map(displayTitle).join(' / ');
        let snip = '';
        if (terms.length) {
          const line = x.text.split('\n').find(l => fold(l).includes(terms[0]) && l !== x.it.title);
          if (line) snip = line.trim().slice(0, 90);
        }
        return h('a', { class: 'search-hit' + (i === sel ? ' sel' : ''), href: hrefFor(x.it), onclick: () => s.close(), onpointermove: () => { if (sel !== i) { sel = i; mark(); } } },
          x.it.type === 'group' ? h('span', { class: `row-icon g-${groupColor(x.it)}` }, glyph(x.it, 16)) : h('span', { class: `row-icon t-${x.it.type}` }, icon(typeIcon(x.it), 16)),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, highlight(displayTitle(x.it), terms)), h('span', { class: 'row-sub' }, db.isArchived(x.it.id) ? h('span', { class: 'arch-tag' }, 'Archiv') : null, snip ? highlight(snip, terms) : p || preview(x.it))));
      }),
      terms.length && !hits.length ? h('div', { class: 'search-empty' }, h('div', {}, 'Nichts gefunden für ', h('b', {}, '„' + input.value.trim() + '“')), h('p', {}, 'Andere Schreibweise oder ein kürzeres Wort probieren.')) : null,
      !terms.length && !hits.length ? h('div', { class: 'search-empty' }, h('div', {}, 'Noch nichts zum Durchsuchen.'), h('p', {}, 'Notizen, Quickies und Listen tauchen hier auf.')) : null);
  };
  const mark = () => results.querySelectorAll('.search-hit').forEach((el, i) => el.classList.toggle('sel', i === sel));
  input.addEventListener('input', () => { sel = 0; draw(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(hits.length - 1, sel + 1); mark(); results.querySelector('.sel')?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); results.querySelector('.sel')?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' && hits[sel]) { e.preventDefault(); s.close(); go(hits[sel].href); }
  });
  const s = sheet(h('div', { class: 'search' }, h('div', { class: 'search-bar' }, icon('search', 20), input, h('button', { class: 'link-btn only-mobile', onclick: () => s.close() }, 'Fertig')), results), { cls: 'search-sheet' });
  draw();
  // focus inside the tap itself: iOS only raises the keyboard for a focus within the user's gesture
  input.focus({ preventScroll: true });
  setTimeout(() => { if (document.activeElement !== input) input.focus({ preventScroll: true }); }, 30);
}
function highlight(text, terms) {
  if (!terms.length) return text;
  const f = fold(text);
  const marks = [];
  terms.forEach(t => { let i = f.indexOf(t); if (i >= 0) marks.push([i, i + t.length]); });
  marks.sort((a, b) => a[0] - b[0]);
  const out = []; let pos = 0;
  marks.forEach(([a, b]) => { if (a < pos) return; out.push(text.slice(pos, a), h('mark', {}, text.slice(a, b))); pos = b; });
  out.push(text.slice(pos));
  return out;
}

// ---------- settings ----------
const ACCENTS = [['amber', 'Honig'], ['tomato', 'Tomate'], ['ocean', 'Ozean'], ['sage', 'Salbei'], ['plum', 'Pflaume'], ['ink', 'Tinte']];
const SIZES = [['m', 'Normal'], ['l', 'Größer'], ['xl', 'Groß'], ['xxl', 'Sehr groß']];
const THEMES = [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']];
const SECTIONS = { sync: 'Synchronisierung', remind: 'Erinnerungen', look: 'Darstellung', data: 'Daten', keys: 'Tastenkürzel' };
// The list says how things stand; each row opens its own page.
function settingsView(section) {
  if (section && SECTIONS[section]) return settingsPage(section);
  const pg = page({ back: tabBack(), title: 'Einstellungen', cls: 'settings-page' });
  const line = (id, ic, val) => h('a', { class: 'set-row', href: '#/settings/' + id }, h('span', { class: 'row-icon' }, icon(ic, 18)), h('span', { class: 'set-name' }, SECTIONS[id]), val, icon('chevron', 16, 'set-go'));
  const syncVal = h('span', { class: 'set-val' }), remindVal = h('span', { class: 'set-val' });
  const off = sync.onStatus(s => { syncVal.textContent = { off: 'Aus', error: 'Problem', offline: 'Offline', syncing: 'Läuft …' }[s.status] || 'An'; syncVal.classList.toggle('bad', s.status === 'error'); });
  reminders.pushStatus().then(st => { remindVal.textContent = st === 'on' ? 'An' : 'Aus'; });
  const theme = db.getMeta('theme', 'auto');
  pg.body.append(h('div', { class: 'settings' },
    h('h1', { class: 'large-title' }, 'Einstellungen'),
    h('div', { class: 'rows set-list' }, line('sync', 'sync', syncVal), line('remind', 'bell', remindVal)),
    h('div', { class: 'rows set-list' }, line('look', 'palette', h('span', { class: 'set-val' }, THEMES.find(t => t[0] === theme)?.[1])), line('data', 'download'), h('div', { class: 'only-desktop-row' }, line('keys', 'keyboard'))),
    h('div', { class: 'rows set-list' },
      h('button', { class: 'set-row', onclick: checkUpdate }, h('span', { class: 'row-icon' }, icon('restore', 18)), h('span', { class: 'set-name' }, 'Nach Update suchen'), h('span', { class: 'set-val' }, `Version ${APP_VERSION}`))),
    h('p', { class: 'about' }, h('a', { href: 'https://github.com/Zapzarapap/Hive', target: '_blank', rel: 'noopener' }, 'Quellcode'))));
  return { el: pg.el, destroy: off };
}
function settingsPage(section) {
  const pg = page({ back: { href: '#/settings', label: 'Einstellungen' }, title: SECTIONS[section], cls: 'settings-page' });
  const status = h('div', { class: 'sync-status' });
  const off = sync.onStatus(s => {
    const label = { off: 'Nicht verbunden. Alles bleibt auf diesem Gerät.', idle: 'Verbunden.', syncing: 'Synchronisiere …', ok: s.last ? 'Zuletzt synchronisiert um ' + new Date(s.last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : 'Synchronisiert.', error: 'Fehler: ' + (s.error || 'unbekannt'), offline: 'Offline. Änderungen werden später übertragen.' }[s.status];
    status.replaceChildren(h('span', { class: 'sync-dot s-' + s.status }), h('span', {}, label));
  });
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } };
  const codeIn = h('input', { class: 'field code-field', placeholder: 'xxxxx-xxxxx-xxxxx-…', autocapitalize: 'none', autocomplete: 'off', spellcheck: false, enterKeyHint: 'go', 'aria-label': 'Sync-Code' });
  const codeBtn = h('button', { class: 'btn', type: 'submit' }, 'Verbinden');
  const codeForm = h('form', { class: 'code-form', onsubmit: e => { e.preventDefault(); if (!codeIn.value.trim()) { codeIn.focus(); return; } busy(codeBtn, async () => {
    try {
      const r = await sync.connectWith(codeIn.value);
      toast(r.empty ? 'Verbunden. Unter diesem Code liegen noch keine Daten. Vertippt? Dann trennen und neu eingeben.' : 'Verbunden');
      codeIn.value = ''; drawSync(); drawRemind(); reminders.refresh();
    }
    catch (err) { toast(err.message); }
  }); } }, codeIn, codeBtn);
  const syncBody = h('div', { class: 'sync-body' });
  async function drawSync() {
    const c = sync.config(), on = !!(c.url && c.token);
    if (!on) {
      const newBtn = h('button', { class: 'btn primary', onclick: () => busy(newBtn, async () => {
        try { await sync.createCode(); toast('Neuer Code erzeugt'); drawSync(); drawRemind(); reminders.refresh(); } catch (err) { toast(err.message); }
      }) }, icon('plus', 18), 'Neuen Code erzeugen');
      fill(syncBody,
        h('p', { class: 'muted' }, 'Hält iPhone und Desktop auf demselben Stand. Verbunden wird nur über einen langen geheimen Code. Auf dem ersten Gerät erzeugst du ihn, auf allen weiteren gibst du ihn ein.'),
        h('div', { class: 'row-actions wrap' }, newBtn),
        h('label', { class: 'lbl' }, 'Vorhandenen Code eingeben', codeForm),
        h('p', { class: 'muted' }, 'Die Einträge dieses Geräts werden mit denen unter dem Code zusammengeführt, nichts geht verloren.'),
        status);
      return;
    }
    const code = await sync.myCode();
    const shown = h('p', { class: 'code-show' }, showCode(code));
    const disconnect = async () => {
      if (!await confirmSheet('Sync trennen? Alles bleibt auf diesem Gerät, und mit dem Code lässt es sich jederzeit wieder verbinden.', 'Trennen')) return;
      await reminders.disablePush().catch(() => {});
      sync.setConfig({ url: '', token: '' }); drawSync(); drawRemind();
    };
    fill(syncBody,
      status,
      h('div', { class: 'row-actions wrap' },
        h('button', { class: 'btn primary', onclick: () => sync.syncNow() }, icon('sync', 18), 'Jetzt synchronisieren'),
        h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(showCode(code)); toast('Code kopiert'); } catch { toast('Kopieren nicht möglich'); } } }, icon('copy', 18), 'Code kopieren'),
        h('button', { class: 'btn ghost danger-text', onclick: disconnect }, 'Trennen')),
      h('details', { class: 'sync-manual' }, h('summary', {}, 'Code anzeigen'), shown),
      h('p', { class: 'muted' }, 'Mit dem Code verbindest du weitere Geräte. Wer ihn kennt, kann alles lesen und ändern.'));
  }
  drawSync();

  // ---- reminders: push on this device, what is coming up, the iPhone widget ----
  const remindBody = h('div', { class: 'remind-body' });
  async function drawRemind() {
    const st = await reminders.pushStatus();
    const enable = h('button', { class: 'btn primary', onclick: () => busy(enable, async () => {
      try { await reminders.enablePush(); toast('Mitteilungen sind an'); drawRemind(); } catch (err) { toast(err.message); }
    }) }, icon('bell', 18), 'Mitteilungen erlauben');
    const test = h('button', { class: 'btn', onclick: () => busy(test, async () => {
      try { const r = await reminders.testPush(); toast(r.sent ? 'Testmitteilung ist unterwegs' : 'Kein Gerät hat die Mitteilung angenommen'); } catch (err) { toast(err.message); }
    }) }, 'Testmitteilung');
    const lines = {
      on: [h('p', { class: 'muted' }, 'Mitteilungen sind auf diesem Gerät an. Erinnerungen kommen auch, wenn Hive geschlossen ist.'),
        h('div', { class: 'row-actions wrap' }, test, h('button', { class: 'btn ghost', onclick: async () => { await reminders.disablePush(); toast('Mitteilungen auf diesem Gerät aus'); drawRemind(); } }, 'Ausschalten'))],
      off: [h('p', { class: 'muted' }, 'Jeder Quickie, jede Notiz, jeder Punkt und jeder Termin kann eine Erinnerung bekommen, über die Glocke. Damit sie als Mitteilung kommt, erlaubst du Mitteilungen einmal pro Gerät.'),
        h('div', { class: 'row-actions wrap' }, enable)],
      'no-sync': [h('p', { class: 'muted' }, 'Erinnerungen verschickt der Sync-Server, auch wenn Hive geschlossen ist. Richte dafür zuerst die Synchronisierung ein.'), h('div', { class: 'row-actions' }, h('a', { class: 'btn primary', href: '#/settings/sync' }, 'Synchronisierung einrichten'))],
      'needs-install': [h('p', { class: 'muted' }, 'Auf dem iPhone gibt es Mitteilungen nur, wenn Hive auf dem Home-Bildschirm liegt: in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“. Danach Hive von dort öffnen und hier Mitteilungen erlauben.')],
      denied: [h('p', { class: 'muted' }, 'Mitteilungen für Hive sind ausgeschaltet. Du kannst sie in den iOS-Einstellungen unter Mitteilungen > Hive wieder erlauben.')],
      unsupported: [h('p', { class: 'muted' }, 'Dieser Browser kann keine Mitteilungen empfangen. Die Erinnerungen kommen auf deinen anderen Geräten an.')],
    }[st];
    const next = reminders.upcoming().slice(0, 6);
    const list = next.length ? h('div', { class: 'remind-list' }, next.map(r => h('a', { class: 'remind-row' + (reminders.isDue(r) ? ' due' : ''), href: r.href || hrefFor(r.item) },
      h('span', { class: 'remind-at' }, reminders.whenText(r.at)), h('span', { class: 'remind-title' }, r.title)))) : null;
    const on = !!sync.config().token;
    const copy = h('button', { class: 'btn', onclick: () => busy(copy, async () => {
      try { await navigator.clipboard.writeText(await reminders.widgetScript()); toast('Skript kopiert'); } catch (err) { toast(err.message || 'Kopieren nicht möglich'); }
    }) }, icon('copy', 18), 'Skript kopieren');
    fill(remindBody, lines,
      list ? [h('div', { class: 'lbl' }, 'Als Nächstes'), list] : null,
      on ? h('details', { class: 'sync-manual widget-help' }, h('summary', {}, 'Widget fürs iPhone'),
        h('ol', { class: 'steps-help' },
          h('li', {}, 'Die kostenlose App „Scriptable“ aus dem App Store laden.'),
          h('li', {}, 'Hier das Skript kopieren. In Scriptable oben rechts auf Plus tippen, einfügen und oben den Namen „Hive“ geben.'),
          h('li', {}, 'Auf dem Home-Bildschirm lange drücken, Plus, „Scriptable“ wählen, Widget-Größe aussuchen und hinzufügen.'),
          h('li', {}, 'Das Widget lange drücken, „Widget bearbeiten“ und bei Script „Hive“ wählen.')),
        h('div', { class: 'row-actions wrap' }, copy),
        h('p', { class: 'muted' }, 'Das Widget zeigt deine nächsten Erinnerungen und frischt sich etwa alle 15 Minuten auf. Das Skript enthält deinen Sync-Code, gib es also nicht weiter.')) : null);
  }
  drawRemind();

  const themeSeg = h('div', { class: 'seg wide' }, [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([v, l]) =>
    h('button', { 'aria-selected': db.getMeta('theme', 'auto') === v, onclick: e => { db.setMeta('theme', v); applyTheme(); themeSeg.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b === e.currentTarget)); } }, l)), h('span', { class: 'seg-thumb' }));
  const sizeSeg = h('div', { class: 'seg wide size-seg' }, SIZES.map(([v, l]) =>
    h('button', { 'aria-selected': db.getMeta('textsize', 'm') === v, onclick: e => { db.setMeta('textsize', v); applyTheme(); sizeSeg.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b === e.currentTarget)); } }, l)));
  const accents = h('div', { class: 'accents' }, ACCENTS.map(([v, l]) =>
    h('button', { class: 'accent-sw a-' + v + (db.getMeta('accent', 'amber') === v ? ' on' : ''), title: l, 'aria-label': l, onclick: e => { db.setMeta('accent', v); applyTheme(); accents.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.currentTarget)); } })));

  const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const data = JSON.parse(await f.text()); const n = db.importAll(data.items || data); toast(`${n} ${n === 1 ? 'Eintrag' : 'Einträge'} importiert`); } catch { toast('Datei konnte nicht gelesen werden'); }
  } });

  pg.body.append(h('div', { class: 'settings' },
    h('h1', { class: 'large-title' }, SECTIONS[section]),
    {
    sync: () => card([syncBody]),
    remind: () => card([remindBody]),
    look: () => card([h('div', { class: 'lbl' }, 'Erscheinungsbild'), themeSeg, h('div', { class: 'lbl' }, 'Schriftgröße'), sizeSeg, h('div', { class: 'lbl' }, 'Akzentfarbe'), accents]),
    data: () => card([
      h('p', { class: 'muted' }, 'Als Backup oder lesbares Markdown exportieren.'),
      h('div', { class: 'row-actions wrap' },
        h('button', { class: 'btn', onclick: () => download(`hive-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'hive', version: 1, items: db.exportAll() }, null, 1), 'application/json') }, icon('download', 18), 'Backup (JSON)'),
        h('button', { class: 'btn', onclick: () => download(`hive-${new Date().toISOString().slice(0, 10)}.md`, db.children(null).map(i => toMarkdown(i)).join('\n---\n\n'), 'text/markdown') }, icon('download', 18), 'Markdown'),
        h('button', { class: 'btn', onclick: () => fileIn.click() }, icon('upload', 18), 'Backup laden'), fileIn,
        h('button', { class: 'btn', onclick: pixelhabitsImport }, icon('habit', 18), 'Aus Pixelhabits')),
      seedItems().length ? h('button', { class: 'btn ghost', onclick: () => { clearSeeds(); go('#/'); } }, icon('trash', 18), 'Beispielinhalte entfernen')
        : h('button', { class: 'btn ghost', onclick: () => { seedExamples(); toast('Beispiele angelegt'); go('#/'); } }, icon('template', 18), 'Beispielinhalte anlegen')]),
    keys: () => card([h('div', { class: 'keys' },
      [['Strg K', 'Suchen & springen'], ['N', 'Neu anlegen'], ['← / →', 'Kalender: Woche oder Monat wechseln'], ['W / M / H', 'Kalender: Woche, Monat, heute'], ['Tab / ⇧Tab', 'Punkt ein-/ausrücken'], ['Alt ↑ / ↓', 'Punkt verschieben'], ['Strg ↵', 'Punkt abhaken'], ['Esc', 'Schließen / zurück']].map(([k, d]) => h('div', { class: 'key-row' }, h('kbd', {}, k), h('span', {}, d))))]),
    }[section]()));
  return { el: pg.el, destroy: off };
}
function card(kids) { return h('section', { class: 'set-card' }, kids); }

// ---------- keyboard ----------
addEventListener('keydown', e => {
  const typing = e.target.closest?.('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]');
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }
  if (e.key === 'Escape') {
    if (closeTopOverlay()) return;
    if (typing) { e.target.blur(); return; }
    const r = parse();
    // same way back as the back button and the edge swipe, so history doesn't loop
    if (r.name !== 'home' && r.name !== 'shared' && !TABS.some(t => t.match(r))) goBack(upHref(r));
    return;
  }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'n' && !document.querySelector('.overlay')) { e.preventDefault(); newHere(); }
  if (e.key === '/') { e.preventDefault(); openSearch(); }
});

// ---------- boot ----------
// quickies and notes sort themselves (the open note is left alone)
const tidy = () => { normalize(); const r = parse(); classify({ skip: r.name === 'i' ? r.id : null }); };
const normalizeSoon = debounce(tidy, 1500);
async function boot() {
  await db.open();
  tidy();
  applyTheme();
  db.subscribe(e => {
    const r = parse();
    if (e.source === 'remote') {
      if ((r.name === 'g' || r.name === 'i') && r.id && !db.get(r.id)) { go(upHref(r), { replace: true }); return; }
      normalizeSoon();
      current?.view.update?.(e);
      current?.view.status?.();
      renderSidebar();
    } else {
      current?.view.onLocal?.(e);
      current?.view.status?.();
      renderSidebarSoon();
    }
  });
  installLinkComplete();
  recipes.init();
  recipes.subscribe(source => {
    const r = parse();
    if (r.name === 'rezept' && !recipes.get(r.id)) { go('#/rezepte', { replace: true }); return; }
    current?.view.recipes?.(source);
    if (source === 'remote') renderSidebar(); else renderSidebarSoon();
  });
  render();
  sync.init();
  reminders.refresh();
  document.documentElement.classList.add('ready');
  // a tapped reminder opens its entry (the service worker sends where to go)
  navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.open) go(e.data.open); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state !== 'activated' || !hadController) return;
          // Reload straight away while the app is hidden or was just opened, so a new build never waits for a second launch.
          if (document.hidden || performance.now() < 8000) location.reload();
          else toast('Neue Version verfügbar', { label: 'Neu laden', run: () => location.reload() });
        });
      });
    }).catch(() => {});
  }
}
boot();
