// From the Rezepte app (github.com/Zapzarapap/Rezepte), only the last line differs so it loads as a module. Both apps read and merge the same data.
/* Logik für "Entdecken": was passt, welches Gerät, welche Reihenfolge, Teller-Check, Würfeln */
(function (root) {
  'use strict';
  const B = typeof module !== 'undefined' ? require('./bausteine.js') : root.BAUSTEINE;
  const find = (list, id) => list.find(x => x.id === id);
  const MAX_VEG = 2, MAX_TOP = 3;

  /* Auswahl: { base, protein, form, veg: [], sauce, toppings: [] }
     protein/sauce: undefined = offen, '' = bewusst ohne */

  const proteinFits = (p, base) => !base || (p.forms.some(f => base.forms.includes(f)) && !p.not.includes(base.id));

  // Passt die Soße zu Basis, Form und Protein? Noch Offenes schränkt nicht ein.
  function sauceAllowed(s, sel) {
    const { base, form, protein } = sel;
    if (protein && !s.with.includes(protein)) return false;
    const meat = find(B.PROTEINS, protein);
    if (form === 'salat') return !base || (s.salad.includes(base) && !(meat && meat.notSalad.includes(base)));
    if (base && !s.on.includes(base)) return false;
    if (protein !== undefined && s.only[base] && !s.only[base].includes(protein)) return false;
    if (form === 'wok') return s.family === 'Asia' || s.family === 'Kokos';
    if (form === 'wrap') return s.family === 'Joghurt' || s.family === 'Asia';
    if (form === 'pfanne') return !s.cold;     // Kaltes wird nicht in der Pfanne geschwenkt
    return true;
  }

  // Nur Formen, für die es auch eine passende Soße gibt
  function allowedForms(sel) {
    const b = find(B.BASES, sel.base), p = find(B.PROTEINS, sel.protein);
    if (p && !proteinFits(p, b)) return [];
    return Object.keys(B.FORMS).filter(f => (!b || b.forms.includes(f)) && (!p || p.forms.includes(f)) &&
      B.SAUCES.some(s => sauceAllowed(s, { ...sel, form: f })));
  }

  function vegAllowed(v, form) {
    if (form === 'ofen') return !!(v.methods.ofen || v.methods.kalt);
    if (form === 'wok') return !!v.methods.pfanne && v.methods.pfanne.min <= 13;   // Wok heißt schnell
    return true;
  }

  function toppingAllowed(t, sel) {
    const s = find(B.SAUCES, sel.sauce);
    return !sel.base || t.fits({ base: sel.base, protein: sel.protein, form: sel.form, sauce: sel.sauce, family: s ? s.family : '' });
  }

  /* Entfernt alles, was zur aktuellen Auswahl nicht mehr passt */
  function clean(sel) {
    const s = { ...sel, veg: [...(sel.veg || [])], toppings: [...(sel.toppings || [])] };
    const b = find(B.BASES, s.base), p = find(B.PROTEINS, s.protein);
    if (p && !proteinFits(p, b)) s.protein = undefined;
    if (s.form && !allowedForms(s).includes(s.form)) s.form = undefined;
    if (s.form) s.veg = s.veg.filter(id => vegAllowed(find(B.VEG, id), s.form));
    if (s.sauce && !sauceAllowed(find(B.SAUCES, s.sauce), s)) s.sauce = undefined;
    s.toppings = s.toppings.filter(id => toppingAllowed(find(B.TOPPINGS, id), s));
    return s;
  }

  /* ---------- Würfeln ---------- */

  // Beim Würfeln bleibt auch das Gemüse in der Richtung der Soße
  const VEG_FOR = {
    Joghurt: ['brokkoli', 'moehren', 'mais', 'spitzkohl', 'zuckerschoten', 'kohlrabi', 'kuerbis'],
    Tomate: ['brokkoli', 'moehren', 'blumenkohl', 'mais', 'erbsen', 'bohnen', 'kuerbis'],
    Sahne: ['brokkoli', 'moehren', 'blumenkohl', 'erbsen', 'kohlrabi', 'spitzkohl', 'zuckerschoten'],
    Kokos: ['brokkoli', 'moehren', 'blumenkohl', 'erbsen', 'zuckerschoten', 'spitzkohl', 'kuerbis'],
    Asia: ['brokkoli', 'moehren', 'erbsen', 'bohnen', 'spitzkohl', 'zuckerschoten', 'mais'],
    'Gemüsecreme': ['brokkoli', 'moehren', 'blumenkohl', 'erbsen', 'mais']
  };
  const NOT_IN_WRAP = ['bohnen', 'erbsen', 'blumenkohl'];

  // Ersetzt nur offene Felder. Bevorzugt Bausteine aus derselben Würzwelt.
  function roll(sel, world, rnd = Math.random) {
    for (let i = 0; i < 25; i++) {
      const s = rollOnce(sel, world, rnd);
      if (!tooLong(s)) return s;
    }
    return fit(rollOnce(sel, world, rnd)).sel;
  }

  function rollOnce(sel, world, rnd) {
    const s = clean(sel);
    const pick = list => list[Math.floor(rnd() * list.length)];
    const fitting = (list, w) => { const hit = list.filter(x => !w || !x.worlds.length || x.worlds.includes(w)); return hit.length ? hit : list; };
    const wanted = world || '';
    if (!s.base) {
      s.base = pick(fitting(B.BASES.filter(b => allowedForms({ ...s, base: b.id }).some(f => !s.form || f === s.form)), wanted)).id;
    }
    const b = find(B.BASES, s.base);
    if (s.protein === undefined) {
      s.protein = pick(fitting(B.PROTEINS.filter(p => allowedForms({ ...s, protein: p.id }).some(f => !s.form || f === s.form)), wanted)).id;
    }
    if (!s.form) s.form = pick(allowedForms(s));
    if (s.sauce === undefined) {
      const open = B.SAUCES.filter(x => sauceAllowed(x, s));
      // Gewünschte Richtung zuerst, sonst eine, die zur Basis passt
      const w = wanted || (b.worlds.length ? pick(b.worlds) : '');
      s.sauce = open.length ? pick(fitting(open, w)).id : '';
    }
    const sauce = find(B.SAUCES, s.sauce);
    const mood = wanted || (sauce ? sauce.worlds[0] : b.worlds[0]) || '';
    if (!s.veg.length) {
      const open = B.VEG.filter(v => vegAllowed(v, s.form) && !(s.form === 'wrap' && NOT_IN_WRAP.includes(v.id)));
      const matching = sauce && VEG_FOR[sauce.family] ? open.filter(v => VEG_FOR[sauce.family].includes(v.id)) : open;
      s.veg = [pick(fitting(matching, mood)).id];
    }
    if (!s.toppings.length) {
      // Beim schnellen Würfeln keine Pickles mit langer Ziehzeit
      const open = B.TOPPINGS.filter(t => toppingAllowed(t, s));
      s.toppings = ['knusprig', 'frisch'].map(g => open.filter(t => t.group === g)).filter(l => l.length).map(l => pick(fitting(l, mood)).id);
    }
    return clean(s);
  }

  /* ---------- Rezept zusammensetzen ---------- */

  const POT_SHARE = ['nudeln', 'dinkel', 'salzkartoffeln'];   // hier kann Gemüse mit ins Kochwasser
  const SIMMER = ['tomate', 'kokostomate', 'paprikarahm', 'tomategemuese', 'tomatesahne', 'curry', 'cremebrokkoli', 'cremekuerbis', 'cremeblumenkohl'];

  function parts(sel) {
    return {
      base: find(B.BASES, sel.base), protein: find(B.PROTEINS, sel.protein), sauce: find(B.SAUCES, sel.sauce), form: sel.form,
      vegs: (sel.veg || []).map(id => find(B.VEG, id)).filter(v => v && vegAllowed(v, sel.form))
        .sort((a, b) => ((b.methods.pfanne || {}).min || 0) - ((a.methods.pfanne || {}).min || 0)),
      tops: (sel.toppings || []).map(id => find(B.TOPPINGS, id)).filter(Boolean)
    };
  }

  /* Mögliche Geräte je Baustein, das Beste zuerst */
  function options(p) {
    const { base, protein, vegs, sauce, form } = p;
    const has = (methods, order) => order.filter(d => methods[d]);
    const list = [];
    const baseOrder = (form === 'ofen' && base.methods.ofen) ? ['ofen'] : (form === 'pfanne' && base.methods.pfanne) ? ['pfanne', 'airfryer']
      : ['airfryer', 'topf', 'reiskocher', 'schuessel', 'pfanne', 'kalt', 'ofen'];
    list.push({ kind: 'base', x: base, opts: has(base.methods, baseOrder) });
    if (protein) {
      const prefer = protein.prefer[form].split(' ');
      const rest = { teller: ['pfanne', 'airfryer'], pfanne: ['pfanne', 'stuecke', 'airfryer'], wrap: ['pfanne', 'airfryer', 'stuecke'], salat: ['pfanne', 'airfryer', 'stuecke'] }[form] || [];
      list.push({ kind: 'protein', x: protein, opts: has(protein.methods, [...new Set([...prefer, ...rest])]) });
    }
    for (const v of vegs) {
      const order = {
        ofen: ['ofen', 'kalt'], wok: ['pfanne'], pfanne: ['topf', 'pfanne', 'airfryer'], teller: ['airfryer', 'topf', 'pfanne'],
        wrap: ['kalt', 'airfryer', 'pfanne'], salat: ['kalt', 'topf', 'airfryer', 'pfanne']
      }[form];
      list.push({ kind: 'veg', x: v, opts: has(v.methods, order) });
    }
    if (sauce) {
      const opts = sauce.cold ? ['kalt'] : !SIMMER.includes(sauce.id) ? ['pfanne']
        : (form === 'teller' || form === 'ofen') ? ['topf', 'pfanne'] : ['pfanne', 'topf'];
      list.push({ kind: 'sauce', x: sauce, opts });
    }
    return list;
  }

  /* Geräte-Regeln: ein Topf, eine Pfanne, der Airfryer nur für eine Sache (zwei Gemüse dürfen zusammen) */
  function valid(base, list, dev) {
    const air = list.filter((c, i) => dev[i] === 'airfryer');
    if (air.length > 1 && !air.every(c => c.kind === 'veg')) return false;
    const basePot = dev[0] === 'topf';
    let otherPot = [];
    for (let i = 1; i < list.length; i++) {
      if (dev[i] !== 'topf') continue;
      const c = list[i];
      if (c.kind === 'veg' && basePot) {
        if (!POT_SHARE.includes(base.id) || c.x.methods.topf.min > 10) return false;
      } else otherPot.push(c.kind);
    }
    if (otherPot.length && basePot) return false;
    return otherPot.length < 2 || otherPot.every(k => k === 'veg');
  }

  function assemble(p, list, dev) {
    const items = list.map((c, i) => {
      const d = dev[i];
      if (c.kind === 'sauce') return { kind: 'sauce', name: c.x.name, device: d, min: c.x.min, text: c.x.text };
      let { min, text } = c.x.methods[d];
      if (c.kind === 'veg' && d === 'topf') {
        const sameP = list.some((o, j) => j < i && o.kind === 'veg' && dev[j] === 'topf');
        text = dev[0] === 'topf' ? `Für die letzten ${min} Minuten mit in den Topf (${p.base.name}): ${text}`
          : sameP ? `In denselben Topf dazugeben: ${text}` : `${/Salzwasser/.test(text) ? 'Im Topf' : 'Im Topf mit Salzwasser'}: ${text}`;
      }
      if (c.kind === 'veg' && d === 'airfryer' && list.some((o, j) => j < i && dev[j] === 'airfryer')) text += ' (mit in den Airfryer, nicht zu voll packen)';
      let overlap = false;
      // Zweites Gemüse in der Pfanne läuft überlappend mit dem ersten
      if (c.kind === 'veg' && d === 'pfanne' && list.some((o, j) => j < i && o.kind === 'veg' && dev[j] === 'pfanne')) {
        text = `Zum ersten Gemüse dazugeben, sobald es halb gar ist: ${text}`;
        min = Math.ceil(min / 2);
        overlap = true;
      }
      return { kind: c.kind, name: c.x.name, device: d === 'stuecke' ? 'pfanne' : d, min, text, overlap };
    });
    for (const t of p.tops) items.push({ kind: 'topping', name: t.name, device: t.device, min: t.min, text: t.text });
    return { ...p, items };
  }

  /* Nimmt die bevorzugte Geräteverteilung, die unter 60 Minuten bleibt, sonst die schnellste */
  function plan(sel) {
    const p = parts(sel);
    const list = options(p);
    let best = null;
    const dev = [];
    const search = i => {
      if (i === list.length) {
        if (!valid(p.base, list, dev)) return false;
        const cand = assemble(p, list, dev);
        const total = timeline(cand).total;
        if (!best || total < best.total) best = { ...cand, total };
        return total <= 60;
      }
      for (const d of list[i].opts) {
        dev[i] = d;
        if (search(i + 1)) return true;
      }
      return false;
    };
    // Bei Ofen- und Wok-Gerichten gibt es nichts umzuverteilen, außer bei der Soße
    search(0);
    return best;
  }

  function combineStep(p) {
    const warm = p.sauce && !p.sauce.cold;
    const extra = p.tops.length ? ' Toppings erst ganz zum Schluss darüber.' : '';
    const inPan = i => i.device === 'pfanne' && i.kind !== 'topping' && i.kind !== 'sauce';
    switch (p.form) {
      case 'pfanne':
      case 'wok': {
        const where = p.form === 'wok' ? 'in den Wok' : 'in die Pfanne';
        const what = p.items.some(i => inPan(i)) ? 'Alles Gegarte wieder' : 'Alles';
        return warm ? `${what} ${where} geben, mit der Soße 1–2 Minuten schwenken und abschmecken.${extra}`
          : `${what} ${where} geben, kurz zusammen schwenken, abschmecken${p.sauce ? ' und die Soße auf dem Teller dazugeben' : ''}.${extra}`;
      }
      case 'ofen': return `Alles anrichten${p.sauce ? ' und die Soße dazugeben' : ''}.${extra}`;
      case 'wrap': return `${p.base.id === 'wraps' ? 'Wraps' : 'Fladen'} ${p.sauce ? 'mit Soße bestreichen, ' : 'mit '}${p.sauce ? 'mit ' : ''}allem belegen und einrollen.${p.tops.length ? ' Toppings mit hineingeben.' : ''}`;
      case 'salat': return `${['nudeln', 'dinkel'].includes(p.base.id) ? 'Nudeln kalt abschrecken, damit sie nicht warm in die Soße kommen. ' : ''}${p.base.name} und alles Gegarte ${['nudeln', 'dinkel'].includes(p.base.id) ? 'abgekühlt' : 'lauwarm abkühlen lassen,'} ${p.sauce ? 'mit dem Dressing mischen' : 'mit Öl, Zitronensaft, Salz und Pfeffer mischen'}${p.protein ? ', ' + p.protein.name + ' darauf anrichten' : ''}.${extra}`;
      default: return `Alles getrennt auf dem Teller anrichten${p.sauce ? ', Soße dazu' : ''}.${extra}`;
    }
  }

  /* Zeitplan: was nebenbei läuft, startet rückwärts vom Essen aus. Herdarbeit läuft nacheinander. */
  function timeline(p) {
    const wok = p.form === 'wok';
    const withBase = i => i.device === 'topf' && i.kind === 'veg' && p.items[0].device === 'topf';
    const inPot = i => i.kind === 'sauce' && i.device === 'topf';
    // Teller: Fleisch möglichst spät, damit es saftig bleibt. Pfanne und Wok: Fleisch zuerst, die Röstaromen landen in der Soße
    const stages = p.form === 'pfanne' || p.form === 'wok' ? ['protein', 'veg', 'base'] : ['veg', 'base', 'protein'];
    const panRank = i => i.kind === 'topping' ? 0 : i.kind === 'base' && i.name === 'Selbstgemachte Fladen' ? 1 : i.kind === 'sauce' ? 9 : 2 + stages.indexOf(i.kind);
    const pan = p.items.filter(i => i.device === 'pfanne').sort((a, b) => panRank(a) - panRank(b));
    const passive = p.items.filter(i => ['topf', 'airfryer', 'ofen', 'reiskocher', 'schuessel', 'ziehen'].includes(i.device));
    const cold = p.items.filter(i => i.device === 'kalt');
    const panSum = pan.reduce((n, i) => n + i.min, 0);
    const coldSum = cold.reduce((n, i) => n + i.min, 0);
    const longest = Math.max(0, ...passive.map(i => i.min));
    const oven = passive.filter(i => i.device === 'ofen');
    const ovenLead = oven.length ? Math.max(...oven.map(i => i.min)) + 8 : 0;
    const end = Math.max(panSum + coldSum + 4, longest + 2, ovenLead);

    const steps = [];
    if (oven.length) steps.push({ at: end - ovenLead, order: 0, text: 'Ofen auf 200 °C Ober-/Unterhitze vorheizen' });
    for (const i of passive) {
      const at = withBase(i) ? end - Math.min(i.min, p.items[0].min) + 0.5 : end - i.min;
      steps.push({ at, order: 1, text: [i.text].flat().map((x, n) => (!n && inPot(i) ? 'In einem Topf: ' : '') + x) });
    }
    let t = end - panSum;
    let first = true;
    for (const [n, i] of pan.entries()) {
      const text = [i.text].flat();
      const prefix = first || i.kind === 'sauce' ? (wok ? 'Im Wok: ' : 'In der Pfanne: ') : '';
      const after = pan[n + 1];
      const tail = ['base', 'protein', 'veg'].includes(i.kind) && i.name !== 'Selbstgemachte Fladen' && after && !after.overlap ? '. Aus der Pfanne nehmen und beiseitestellen' : '';
      steps.push({ at: t, order: 2, text: text.map((x, j) => (j ? '' : prefix) + x + (j === text.length - 1 ? tail.slice(x.endsWith('.') ? 1 : 0) : '')) });
      t += i.min; first = false;
    }
    // Kalte Handgriffe in die Zeit davor legen
    const lead = Math.max(0, end - panSum - coldSum);
    let c = Math.min(lead, 2);
    for (const i of cold) { steps.push({ at: c, order: 3, text: [i.text].flat() }); c += i.min; }

    const start = Math.min(...steps.map(s => s.at), 0);
    steps.sort((a, b) => a.at - b.at || a.order - b.order);
    const flat = steps.flatMap(s => [s.text].flat().map((text, n) => ({ min: n ? null : Math.round(s.at - start), text })));
    const total = Math.ceil(end - start) + 3;
    flat.push({ min: total - 3, text: combineStep(p) });
    return { steps: flat, total };
  }

  function check(sel) {
    const p = plan(sel);
    const has = g => p.tops.some(t => t.group === g);
    return {
      saftig: !!p.sauce,
      knusprig: has('knusprig') || p.base.id === 'pommes' || p.base.id === 'ofenkartoffeln',
      frisch: has('frisch') || p.tops.some(t => t.id.includes('pickles')) || !!(p.sauce && p.sauce.family === 'Joghurt') ||
        p.items.some(i => i.kind === 'veg' && i.device === 'kalt' && i.name !== 'Mais')
    };
  }

  const names = list => list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' und ' + list[list.length - 1];

  function build(sel) {
    const p = plan(sel);
    const t = timeline(p);
    const word = x => (p.form === 'salat' && x.dative) || x.title || x.name;
    const main = p.protein ? word(p.protein) : names(p.vegs.map(word));
    const baseName = p.base.title || p.base.name;
    const title = p.form === 'salat'
      ? p.base.saladName + (main ? ` mit ${main}` : '') + (p.sauce ? (main ? ' und ' : ' mit ') + p.sauce.name : '')
      : (main ? `${main} mit ${baseName}` : baseName) + (p.sauce ? (main ? ' und ' : ' mit ') + p.sauce.name : '');
    const groups = [
      [p.base.name, p.base.ing],
      p.protein && [p.protein.name, p.protein.ing],
      p.vegs.length && ['Gemüse', p.vegs.flatMap(v => v.ing)],
      p.sauce && [p.sauce.name, p.sauce.ing],
      p.tops.length && ['Toppings', p.tops.flatMap(x => x.ing)],
      ['Basics', ['Öl', 'Salz, Pfeffer']]
    ].filter(Boolean);
    const category = p.form === 'salat' ? 'Salate' : p.form === 'wrap' ? 'Snacks' : p.base.category;
    const fleischlos = !p.protein || p.protein.id === 'hirtenkaese';
    const tags = [...new Set([p.base.tags, p.protein && p.protein.tags, fleischlos ? 'Fleischlos' : '']
      .filter(Boolean).join(', ').split(', ').filter(Boolean))].join(', ');
    return {
      title, category, tags, servings: '2', total: t.total,
      time: t.total + ' Min.', effort: t.total <= 30 ? '1' : '3', hint: '',
      groups, steps: t.steps,
      recipe: {
        ingredients: groups.map(([g, l]) => ['### ' + g, ...l].join('\n')).join('\n'),
        steps: t.steps.map(s => s.text).join('\n')
      },
      notes: 'Zusammengestellt mit "Entdecken".'
    };
  }

  /* Länger als eine Stunde gibt es nicht */
  const tooLong = sel => !!(sel.base && sel.form) && plan(sel).total > 60;

  function fit(sel) {
    const s = { ...sel, veg: [...(sel.veg || [])], toppings: [...(sel.toppings || [])] };
    const removed = [];
    while (tooLong(s)) {
      if (s.toppings.length > 2) removed.push(find(B.TOPPINGS, s.toppings.pop()).name);
      else if (s.veg.length > 1) removed.push(find(B.VEG, s.veg.pop()).name);
      else if (s.toppings.length) removed.push(find(B.TOPPINGS, s.toppings.pop()).name);
      else if (s.sauce) { removed.push(find(B.SAUCES, s.sauce).name); s.sauce = ''; }
      else break;
    }
    return { sel: s, removed };
  }

  const api = { MAX_VEG, MAX_TOP, tooLong, fit, find, allowedForms, vegAllowed, sauceAllowed, toppingAllowed, clean, roll, plan, check, build };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Baukasten = api;
})(globalThis);
