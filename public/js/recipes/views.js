// The Rezepte tab: the collection, one recipe, the editor and "Teilen & Daten".
import { h, icon, fill, sheet, toast, menu, confirmSheet, haptic, autogrow, download, debounce, emptyState, checkMark, flipSnapshot, flipPlay } from '../ui.js';
import { page, iconBtn, go } from '../shell.js';
import * as store from './store.js';
import { shoppingSheet } from './shopping.js';

const RB = store.RB;
const byTitle = (a, b) => a.title.localeCompare(b.title, 'de');
const lines = s => (s || '').split('\n').map(x => x.trim()).filter(Boolean);
const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
export const portionLabel = s => /^\d+$/.test(s) ? `${s} ${s === '1' ? 'Portion' : 'Portionen'}` : s;
const effortDots = e => e ? h('span', { class: 'effort', 'aria-label': `Aufwand ${e} von 5`, title: `Aufwand ${e} von 5` }, [1, 2, 3, 4, 5].map(i => h('i', { class: i <= +e ? 'on' : '' }))) : null;
const groupsInUse = list => [...RB.GROUPS.map(g => g[0]), RB.OTHER].filter(g => list.some(r => RB.groupOf(r.category) === g));
const categories = list => [...new Set(list.map(r => r.category))].sort(RB.compareCategories);

// the list's filters survive leaving the tab
const ui = { group: '', query: '', picked: new Set() };
// checked lines and chosen portions per recipe, for this session
const session = {};

// ---------- collection ----------
export function recipesView(rootActions = [], kitchenSeg = null) {
  const shareBtn = iconBtn('share', 'Teilen & Daten', () => go('#/rezeptdaten'));
  const newBtn = iconBtn('plus', 'Neues Rezept', () => go('#/rezeptform/neu'), 'only-desktop');
  const pg = page({ title: 'Küche', actions: [shareBtn, ...rootActions, newBtn], cls: 'area-page recipes-page', tab: true });
  const sub = h('p', { class: 'rc-sub' });
  const input = h('input', { class: 'rc-search-input', type: 'search', placeholder: 'Rezept, Zutat oder Tag', value: ui.query, enterKeyHint: 'search', autocomplete: 'off', 'aria-label': 'Rezepte durchsuchen' });
  input.addEventListener('input', debounce(() => { ui.query = input.value; drawList(); }, 120));
  input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
  const filterRow = h('div', { class: 'rc-groups', role: 'group', 'aria-label': 'Kategorien' });
  const list = h('div', { class: 'rc-list' });
  const top = h('div', { class: 'rc-top' });
  const fab = h('button', { class: 'fab', 'aria-label': 'Neues Rezept', onclick: () => go('#/rezeptform/neu') }, icon('plus', 26));
  pg.body.append(h('div', { class: 'group-wrap' },
    h('div', { class: 'area-head' }, h('span', { class: 'area-ic big' }, icon('pan', 24)), h('div', {}, h('h1', { class: 'large-title' }, 'Küche'))),
    kitchenSeg, sub, top, list));
  pg.el.append(fab);
  const offStatus = store.onStatus(drawSub);

  function drawSub() {
    const n = store.all().length, st = store.status;
    const shared = !!store.config().code;
    fill(sub, n ? `${n} ${n === 1 ? 'Rezept' : 'Rezepte'}` : 'Noch leer',
      shared ? [' · ', h('a', { class: 'rc-shared', href: '#/rezeptdaten' }, h('span', { class: 'sync-dot s-' + st.state }), { error: 'Sync-Problem', offline: 'Offline' }[st.state] || 'Geteilt')] : null);
  }

  function build() {
    drawSub();
    const all = store.all();
    if (!all.length) {
      fill(top);
      fill(list, h('div', { class: 'rc-empty' },
        emptyState({ icon: 'pan', title: 'Noch keine Rezepte', text: store.config().code ? 'Sobald unter eurem Code Rezepte liegen, tauchen sie hier auf.' : 'Hast du schon eine Sammlung in der Rezepte-App? Dann verbinde sie mit eurem Code, und alles ist hier.' }),
        h('div', { class: 'row-actions wrap center' },
          store.config().code ? null : h('a', { class: 'btn primary', href: '#/rezeptdaten' }, icon('link', 18), 'Mit Code verbinden'),
          h('a', { class: 'btn', href: '#/rezeptform/neu' }, icon('plus', 18), 'Rezept anlegen'),
          h('a', { class: 'btn ghost', href: '#/entdecken/base' }, icon('dice', 18), 'Entdecken'))));
      return;
    }
    if (!top.firstChild) fill(top,
      h('label', { class: 'rc-search' }, icon('search', 18), input),
      filterRow,
      h('a', { class: 'rc-discover', href: '#/entdecken/base' },
        h('span', { class: 'area-ic' }, icon('dice', 20)),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, 'Entdecken'), h('span', { class: 'row-sub' }, 'Neues Gericht zusammenklicken oder würfeln')),
        icon('chevron', 16, 'rc-go')));
    drawList();
  }

  function drawList() {
    const all = store.all();
    const groups = groupsInUse(all);
    if (ui.group && !groups.includes(ui.group)) ui.group = '';
    const inGroup = all.filter(r => !ui.group || RB.groupOf(r.category) === ui.group);
    const present = new Set(inGroup.flatMap(r => RB.tagList(r.tags)));
    ui.picked.forEach(t => present.has(t) || ui.picked.delete(t));
    const terms = fold(ui.query).split(/\s+/).filter(Boolean);
    const hits = inGroup.filter(r => {
      const t = RB.tagList(r.tags);
      if (![...ui.picked].every(x => t.includes(x))) return false;
      const hay = fold([r.title, r.category, r.tags, r.ingredients].join(' '));
      return terms.every(x => hay.includes(x));
    }).sort(byTitle);
    const offered = RB.tagList([...ui.picked, ...hits.flatMap(r => RB.tagList(r.tags))]);

    const chip = (label, n, on, run) => h('button', { class: 'chip rc-chip', 'aria-pressed': on, onclick: run }, label, n != null ? h('small', {}, n) : null);
    fill(filterRow,
      chip('Alle', all.length, !ui.group, () => { ui.group = ''; drawList(); }),
      groups.map(g => chip(g, all.filter(r => RB.groupOf(r.category) === g).length, ui.group === g, () => { ui.group = ui.group === g ? '' : g; drawList(); })),
      offered.length || ui.picked.size ? h('button', { class: 'chip rc-chip rc-filter' + (ui.picked.size ? ' on' : ''), 'aria-pressed': ui.picked.size > 0, onclick: () => tagSheet(offered, drawList) },
        icon('tag', 14), ui.picked.size ? [...ui.picked].join(', ') : 'Filtern') : null);

    const snap = flipSnapshot(list);
    const row = r => h('a', { class: 'rc-row', href: '#/rezept/' + r.id, 'data-key': r.id },
      h('span', { class: 'row-main' },
        h('span', { class: 'row-title' }, r.title),
        h('span', { class: 'row-sub' }, [r.time, r.servings && portionLabel(r.servings)].filter(Boolean).join(' · '), effortDots(r.effort)),
        r.tags ? h('span', { class: 'rc-tagline' }, RB.tagList(r.tags).join(' · ')) : null),
      icon('chevron', 16, 'rc-go'));
    fill(list,
      (ui.picked.size || terms.length) && hits.length ? h('p', { class: 'rc-count' }, `${hits.length} ${hits.length === 1 ? 'Treffer' : 'Treffer'}`) : null,
      hits.length ? groups.map(g => {
        const inside = hits.filter(r => RB.groupOf(r.category) === g);
        if (!inside.length) return null;
        return h('section', { class: 'home-sec rc-sec', 'data-key': 'g-' + g },
          ui.group ? null : h('h2', { class: 'rc-group' }, g),
          categories(inside).map(c => {
            const rs = inside.filter(r => r.category === c);
            return [c === g ? null : h('h3', { class: 'section-label' }, c, h('span', { class: 'rc-n' }, rs.length)), h('div', { class: 'rows' }, rs.map(row))];
          }));
      }) : h('div', { class: 'rc-none' }, h('p', {}, 'Nichts gefunden.'), ui.picked.size ? h('button', { class: 'link-btn', onclick: () => { ui.picked.clear(); drawList(); } }, 'Filter zurücksetzen') : null));
    flipPlay(list, snap);
  }

  build();
  if (!store.status.last || Date.now() - store.status.last > 60e3) store.syncNow();
  return { el: pg.el, recipes: build, destroy: offStatus };
}

function tagSheet(offered, after) {
  const rank = t => { const i = RB.TAGS.indexOf(t); return i < 0 ? RB.TAGS.length : i; };
  const body = h('div', { class: 'rc-tags-sheet' });
  const draw = () => {
    const tags = [...new Set([...offered, ...ui.picked])].sort((x, y) => rank(x) - rank(y) || x.localeCompare(y, 'de'));
    fill(body, RB.TAG_GROUPS.map(([name, own], i) => {
      const here = tags.filter(t => own.includes(t) || (i === RB.TAG_GROUPS.length - 1 && !RB.TAGS.includes(t)));
      return here.length ? h('section', { class: 'rc-tag-group' }, h('div', { class: 'lbl' }, name), h('div', { class: 'chip-wrap' }, here.map(t =>
        h('button', { class: 'chip rc-chip', 'aria-pressed': ui.picked.has(t), onclick: () => { ui.picked.has(t) ? ui.picked.delete(t) : ui.picked.add(t); haptic(5); draw(); after(); } }, t)))) : null;
    }), h('div', { class: 'row-actions' },
      ui.picked.size ? h('button', { class: 'btn ghost', onclick: () => { ui.picked.clear(); draw(); after(); } }, 'Zurücksetzen') : null,
      h('button', { class: 'btn primary wide', onclick: () => s.close() }, 'Fertig')));
  };
  draw();
  const s = sheet(body, { title: 'Filtern', cls: 'small' });
}

// ---------- one recipe ----------
// numbered list with tap-to-check lines; "### Name" or "Name:" starts a sub-heading
function checkList(text, kind, st, factor = 1) {
  const out = [];
  let n = 0, cur = null;
  lines(text).forEach((l, i) => {
    const g = RB.groupName(l);
    if (g !== null) { cur = null; n = 0; out.push(h('h3', { class: 'rc-subhead' }, g)); return; }
    if (!cur) { cur = h('div', { class: 'rc-card rc-lines ' + kind }); out.push(cur); }
    const key = kind[0] + i;
    const sub = kind === 'steps' && l.startsWith('- ');
    const text = sub ? l.slice(2) : kind === 'ing' ? RB.scaleLine(l, factor) : l;
    const el = h('button', { class: 'rc-line' + (sub ? ' sub' : '') + (st.done.has(key) ? ' done' : ''), onclick: () => {
      const on = !st.done.has(key); on ? st.done.add(key) : st.done.delete(key);
      el.classList.toggle('done', on); el.setAttribute('aria-pressed', on); if (on) haptic(6);
    }, 'aria-pressed': st.done.has(key) },
      kind === 'ing' ? h('span', { class: 'check round' }, checkMark()) : h('span', { class: 'rc-num' }, sub ? '' : ++n),
      h('span', { class: 'rc-text' }, text));
    cur.append(el);
  });
  return out;
}
// sections of an ingredient text, scaled: [[heading, [lines]]]
export function ingredientGroups(text, factor = 1) {
  const out = [['', []]];
  for (const l of lines(text)) {
    const g = RB.groupName(l);
    if (g !== null) out.push([g, []]); else out[out.length - 1][1].push(RB.scaleLine(l, factor));
  }
  return out.filter(x => x[1].length);
}

let wake = null;
async function keepAwake(on) {
  try {
    if (on && !document.hidden && (!wake || wake.released) && navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
    else if (!on && wake) { await wake.release(); wake = null; }
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && /^#\/(rezept|entdecken)\//.test(location.hash)) keepAwake(true); });

export function recipeView(id) {
  if (!store.get(id)) return null;
  const st = session[id] ||= { done: new Set(), portions: null };
  const edit = iconBtn('rename', 'Bearbeiten', () => go('#/rezeptform/' + id));
  const more = iconBtn('more', 'Mehr', e => {
    const r = store.get(id);
    menu(e.currentTarget, [
      { icon: 'cart', label: 'Auf die Einkaufsliste', run: toList },
      '-',
      { icon: 'download', label: 'Als Markdown', run: () => exportFile('md', [r]) },
      { icon: 'download', label: 'Als JSON', run: () => exportFile('json', [r]) },
      { icon: 'printer', label: 'Drucken / PDF', run: () => printRecipes([r]) },
      '-',
      { icon: 'trash', label: 'Löschen', danger: true, run: async () => {
        if (!await confirmSheet(`„${r.title}“ löschen? Es verschwindet auch auf allen Geräten, die die Sammlung teilen.`)) return;
        store.remove(id); go('#/rezepte', { replace: true }); toast('Rezept gelöscht', { label: 'Rückgängig', run: () => store.put({ ...r, updatedAt: Date.now() }) });
      } },
    ]);
  });
  const pg = page({ back: { href: '#/rezepte', label: 'Rezepte' }, title: '', actions: [edit, more], cls: 'recipe-page' });
  const body = h('div', { class: 'rc-detail' });
  pg.body.append(body);

  function base(r) { return /^\d+$/.test(r.servings) && +r.servings > 0 ? +r.servings : null; }
  function toList() {
    const r = store.get(id); if (!r) return;
    const b = base(r), now = b ? st.portions || b : null;
    shoppingSheet(ingredientGroups(r.ingredients, b ? now / b : 1), r.title);
  }
  function build() {
    const r = store.get(id);
    if (!r) return;
    pg.setTitle(r.title);
    const b = base(r), now = b ? st.portions || b : null;
    const step = d => { st.portions = Math.max(1, now + d); haptic(5); build(); };
    fill(body,
      h('div', { class: 'eyebrow' }, r.category),
      h('h1', { class: 'large-title' }, r.title),
      h('div', { class: 'rc-meta' },
        r.time ? h('span', {}, icon('clock', 15), r.time) : null,
        !b && r.servings ? h('span', {}, icon('users', 15), r.servings) : null,
        r.effort ? h('span', {}, 'Aufwand', effortDots(r.effort)) : null),
      r.tags ? h('div', { class: 'rc-tags' }, RB.tagList(r.tags).map(t => h('span', { class: 'rc-tag' }, t))) : null,
      r.hint ? h('div', { class: 'rc-hint' }, icon('flag', 17), h('p', {}, h('b', {}, 'Wichtig: '), r.hint)) : null,
      r.ingredients ? h('div', { class: 'rc-actions' },
        b ? h('div', { class: 'stepper', role: 'group', 'aria-label': 'Portionen' },
          h('button', { 'aria-label': 'Weniger Portionen', disabled: now <= 1, onclick: () => step(-1) }, icon('minus', 18)),
          h('span', { class: 'stepper-val' }, h('b', {}, now), now === 1 ? ' Portion' : ' Portionen'),
          h('button', { 'aria-label': 'Mehr Portionen', onclick: () => step(1) }, icon('plus', 18))) : null,
        h('button', { class: 'btn rc-shop', onclick: toList }, icon('cart', 18), 'Auf die Liste')) : null,
      r.ingredients ? h('section', { class: 'rc-sec' }, h('h2', { class: 'rc-h2' }, 'Zutaten'), checkList(r.ingredients, 'ing', st, b ? now / b : 1)) : null,
      r.steps ? h('section', { class: 'rc-sec' }, h('h2', { class: 'rc-h2' }, 'Zubereitung'), checkList(r.steps, 'steps', st)) : null,
      r.notes ? h('section', { class: 'rc-sec' }, h('h2', { class: 'rc-h2' }, 'Notizen'), h('div', { class: 'rc-card rc-notes' }, r.notes)) : null);
  }
  build();
  keepAwake(true);
  return { el: pg.el, recipes: build, destroy: () => keepAwake(false) };
}

// ---------- editor ----------
// Unsaved input is kept as a draft per recipe (also across a reload), so
// leaving the form by back, swipe or tab never loses or blocks anything.
const DRAFTS = 'hive-rezept-entwurf';
const drafts = () => { try { return JSON.parse(localStorage.getItem(DRAFTS) || '{}'); } catch { return {}; } };
function setDraft(key, v) { const d = drafts(); if (v) d[key] = v; else delete d[key]; try { localStorage.setItem(DRAFTS, JSON.stringify(d)); } catch {} }
export function openDraft(d) { setDraft('neu', d); go('#/rezeptform/neu'); }

export function recipeForm(id) {
  const r = id && id !== 'neu' ? store.get(id) : null;
  if (id && id !== 'neu' && !r) return null;
  const key = r ? r.id : 'neu';
  const draft = drafts()[key];
  const v = draft || r || { title: '', category: '', servings: '', time: '', effort: '', hint: '', tags: '', ingredients: '', steps: '', notes: '' };
  let dirty = !!draft;
  const back = r ? { href: '#/rezept/' + r.id, label: r.title } : { href: '#/rezepte', label: 'Rezepte' };
  const saveBtn = h('button', { class: 'btn primary small', onclick: () => submit() }, 'Sichern');
  const pg = page({ back, title: r ? 'Bearbeiten' : 'Neues Rezept', actions: [saveBtn], cls: 'recipe-form-page' });
  const keep = debounce(() => { if (dirty) setDraft(key, values()); }, 300);
  const mark = () => { dirty = true; keep(); };
  const field = (name, label, attrs = {}) => {
    const el = h('input', { class: 'field', name, value: v[name] || '', autocomplete: 'off', ...attrs, oninput: mark });
    return [el, h('label', { class: 'lbl' }, label, el)];
  };
  const area = (name, label, hint, rows) => {
    const el = autogrow(h('textarea', { class: 'field multi', name, rows, value: v[name] || '', oninput: mark, spellcheck: true }));
    return [el, h('label', { class: 'lbl' }, h('span', {}, label, hint ? h('small', {}, hint) : null), el)];
  };
  const [title, titleL] = field('title', 'Titel', { placeholder: 'z. B. Pfannkuchen', enterKeyHint: 'next' });
  const custom = categories(store.all()).filter(c => RB.groupOf(c) === RB.OTHER);
  const cat = h('select', { class: 'field', name: 'category', onchange: mark },
    h('option', { value: '' }, 'Bitte wählen'),
    [...RB.GROUPS, ...(custom.length ? [[RB.OTHER, custom]] : [])].map(([g, subs]) => h('optgroup', { label: g }, subs.map(c => h('option', { value: c, selected: c === v.category }, c)))));
  const [tags, tagsL] = field('tags', 'Tags', { placeholder: 'z. B. Reis, Hähnchen' });
  const suggest = h('div', { class: 'chip-wrap rc-suggest' });
  const drawSuggest = () => {
    const on = RB.tagList(tags.value);
    fill(suggest, RB.tagList([...RB.TAGS, ...store.all().flatMap(x => RB.tagList(x.tags))]).map(t => h('button', { type: 'button', class: 'chip rc-chip', 'aria-pressed': on.includes(t), onclick: () => {
      const cur = RB.tagList(tags.value);
      tags.value = (cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t]).join(', ');
      mark(); drawSuggest();
    } }, t)));
  };
  tags.addEventListener('input', drawSuggest);
  drawSuggest();
  const [servings, servingsL] = field('servings', 'Portionen', { placeholder: '4', inputMode: 'text' });
  const [time, timeL] = field('time', 'Zeit', { placeholder: '30 Min.' });
  let effort = v.effort || '';
  const effortSeg = h('div', { class: 'seg wide' });
  const drawEffort = () => fill(effortSeg, ['', '1', '2', '3', '4', '5'].map(e => h('button', { type: 'button', 'aria-selected': effort === e, onclick: () => { effort = e; mark(); drawEffort(); } }, e || '–')));
  drawEffort();
  const [hint, hintL] = field('hint', 'Wichtiger Hinweis', { placeholder: 'Optional' });
  const [ing, ingL] = area('ingredients', 'Zutaten', 'Eine pro Zeile, Menge vorne. Zwischenüberschrift mit „### Sauce“', 6);
  const [steps, stepsL] = area('steps', 'Zubereitung', 'Ein Schritt pro Zeile. Unterschritt mit „- “ am Anfang', 6);
  const [notes, notesL] = area('notes', 'Notizen', '', 2);

  const draftBar = draft ? h('div', { class: 'rc-draft' }, icon('rename', 16), h('span', {}, 'Ungesicherter Entwurf'),
    h('button', { type: 'button', class: 'link-btn', onclick: () => { dirty = false; setDraft(key, null); go(back.href, { replace: true }); toast('Entwurf verworfen'); } }, 'Verwerfen')) : null;
  pg.body.append(h('form', { class: 'rc-form', onsubmit: e => { e.preventDefault(); submit(); } },
    h('h1', { class: 'large-title' }, r ? 'Rezept bearbeiten' : 'Neues Rezept'),
    draftBar,
    h('div', { class: 'set-card' }, titleL, h('label', { class: 'lbl' }, 'Kategorie', cat), tagsL, suggest),
    h('div', { class: 'set-card' }, h('div', { class: 'two' }, servingsL, timeL), h('div', { class: 'lbl' }, 'Aufwand'), effortSeg, hintL),
    h('div', { class: 'set-card' }, ingL, stepsL, notesL),
    r ? h('button', { type: 'button', class: 'btn ghost danger-text rc-delete', onclick: async () => {
      if (!await confirmSheet(`„${r.title}“ löschen? Es verschwindet auch auf allen Geräten, die die Sammlung teilen.`)) return;
      dirty = false; setDraft(key, null); store.remove(r.id); go('#/rezepte', { replace: true });
      toast('Rezept gelöscht', { label: 'Rückgängig', run: () => store.put({ ...r, updatedAt: Date.now() }) });
    } }, icon('trash', 18), 'Rezept löschen') : null));

  function values() {
    return { title: title.value, category: cat.value, tags: tags.value, servings: servings.value, time: time.value, effort, hint: hint.value, ingredients: ing.value, steps: steps.value, notes: notes.value };
  }
  function submit() {
    if (!title.value.trim()) { toast('Bitte einen Titel eingeben'); title.focus(); return; }
    if (!cat.value) { toast('Bitte eine Kategorie wählen'); cat.focus(); return; }
    const next = RB.normalize({ ...values(), id: r?.id, updatedAt: Date.now() });
    store.put(next);
    dirty = false; setDraft(key, null); delete session[next.id];
    haptic(8);
    go('#/rezept/' + next.id, { replace: true });
  }
  if (!r && !draft) setTimeout(() => title.focus(), 380);
  return { el: pg.el, destroy: () => {
    if (!dirty) return;
    keep.flush();
    toast('Nicht gesichert. Der Entwurf bleibt erhalten', { label: 'Öffnen', run: () => go('#/rezeptform/' + key) });
  } };
}

// ---------- export & print ----------
function exportFile(format, list) {
  if (!list.length) return toast('Noch keine Rezepte');
  const slug = list.length === 1 ? (list[0].title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'Rezept') : 'Rezeptsammlung-' + new Date().toLocaleDateString('sv-SE');
  if (format === 'md') download(slug + '.md', RB.toMarkdown(list), 'text/markdown;charset=utf-8');
  else download(slug + '.json', RB.toJSON(list), 'application/json');
}
function printRecipes(list) {
  const doc = h('div', { id: 'print' }, list.map(r => h('article', {},
    h('h1', {}, r.title),
    h('p', { class: 'muted' }, [r.category, r.time, r.servings && portionLabel(r.servings), r.effort && `Aufwand ${r.effort} von 5`].filter(Boolean).join(' · ')),
    r.hint ? h('p', {}, h('b', {}, 'Wichtig: '), r.hint) : null,
    r.ingredients ? [h('h2', {}, 'Zutaten'), ingredientGroups(r.ingredients).map(([g, ls]) => [g ? h('h3', {}, g) : null, h('ul', {}, ls.map(l => h('li', {}, l)))])] : null,
    r.steps ? [h('h2', {}, 'Zubereitung'), printSteps(r.steps)] : null,
    r.notes ? [h('h2', {}, 'Notizen'), h('p', { class: 'pre' }, r.notes)] : null)));
  document.getElementById('print')?.remove();
  document.body.append(doc);
  const done = () => { doc.remove(); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  print();
}
function printSteps(text) {
  const out = []; let ol = null;
  for (const l of lines(text)) {
    const g = RB.groupName(l);
    if (g !== null) { ol = null; out.push(h('h3', {}, g)); continue; }
    if (!ol) { ol = h('ol'); out.push(ol); }
    if (l.startsWith('- ') && ol.lastChild) { let sub = ol.lastChild.querySelector('ul'); if (!sub) ol.lastChild.append(sub = h('ul')); sub.append(h('li', {}, l.slice(2))); }
    else ol.append(h('li', {}, l));
  }
  return out;
}

// ---------- Teilen & Daten ----------
export function recipeDataView() {
  const pg = page({ back: { href: '#/rezepte', label: 'Rezepte' }, title: 'Teilen & Daten', cls: 'settings-page' });
  const syncBody = h('div', { class: 'sync-body' });
  const status = h('div', { class: 'sync-status' });
  const off = store.onStatus(s => {
    const label = { off: 'Nicht verbunden. Die Rezepte liegen nur auf diesem Gerät.', idle: 'Verbunden.', syncing: 'Synchronisiere …', ok: s.last ? 'Zuletzt synchronisiert um ' + new Date(s.last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : 'Synchronisiert.', error: 'Fehler: ' + (s.error || 'unbekannt'), offline: 'Offline. Änderungen werden später übertragen.' }[s.state];
    status.replaceChildren(h('span', { class: 'sync-dot s-' + s.state }), h('span', {}, label));
  });
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } };

  function drawSync() {
    const code = store.config().code;
    if (!code) {
      const codeIn = h('input', { class: 'field code-field', placeholder: 'xxxxx-xxxxx-xxxxx-…', autocapitalize: 'none', autocomplete: 'off', spellcheck: false, enterKeyHint: 'go', 'aria-label': 'Rezepte-Code' });
      const join = async value => {
        try {
          const r = await store.connect(value);
          toast(r.empty ? 'Verbunden. Unter diesem Code liegen noch keine Rezepte. Vertippt? Dann trennen und neu eingeben.' : 'Verbunden');
          drawSync();
        } catch (e) { toast(e.message); }
      };
      const joinBtn = h('button', { class: 'btn', type: 'submit' }, 'Verbinden');
      const newBtn = h('button', { class: 'btn primary', onclick: () => busy(newBtn, async () => { await store.createCode(); toast('Neuer Code erzeugt'); drawSync(); }) }, icon('plus', 18), 'Neuen Code erzeugen');
      const fromApp = store.rezepteAppCode();
      fill(syncBody,
        h('p', { class: 'muted' }, 'Die Rezepte haben einen eigenen Code, getrennt vom Sync deiner Notizen und Projekte. Wer ihn hat, sieht und bearbeitet nur die Rezepte. Es ist derselbe Code wie in der Rezepte-App, beide Apps bleiben auf demselben Stand.'),
        fromApp ? h('button', { class: 'btn primary', onclick: e => busy(e.currentTarget, () => join(fromApp)) }, icon('link', 18), 'Code aus der Rezepte-App übernehmen') : null,
        h('label', { class: 'lbl' }, 'Vorhandenen Code eingeben', h('form', { class: 'code-form', onsubmit: e => { e.preventDefault(); if (!codeIn.value.trim()) { codeIn.focus(); return; } busy(joinBtn, () => join(codeIn.value)); } }, codeIn, joinBtn)),
        h('p', { class: 'muted' }, 'Die Rezepte dieses Geräts werden mit denen unter dem Code zusammengeführt, nichts geht verloren.'),
        h('div', { class: 'row-actions wrap' }, fromApp ? null : newBtn),
        status);
      return;
    }
    const shown = store.showCode(code);
    fill(syncBody,
      status,
      h('div', { class: 'row-actions wrap' },
        h('button', { class: 'btn primary', onclick: () => store.syncNow() }, icon('sync', 18), 'Jetzt synchronisieren'),
        h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(shown); toast('Code kopiert'); } catch { toast('Kopieren nicht möglich'); } } }, icon('copy', 18), 'Code kopieren'),
        h('button', { class: 'btn ghost danger-text', onclick: async () => {
          if (!await confirmSheet('Rezepte-Sync trennen? Die Rezepte bleiben auf diesem Gerät, und mit dem Code lässt es sich jederzeit wieder verbinden.', 'Trennen')) return;
          store.disconnect(); drawSync();
        } }, 'Trennen')),
      h('details', { class: 'sync-manual' }, h('summary', {}, 'Code anzeigen'), h('p', { class: 'code-show' }, shown)),
      h('p', { class: 'muted' }, 'Gib den Code an alle, mit denen du die Sammlung teilst. Sie können ihn in Hive unter Rezepte oder in der Rezepte-App eingeben. Wer ihn kennt, kann alle Rezepte lesen und ändern, aber nichts anderes aus deinem Hive.'));
  }
  drawSync();

  const fileIn = h('input', { type: 'file', multiple: true, hidden: true, accept: '.json,.md,.markdown,.zip,application/json,text/markdown,application/zip', onchange: async e => {
    const files = [...e.target.files]; e.target.value = '';
    if (files.length) await importFiles(files);
  } });
  const meta = store.getMetaInfo(), n = store.all().length;
  const stale = n && (!meta.backup || meta.changed > meta.backup);
  pg.body.append(h('div', { class: 'settings' },
    h('h1', { class: 'large-title' }, 'Teilen & Daten'),
    h('section', { class: 'set-card' }, h('h2', {}, 'Gemeinsame Sammlung'), syncBody),
    h('section', { class: 'set-card' }, h('h2', {}, 'Importieren'),
      h('p', { class: 'muted' }, 'Backup (.json), Markdown (.md) oder Notion-Export (.zip). Du siehst vor dem Übernehmen, was passiert.'),
      h('div', { class: 'row-actions wrap' }, h('button', { class: 'btn', onclick: () => fileIn.click() }, icon('upload', 18), 'Datei wählen'), fileIn)),
    h('section', { class: 'set-card' }, h('h2', {}, `Exportieren`),
      h('p', { class: 'muted' }, n ? `${n} ${n === 1 ? 'Rezept' : 'Rezepte'}. Letztes Backup: ${meta.backup ? new Date(meta.backup).toLocaleDateString('de-DE') : 'noch nie'}${stale ? ', seitdem gab es Änderungen.' : '.'}` : 'Noch keine Rezepte.'),
      h('div', { class: 'row-actions wrap' },
        h('button', { class: 'btn', onclick: () => { exportFile('json', sorted()); if (n) store.markBackup(); } }, icon('download', 18), 'Backup (JSON)'),
        h('button', { class: 'btn', onclick: () => exportFile('md', sorted()) }, icon('download', 18), 'Markdown'),
        h('button', { class: 'btn', onclick: () => n ? printRecipes(sorted()) : toast('Noch keine Rezepte') }, icon('printer', 18), 'Drucken / PDF')))));
  return { el: pg.el, destroy: off };
}
const sorted = () => [...store.all()].sort((a, b) => RB.compareCategories(a.category, b.category) || byTitle(a, b));

// ---------- import (same rules as the Rezepte app) ----------
const nameKey = r => (r.title + '\u0000' + r.category).toLowerCase();
const content = r => JSON.stringify([r.title, r.category, r.servings, r.time, r.effort, r.hint, r.tags, r.ingredients, r.steps, r.notes]);
function ask(title, text, buttons) {
  return new Promise(res => {
    let done = false;
    const s = sheet(h('div', { class: 'confirm' }, h('p', { class: 'pre' }, text),
      h('div', { class: 'confirm-actions' },
        h('button', { class: 'btn', onclick: () => { done = true; s.close(); res(''); } }, buttons.length ? 'Abbrechen' : 'OK'),
        buttons.map(([v, label, cls]) => h('button', { class: 'btn ' + (cls || ''), onclick: () => { done = true; s.close(); res(v); } }, label)))),
    { title, cls: 'small', onClose: () => { if (!done) res(''); } });
  });
}
async function importFiles(files) {
  const incoming = [], skipped = [], failed = [];
  for (const f of files) {
    try {
      const docs = /\.zip$/i.test(f.name) ? await RB.unzip(await f.arrayBuffer()) : [{ name: f.name, text: await f.text() }];
      for (const d of docs) {
        const res = RB.parseFile(d.name, d.text);
        incoming.push(...res.recipes); skipped.push(...res.skipped);
        if (!res.recipes.length && !res.skipped.length) failed.push(d.name.split('/').pop());
      }
    } catch { failed.push(f.name); }
  }
  const some = a => a.slice(0, 8).join(', ') + (a.length > 8 ? ` und ${a.length - 8} weitere` : '');
  const problems = (skipped.length ? `\n\nOhne „Zutaten“ oder „Zubereitung“, daher übersprungen: ${some(skipped)}` : '') + (failed.length ? `\n\nNicht erkannt: ${some(failed)}` : '');
  if (!incoming.length) return ask('Keine Rezepte gefunden', 'Jedes Rezept braucht eine Überschrift und darunter „Zutaten“ oder „Zubereitung“.' + problems, []);
  const recipes = store.all();
  const next = [...recipes];
  let added = 0, updated = 0, same = 0, older = 0;
  for (const r of incoming) {
    let i = r.id ? next.findIndex(x => x.id === r.id) : -1;
    if (i < 0) i = next.findIndex(x => nameKey(x) === nameKey(r) && (!r.id || !incoming.some(y => y.id === x.id)));
    if (i < 0) { next.push({ ...r, id: r.id || RB.newId() }); added++; }
    else if (content(next[i]) === content(r)) same++;
    else if (r.id && next[i].updatedAt > r.updatedAt) older++;
    else { next[i] = { ...r, id: next[i].id }; updated++; }
  }
  const summary = `${incoming.length} Rezepte in der Datei.\n\nNeu: ${added}\nAktualisiert: ${updated}\nUnverändert: ${same}` + (older ? `\nBehalten, weil hier neuer: ${older}` : '') + problems;
  const buttons = [['merge', 'Zusammenführen', 'primary']];
  if (recipes.length) buttons.unshift(['replace', 'Alles ersetzen', 'danger']);
  const choice = await ask('Import prüfen', summary, buttons);
  if (!choice) return;
  let result = next;
  if (choice === 'replace') {
    if (!await confirmSheet(`Deine ${recipes.length} Rezepte werden gelöscht und durch ${incoming.length} aus der Datei ersetzt, auch auf allen Geräten, die die Sammlung teilen.`, 'Ersetzen')) return;
    result = incoming.map(r => ({ ...r, id: r.id || RB.newId() }));
  }
  const gone = store.getMetaInfo().deleted || {};
  result = result.map(r => (gone[r.id] >= r.updatedAt ? { ...r, updatedAt: Date.now() } : r));
  store.save(result);
  ui.group = ''; ui.query = ''; ui.picked.clear();
  toast('Import abgeschlossen');
  go('#/rezepte');
}

// recipes in Hive's global search
export function searchRecipes(terms) {
  return store.all().map(r => ({ r, f: fold([r.title, r.category, r.tags, r.ingredients].join('\n')) }))
    .filter(x => terms.every(t => x.f.includes(t)))
    .map(x => ({ ...x, score: (fold(x.r.title).includes(terms[0]) ? 10 : 0) + (fold(x.r.title).startsWith(terms[0]) ? 5 : 0) }))
    .sort((a, b) => b.score - a.score).map(x => x.r);
}
