// From the Rezepte app (github.com/Zapzarapap/Rezepte), only the last line differs so it loads as a module. Both apps read and merge the same data.
/* Datenmodell, Import (Markdown, JSON, ZIP), Export, Portionsumrechnung */
(function (root) {
  'use strict';

  const NO_CAT = 'Ohne Kategorie';

  // Oberkategorien nach Anlass. Gespeichert wird nur die Unterkategorie.
  const GROUPS = [
    ['Hauptgerichte', ['Pasta', 'Reis & Getreide', 'Kartoffeln & Gnocchi', 'Fleisch & Fisch', 'Suppen & Eintöpfe']],
    ['Kleines & Snacks', ['Brote & Frühstück', 'Salate', 'Snacks']],
    ['Beilagen & Soßen', ['Beilagen', 'Soßen & Dips']],
    ['Backen & Süßes', ['Kuchen & Kekse', 'Teige & Cremes', 'Desserts']],
    ['Getränke', ['Getränke']]
  ];
  const OTHER = 'Sonstiges';
  const CATEGORIES = GROUPS.flatMap(g => g[1]);
  // Tags in der Reihenfolge, in der sie zum Filtern angeboten werden. Eigene Tags landen in der letzten Gruppe.
  const TAG_GROUPS = [
    ['Basis', ['Nudeln', 'Reis', 'Kartoffeln', 'Gnocchi', 'Spätzle & Schupfnudeln', 'Couscous & Bulgur', 'Wraps']],
    ['Protein', ['Rind', 'Schwein', 'Hähnchen', 'Wurst', 'Fisch', 'Lachs', 'Fleischlos']],
    ['Außerdem', ['Suppe']]
  ];
  const TAGS = TAG_GROUPS.flatMap(g => g[1]);
  const OLD_CATEGORIES = { Reis: 'Reis & Getreide' };

  const groupOf = c => (GROUPS.find(g => g[1].includes(c)) || [OTHER])[0];

  function compareCategories(a, b) {
    const pos = c => { const i = CATEGORIES.indexOf(c); return i < 0 ? CATEGORIES.length : i; };
    return pos(a) - pos(b) || a.localeCompare(b, 'de');
  }

  // "reis, Hähnchen,reis" wird zu ['Reis', 'Hähnchen']
  function tagList(value) {
    const seen = new Map();
    for (const part of String(Array.isArray(value) ? value.join(',') : value || '').split(/[,;\n]/)) {
      const t = part.trim().replace(/^#/, '');
      const key = t.toLowerCase();
      if (t && !seen.has(key)) seen.set(key, TAGS.find(x => x.toLowerCase() === key) || t);
    }
    return [...seen.values()];
  }

  const newId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // Lachs ist immer auch Fisch, und Fisch zählt nicht als fleischlos
  function recipeTags(value) {
    let t = tagList(value);
    if (t.includes('Lachs') && !t.includes('Fisch')) t.splice(t.indexOf('Lachs'), 0, 'Fisch');
    if (t.includes('Fisch')) t = t.filter(x => x !== 'Fleischlos');
    return t;
  }

  function normalize(r) {
    const s = v => (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/\r\n?/g, '\n').trim();
    return {
      id: /^[\w-]{1,64}$/.test(r.id || '') ? r.id : newId(),
      title: s(r.title) || 'Unbenannt',
      category: OLD_CATEGORIES[s(r.category)] || s(r.category) || NO_CAT,
      servings: s(r.servings),
      time: s(r.time),
      effort: /^[1-5]$/.test(s(r.effort)) ? s(r.effort) : '',
      hint: s(r.hint),
      tags: recipeTags(r.tags).join(', '),
      ingredients: s(r.ingredients),
      steps: s(r.steps),
      notes: s(r.notes),
      updatedAt: Number(r.updatedAt) || Date.now()
    };
  }

  /* ---------- Markdown lesen ---------- */

  const SECTIONS = [
    ['ingredients', /^(zutaten(liste)?|ingredients)\b/i],
    ['steps', /^(zubereitung|anleitung|arbeitsschritte|schritte|so geht'?s|instructions)\b/i],
    ['notes', /^(notizen|notiz|tipps?|hinweise?|anmerkung(en)?|notes)\b/i]
  ];
  const META = /^(tags?|aufwand|wichtig|kategorie|category|portionen|portion|personen|servings|zeit|dauer|gesamtzeit|zubereitungszeit|time)\s*:\s*(.*)$/i;
  const GENERIC = /(rezept|kochbuch|sammlung|export|^untitled)/i;

  const plain = t => t
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .trim();

  function sectionOf(text) {
    const t = plain(text).replace(/^[^\p{L}]+/u, '');
    // Nur kurze Überschriften zählen, z. B. "Zutaten (für 2):"
    if (t.length > 40) return null;
    const hit = SECTIONS.find(([, re]) => re.test(t));
    return hit ? hit[0] : null;
  }

  function applyMeta(target, key, value) {
    const k = key.toLowerCase();
    const v = plain(value);
    if (!v) return;
    if (k.startsWith('tag')) target.tags = v;
    else if (k === 'aufwand') target.effort = (v.match(/[1-5]/) || [''])[0];
    else if (k === 'wichtig') target.hint = v;
    else if (k.startsWith('kat') || k === 'category') target.category = CATEGORIES.includes(v) ? v : v.split(',')[0].trim();
    else if (/^(portion|person|serv)/.test(k)) target.servings = v;
    else target.time = v;
  }

  function parseMarkdown(text, fallback = {}) {
    const lines = String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
    const recipes = [];
    const skipped = [];
    let stack = [];      // offene Überschriften {level, text, used}
    let pending = {};    // Metadaten und Freitext vor dem ersten Abschnitt
    let intro = [];
    let cur = null, section = null, sectionLevel = 7;

    const dropUnused = () => {
      const top = stack[stack.length - 1];
      if (top && !top.used && intro.length) skipped.push(top.text);
    };

    for (const raw of lines) {
      const line = raw.trim();
      if (/^(---+|\*\*\*+|___+)$/.test(line)) continue;
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      const bold = !h && line.match(/^(?:[-*+]\s+)?(\*\*|__)(.+?)\1\s*:?$/);
      const label = !h && !bold && line.match(/^([\p{L}' ]{4,30}(\([^)]*\))?)\s*:$/u);
      const candidate = h ? h[2] : bold ? bold[2] : label ? label[1] : null;
      const sec = candidate !== null ? sectionOf(candidate) : null;

      if (sec) {
        const top = stack[stack.length - 1];
        if (top && !top.used) {
          // Neue Überschrift vor diesem Abschnitt: neues Rezept
          top.used = true;
          const parent = [...stack].reverse().find(x => x.level < top.level && !GENERIC.test(x.text));
          cur = {
            title: top.text,
            category: pending.category || (parent && parent.text) || fallback.category || '',
            servings: pending.servings || '', time: pending.time || '',
            effort: pending.effort || '', hint: pending.hint || '', tags: pending.tags || '',
            ingredients: [], steps: [], notes: intro.slice()
          };
          recipes.push(cur);
          pending = {}; intro = [];
        } else if (!cur) {
          cur = {
            title: fallback.title || 'Unbenannt', category: pending.category || fallback.category || '',
            servings: pending.servings || '', time: pending.time || '',
            effort: pending.effort || '', hint: pending.hint || '', tags: pending.tags || '',
            ingredients: [], steps: [], notes: intro.slice()
          };
          recipes.push(cur);
          pending = {}; intro = [];
        }
        section = sec;
        sectionLevel = h ? h[1].length : 7;
        const portions = plain(candidate).match(/\(\s*(?:für\s*)?(\d+)\s*(?:portionen|personen|port\.?)?\s*\)/i);
        if (sec === 'ingredients' && portions && !cur.servings) cur.servings = portions[1];
        continue;
      }

      if (h) {
        const level = h[1].length;
        if (section && level > sectionLevel) { cur[section].push('### ' + plain(h[2])); continue; }
        dropUnused();
        stack = stack.filter(x => x.level < level);
        stack.push({ level, text: plain(h[2]), used: false });
        section = null; cur = null; pending = {}; intro = [];
        continue;
      }

      const meta = plain(line.replace(/^[-*+>]\s+/, '')).match(META);
      if (meta && (!section || section === 'ingredients' && /^(portion|person|serv)/i.test(meta[1]))) {
        applyMeta(section ? cur : pending, meta[1], meta[2]);
        continue;
      }

      if (!section) {
        if (line && !/^!\[/.test(line)) intro.push(plain(line));
        continue;
      }

      if (section === 'notes') { cur.notes.push(plain(line)); continue; }
      if (!line) continue;
      if (bold) { cur[section].push('### ' + plain(bold[2]).replace(/:$/, '')); continue; }
      if (/^\|?\s*:?-{3,}/.test(line)) continue;
      let item = line.startsWith('|')
        ? line.split('|').map(c => c.trim()).filter(Boolean).join(' ')
        : line.replace(/^([-*+•]\s+(\[[ xX]?\]\s*)?|\d{1,2}[.)]\s+|\[[ xX]?\]\s*|>\s*)/, '');
      item = plain(item);
      // Eingerückte Listenpunkte in der Zubereitung sind Unterschritte
      if (item && section === 'steps' && cur.steps.length && /^(\s{2,}|\t)\s*([-*+•]|\d{1,2}[.)]|[a-z]\))\s+/.test(raw)) {
        item = '- ' + item.replace(/^[a-z]\)\s+/, '');
      }
      if (item) cur[section].push(item);
    }
    dropUnused();

    return {
      recipes: recipes.map(r => normalize({
        ...r,
        ingredients: r.ingredients.join('\n'),
        steps: r.steps.join('\n'),
        notes: r.notes.join('\n').replace(/\n{3,}/g, '\n\n')
      })).map(r => ({ ...r, id: '' })),
      skipped
    };
  }

  function parseJSON(text) {
    const data = JSON.parse(String(text).replace(/^﻿/, ''));
    const list = Array.isArray(data) ? data : data && Array.isArray(data.recipes) ? data.recipes : null;
    if (!list || !list.every(r => r && typeof r === 'object' && typeof r.title === 'string')) {
      throw new Error('Keine Rezeptdatei');
    }
    return { recipes: list.map(normalize), skipped: [] };
  }

  /* ---------- ZIP lesen (Notion-Export, auch verschachtelt) ---------- */

  async function unzip(buffer, depth = 0) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw new Error('ZIP-Datei nicht lesbar');
    const count = view.getUint16(end + 10, true);
    let p = view.getUint32(end + 16, true);
    const out = [];
    for (let n = 0; n < count; n++) {
      if (view.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP-Datei beschädigt');
      const method = view.getUint16(p + 10, true);
      const size = view.getUint32(p + 20, true);
      const nameLen = view.getUint16(p + 28, true);
      const extraLen = view.getUint16(p + 30, true);
      const commentLen = view.getUint16(p + 32, true);
      const local = view.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commentLen;
      if (!/\.(md|markdown|json|zip)$/i.test(name) || name.startsWith('__MACOSX')) continue;
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      let data = bytes.slice(start, start + size);
      if (method === 8) {
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        data = new Uint8Array(await new Response(stream).arrayBuffer());
      } else if (method !== 0) throw new Error('ZIP-Kompression nicht unterstützt');
      if (/\.zip$/i.test(name)) {
        if (depth < 2) out.push(...await unzip(data.buffer, depth + 1));
      } else out.push({ name, text: new TextDecoder().decode(data) });
    }
    return out;
  }

  const stripNotionId = s => s.replace(/[ _-]+[0-9a-f]{32}(_all)?$/i, '').trim();

  function parseFile(name, text) {
    if (/\.json$/i.test(name)) return parseJSON(text);
    const parts = name.split('/');
    const title = stripNotionId(parts.pop().replace(/\.(md|markdown|txt)$/i, ''));
    const folder = stripNotionId(parts.pop() || '');
    return parseMarkdown(text, { title, category: folder && !GENERIC.test(folder) ? folder : '' });
  }

  /* ---------- Export ---------- */

  function toMarkdown(list) {
    return list.map(r => {
      const out = ['# ' + r.title, '', 'Kategorie: ' + r.category];
      if (r.servings) out.push('Portionen: ' + r.servings);
      if (r.time) out.push('Zeit: ' + r.time);
      if (r.tags) out.push('Tags: ' + r.tags);
      if (r.effort) out.push('Aufwand: ' + r.effort);
      if (r.hint) out.push('Wichtig: ' + r.hint.replace(/\n/g, ' '));
      const block = (heading, body, bullet) => {
        out.push('', '## ' + heading, '');
        let n = 0;
        for (const l of body.split('\n').map(x => x.trim()).filter(Boolean)) {
          const g = groupName(l);
          if (g !== null) { out.push('', '### ' + g); n = 0; }
          else if (!bullet && l.startsWith('- ')) out.push('   ' + l);
          else out.push((bullet || ++n + '.') + ' ' + l);
        }
      };
      block('Zutaten', r.ingredients, '-');
      block('Zubereitung', r.steps, '');
      if (r.notes) out.push('', '## Notizen', '', r.notes);
      return out.join('\n');
    }).join('\n\n---\n\n') + '\n';
  }

  const toJSON = list => JSON.stringify({ app: 'rezeptbuch', version: 1, recipes: list }, null, 2);

  /* Zwischenüberschrift: "### Sauce" oder "Sauce:" */
  function groupName(line) {
    const m = line.match(/^#{1,6}\s*(.*)$/) || line.match(/^([^\d-].{0,40}):$/);
    return m ? m[1].replace(/:$/, '') : null;
  }

  /* ---------- Mengen umrechnen ---------- */

  const FRAC = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': .125 };
  const NUM = '(?:\\d+\\s*[½¼¾⅓⅔⅛]|\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔⅛])';
  const LEAD = new RegExp('^((?:ca\\.?|etwa)\\s*)?(' + NUM + ')(?:(\\s*(?:-|–|bis)\\s*)(' + NUM + '))?', 'i');

  function toNumber(s) {
    let m;
    if ((m = s.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/))) return +m[1] + FRAC[m[2]];
    if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
    if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
    if (FRAC[s]) return FRAC[s];
    // "1.000" als Tausender lesen
    if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) return +s.replace('.', '');
    return +s.replace(',', '.');
  }

  const fmt = n => n.toLocaleString('de-DE', { maximumFractionDigits: n >= 10 ? 0 : 2, useGrouping: false });

  function scaleLine(line, factor) {
    if (factor === 1) return line;
    return line.replace(LEAD, (all, pre, a, sep, b) => {
      const x = toNumber(a);
      if (!isFinite(x)) return all;
      return (pre || '') + fmt(x * factor) + (b ? sep + fmt(toNumber(b) * factor) : '');
    });
  }

  /* ---------- Sync: Stände zweier Geräte zusammenführen ---------- */

  const TOMBSTONE_DAYS = 180;

  // Pro Rezept gewinnt die neuere Fassung. Gelöschte Rezepte merkt sich "deleted" (id -> Zeitpunkt).
  // Wurde ein Rezept nach dem Löschen erneut bearbeitet oder importiert, bleibt es erhalten.
  function mergeData(a, b) {
    const deleted = { ...(a.deleted || {}) };
    for (const [id, t] of Object.entries(b.deleted || {})) deleted[id] = Math.max(deleted[id] || 0, Number(t) || 0);
    const best = new Map();
    for (const r of [...(a.recipes || []), ...(b.recipes || []).map(normalize)]) {
      const cur = best.get(r.id);
      if (!cur || r.updatedAt > cur.updatedAt) best.set(r.id, r);
    }
    const recipes = [];
    for (const r of best.values()) {
      if ((deleted[r.id] || 0) >= r.updatedAt) continue;
      delete deleted[r.id];
      recipes.push(r);
    }
    const limit = Date.now() - TOMBSTONE_DAYS * 864e5;
    for (const id of Object.keys(deleted)) if (deleted[id] < limit) delete deleted[id];
    // Feste Reihenfolge, damit gleiche Stände auf jedem Gerät gleich aussehen
    recipes.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    return { recipes, deleted: Object.fromEntries(Object.entries(deleted).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) };
  }

  const api = { NO_CAT, OTHER, GROUPS, CATEGORIES, TAGS, TAG_GROUPS, groupOf, tagList, compareCategories, newId, normalize, parseMarkdown, parseJSON, parseFile, unzip, toMarkdown, toJSON, groupName, scaleLine, mergeData };
  if (typeof module !== 'undefined') module.exports = api;
  else root.RB = api;
})(globalThis);
