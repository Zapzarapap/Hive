// "Entdecken": put a dish together from building blocks, or roll the dice.
import './data.js';
import './bausteine.js';
import './baukasten.js';
import { h, icon, fill, toast, haptic, checkMark } from '../ui.js';
import { page, go } from '../shell.js';
import { openDraft } from './views.js';
import { shoppingSheet } from './shopping.js';

const B = globalThis.BAUSTEINE, K = globalThis.Baukasten, RB = globalThis.RB;

const STEPS = [
  ['base', 'Basis'], ['protein', 'Protein'], ['form', 'Form'], ['veg', 'Gemüse'],
  ['sauce', 'Soße'], ['toppings', 'Toppings'], ['rezept', 'Rezept'],
];
const empty = () => ({ base: undefined, protein: undefined, form: undefined, veg: [], sauce: undefined, toppings: [] });

// kept between visits, like a half-finished idea
let sel = empty(), world = '', portions = 2;
const rolled = new Set();   // filled by the dice, may be rolled again
const done = new Set();     // checked lines in the result

const lists = { base: B.BASES, protein: B.PROTEINS, veg: B.VEG, sauce: B.SAUCES, toppings: B.TOPPINGS };
const ready = () => sel.base && sel.form;
const order = STEPS.map(s => s[0]);
const locked = key => (key !== 'base' && !sel.base) || (!['base', 'protein', 'form'].includes(key) && !sel.form);

function label(key) {
  if (key === 'form') return sel.form ? B.FORMS[sel.form][0] : '';
  const value = sel[key];
  if (value === '') return 'ohne';
  return [].concat(value || []).map(id => K.find(lists[key], id).name).join(', ');
}
function withPick(key, id) {
  if (key !== 'veg' && key !== 'toppings') return { ...sel, [key]: id };
  return { ...sel, [key]: sel[key].includes(id) ? sel[key].filter(x => x !== id) : [...sel[key], id] };
}
const blocked = (key, id) => ['veg', 'sauce', 'toppings'].includes(key) && !!id &&
  ![].concat(sel[key] || []).includes(id) && K.tooLong(withPick(key, id));

// drop what no longer fits and stay under an hour
function trim() {
  const before = sel;
  const cleaned = K.clean(sel);
  const { sel: next, removed } = K.fit(cleaned);
  sel = next;
  const gone = [
    before.protein && !cleaned.protein && K.find(B.PROTEINS, before.protein).name,
    before.sauce && !cleaned.sauce && K.find(B.SAUCES, before.sauce).name,
    ...before.toppings.filter(id => !cleaned.toppings.includes(id)).map(id => K.find(B.TOPPINGS, id).name),
  ].filter(Boolean);
  const notes = [gone.length && `${gone.join(', ')} passt nicht mehr dazu`, removed.length && `${removed.join(', ')} entfernt, sonst über 60 Min.`].filter(Boolean);
  if (notes.length) toast(notes.join('. ') + '.');
}

export function discoverView(step) {
  trim();
  let current = order.includes(step) ? step : 'base';
  if (current !== 'base' && !sel.base) current = 'base';
  if (!['base', 'protein', 'form'].includes(current) && !sel.form) current = 'form';
  if (step !== current) setTimeout(() => go('#/entdecken/' + current, { replace: true }), 0);

  const to = s => { if (s === current) draw(); else go('#/entdecken/' + s); };
  const reset = h('button', { class: 'link-btn', onclick: () => { sel = empty(); rolled.clear(); done.clear(); portions = 2; world = ''; haptic(5); to('base'); } }, 'Neu anfangen');
  const pg = page({ back: { href: '#/rezepte', label: 'Rezepte' }, title: 'Entdecken', actions: [reset], cls: 'discover-page' });
  const body = h('div', { class: 'dc' });
  pg.body.append(body);

  function tile(id, name, on, sub = '', star = false) {
    const long = blocked(current, id) && !(Array.isArray(sel[current]) && sel[current].length >= (current === 'veg' ? K.MAX_VEG : K.MAX_TOP));
    if (long) sub = 'über 60 Min.';
    return h('button', { class: 'dc-tile' + (star ? ' match' : ''), 'aria-pressed': !!on, disabled: long, onclick: () => choose(id) },
      h('span', { class: 'dc-name' }, name),
      sub ? h('small', {}, sub) : null,
      star ? h('span', { class: 'dc-star', title: 'passt zur Richtung', 'aria-label': 'passt zur Richtung' }, icon('star', 13)) : null);
  }
  const sorted = list => world ? [...list].sort((a, b) => b.worlds.includes(world) - a.worlds.includes(world)) : list;
  const tiles = (list, isOn, sub, wide) => h('div', { class: 'dc-tiles' + (wide ? ' wide' : '') },
    sorted(list).map(x => tile(x.id, x.short || x.name, isOn(x.id), sub ? sub(x) : '', !!world && x.worlds.includes(world))));
  const head = (text, extra) => h('h2', { class: 'dc-h' }, text, extra ? h('span', { class: 'dc-hint' }, extra) : null);
  const sub = text => h('h3', { class: 'section-label' }, text);

  function stepBody() {
    const is = key => id => [].concat(sel[key] === undefined ? [] : sel[key]).includes(id);
    const none = (key, text) => h('div', { class: 'dc-tiles' }, tile('', text, sel[key] === ''));
    switch (current) {
      case 'base': return [head('Welche Basis?'), tiles(B.BASES, is('base'))];
      case 'protein': {
        const base = K.find(B.BASES, sel.base);
        const open = B.PROTEINS.filter(p => !base || K.allowedForms({ base: base.id, protein: p.id }).length);
        return [head('Welches Protein?'), tiles(open, is('protein')), none('protein', 'Ohne Protein')];
      }
      case 'form': return [head('Was für ein Gericht?'), h('div', { class: 'dc-tiles wide' },
        K.allowedForms(sel).map(f => tile(f, B.FORMS[f][0], sel.form === f, B.FORMS[f][1])))];
      case 'veg': return [head('Gemüse', `bis zu ${K.MAX_VEG}`), tiles(B.VEG.filter(v => K.vegAllowed(v, sel.form)), is('veg'))];
      case 'sauce': {
        const open = B.SAUCES.filter(s => K.sauceAllowed(s, sel));
        return [head('Welche Soße?'), [...new Set(open.map(s => s.family))].map(f =>
          [sub(f), tiles(open.filter(s => s.family === f), is('sauce'), s => `ca. ${s.min} Min.`)]), h('div', { class: 'dc-gap' }), none('sauce', 'Ohne Soße')];
      }
      default: {
        const open = B.TOPPINGS.filter(t => K.toppingAllowed(t, sel));
        return [head('Toppings', `bis zu ${K.MAX_TOP}`), h('p', { class: 'muted dc-rule' }, 'Faustregel: einmal knusprig, einmal frisch oder sauer.'),
          [['knusprig', 'Knusprig'], ['frisch', 'Frisch'], ['wuerzig', 'Würzig & sauer']].filter(([g]) => open.some(t => t.group === g))
            .map(([g, n]) => [sub(n), tiles(open.filter(t => t.group === g), is('toppings'))])];
      }
    }
  }

  function line(key, text, num, isStep) {
    const el = h('button', { class: 'rc-line' + (done.has(key) ? ' done' : ''), 'aria-pressed': done.has(key), onclick: () => {
      const on = !done.has(key); on ? done.add(key) : done.delete(key);
      el.classList.toggle('done', on); el.setAttribute('aria-pressed', on); if (on) haptic(6);
    } },
      isStep ? h('span', { class: 'rc-num' }, num) : h('span', { class: 'check round' }, checkMark()),
      h('span', { class: 'rc-text' }, text));
    return el;
  }

  function result() {
    const r = K.build(sel);
    const c = K.check(sel);
    const suggest = [];
    if (!c.knusprig) suggest.push('knusprig');
    if (!c.frisch) suggest.push('frisch');
    const additions = sel.toppings.length < K.MAX_TOP ? suggest.map(g => {
      const open = B.TOPPINGS.filter(t => t.group === g && !sel.toppings.includes(t.id) && K.toppingAllowed(t, sel) && !K.tooLong(withPick('toppings', t.id)));
      return sorted(open)[0];
    }).filter(Boolean) : [];
    const factor = portions / 2;
    const groups = r.groups.map(([g, list]) => [g, list.map(x => RB.scaleLine(x, factor))]);
    let n = 0;
    return [
      h('div', { class: 'eyebrow' }, B.FORMS[sel.form][0]),
      h('h1', { class: 'large-title' }, r.title),
      h('div', { class: 'rc-meta' },
        h('span', { class: 'dc-badge' }, r.total <= 30 ? 'unter 30 Min.' : 'unter 60 Min.'),
        h('span', {}, icon('clock', 15), `geschätzt ${r.total} Min.`)),
      h('div', { class: 'dc-checks' }, Object.entries(c).map(([k, v]) => h('span', { class: v ? 'ok' : 'miss' }, icon(v ? 'check' : 'x', 14), k))),
      !c.saftig ? h('p', { class: 'muted dc-rule' }, 'Ohne Soße wird es leicht trocken.') : null,
      additions.length ? h('div', { class: 'chip-wrap dc-add' }, additions.map(t => h('button', { class: 'chip rc-chip', onclick: () => { sel.toppings = [...sel.toppings, t.id]; done.clear(); haptic(5); draw(); } }, icon('plus', 14), t.name))) : null,
      h('div', { class: 'rc-actions' },
        h('div', { class: 'stepper', role: 'group', 'aria-label': 'Portionen' },
          h('button', { 'aria-label': 'Weniger Portionen', disabled: portions <= 1, onclick: () => { portions = Math.max(1, portions - 1); haptic(5); draw(); } }, icon('minus', 18)),
          h('span', { class: 'stepper-val' }, h('b', {}, portions), portions === 1 ? ' Portion' : ' Portionen'),
          h('button', { 'aria-label': 'Mehr Portionen', onclick: () => { portions++; haptic(5); draw(); } }, icon('plus', 18))),
        h('button', { class: 'btn rc-shop', onclick: () => shoppingSheet(groups, r.title) }, icon('cart', 18), 'Auf die Liste')),
      h('section', { class: 'rc-sec' }, h('h2', { class: 'rc-h2' }, 'Zutaten'),
        groups.map(([g, list], i) => [g ? h('h3', { class: 'rc-subhead' }, g) : null, h('div', { class: 'rc-card rc-lines ing' }, list.map((x, j) => line(`z${i}.${j}`, x)))])),
      h('section', { class: 'rc-sec' }, h('h2', { class: 'rc-h2' }, 'Ablauf'),
        h('div', { class: 'rc-card rc-lines steps dc-timeline' }, r.steps.map((s, i) => line('s' + i, [s.min === null ? null : h('em', {}, `ab Minute ${s.min}`), s.text], ++n, true)))),
      h('p', { class: 'muted dc-rule' }, 'Zeiten sind Richtwerte. Garprobe geht vor Uhr.'),
      h('div', { class: 'row-actions wrap dc-final' },
        h('button', { class: 'btn primary', onclick: save }, icon('download', 18), 'In Sammlung übernehmen'),
        h('button', { class: 'btn', onclick: dice }, icon('dice', 18), 'Neu würfeln')),
    ];
  }

  function save() {
    const r = K.build(sel);
    // saved with the portions chosen right now
    const ingredients = r.recipe.ingredients.split('\n').map(l => l.startsWith('###') ? l : RB.scaleLine(l, portions / 2)).join('\n');
    openDraft({ title: r.title, category: r.category, tags: r.tags, servings: String(portions), time: r.time, effort: r.effort, hint: '', ingredients, steps: r.recipe.steps, notes: r.notes });
  }

  function choose(id) {
    const key = current;
    haptic(5);
    rolled.delete(key);
    done.clear();
    if (key === 'veg' || key === 'toppings') {
      const max = key === 'veg' ? K.MAX_VEG : K.MAX_TOP;
      if (!sel[key].includes(id) && sel[key].length >= max) return toast(`Höchstens ${max}. Tippe zuerst etwas ab.`);
      sel = withPick(key, id);
      return draw();
    }
    sel[key] = id;
    trim();
    let next = order[order.indexOf(key) + 1];
    if (key === 'base' && sel.protein !== undefined && sel.form) next = 'rezept';
    to(next);
  }

  function dice() {
    haptic(8);
    // only what the dice chose is thrown away, own picks stay
    for (const key of rolled) sel[key] = key === 'veg' || key === 'toppings' ? [] : undefined;
    const open = order.filter(k => k !== 'rezept' && (Array.isArray(sel[k]) ? !sel[k].length : sel[k] === undefined));
    if (!open.length) return toast('Alles selbst gewählt. Tippe „Neu anfangen“ für eine neue Runde.');
    sel = K.roll(sel, world);
    open.forEach(k => rolled.add(k));
    done.clear();
    if (current === 'rezept') { draw(); scrollTo(0, 0); } else to('rezept');
  }

  function draw() {
    const isResult = current === 'rezept';
    const index = order.indexOf(current);
    const next = STEPS[index + 1];
    const canNext = current === 'veg' || current === 'toppings';
    const nav = h('nav', { class: 'dc-steps', 'aria-label': 'Schritte' }, STEPS.map(([key, name]) =>
      h('button', { class: 'dc-step', disabled: locked(key), 'aria-current': key === current ? 'step' : null, onclick: () => to(key) },
        h('small', {}, name), h('span', {}, key === 'rezept' ? 'ansehen' : label(key) || '–'))));
    fill(body,
      nav,
      isResult ? null : h('div', { class: 'chip-wrap dc-worlds', role: 'group', 'aria-label': 'Würzwelt' },
        [['', 'Alle Richtungen'], ...Object.entries(B.WORLDS)].map(([id, n]) => h('button', { class: 'chip rc-chip', 'aria-pressed': world === id, onclick: () => { world = id; haptic(5); draw(); } }, n))),
      isResult ? result() : [stepBody(), h('div', { class: 'dc-bar' },
        h('button', { class: 'btn', onclick: dice }, icon('dice', 18), rolled.size ? 'Neu würfeln' : 'Rest würfeln'),
        canNext ? h('button', { class: 'btn primary', onclick: () => to(next[0]) }, 'Weiter: ' + next[1])
          : ready() ? h('button', { class: 'btn primary', onclick: () => to('rezept') }, 'Rezept ansehen') : null)]);
    // keep the current step centred in the bar
    requestAnimationFrame(() => {
      const here = nav.querySelector('[aria-current]');
      if (here) nav.scrollLeft = here.offsetLeft - (nav.clientWidth - here.offsetWidth) / 2;
    });
  }

  draw();
  return { el: pg.el, destroy: () => {} };
}
