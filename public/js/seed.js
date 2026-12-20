import * as db from './db.js';
import { classify } from './categories.js';

const pts = (list) => list.map(([text, level = 0, done = false]) => ({ id: db.uid(), text, level, done }));

// Example content is marked with `seed` so it can be removed again in one go.
const mk = (type, parent, props) => db.create(type, parent, { ...props, seed: true });

export function seedExamples() {
  const wood = mk('group', null, { title: 'Holzprojekte', icon: 'wood', color: 'clay', order: 1, pinned: false });
  const bench = mk('group', wood.id, { title: 'Werkbank', icon: 'hammer', color: 'amber', order: 1 });
  mk('note', bench.id, {
    title: 'Werkbank für die Garage',
    data: {
      body: 'Massive Platte aus Buche, ca. 180 × 70 cm. Höhe auf Handgelenk abstimmen (≈ 92 cm).',
      points: pts([
        ['Material', 0], ['Buche Leimholz 40 mm', 1, true], ['Kanthölzer 70 × 70 für Beine', 1], ['Schrauben 6 × 120', 1],
        ['Bauschritte', 0], ['Gestell verleimen', 1], ['Platte ölen (2 Schichten)', 1], ['Vorderzange montieren', 1],
      ]),
    },
  });
  mk('note', wood.id, {
    title: 'Schneidebrett mit Saftrille',
    pinned: true,
    data: { body: 'Stirnholz-Muster aus Nuss und Ahorn. Geschenk für Mama.', points: pts([['Holz zuschneiden', 0, true], ['Streifen verleimen', 0], ['Saftrille fräsen', 0], ['Mit Leinöl behandeln', 0]]) },
  });
  mk('board', wood.id, {
    title: 'Ideen',
    data: {
      view: 'board',
      cards: [
        { text: 'Hochbeet aus Lärche', x: 0, y: 0, color: 'mint' },
        { text: 'Regal für die Werkstatt, Wandmontage mit French Cleats', x: 240, y: 30, color: 'sun' },
        { text: 'Vogelhaus mit den Kindern bauen', x: 30, y: 170, color: 'peach' },
        { text: 'Japanische Zugsäge ausprobieren?', x: 270, y: 200, color: 'sky' },
      ].map((c, i) => ({ ...c, id: db.uid(), w: 210, z: i + 1, created: Date.now() - i * 1000 })),
    },
  });

  const items = ['Bananen', 'Tomaten', 'Rucola', '2 Milch', 'Feta', 'Eier', 'Vollkornbrot', 'Hähnchenbrust', 'Spaghetti', 'Passata', 'Zahnpasta', 'Küchenrolle'];
  mk('list', null, {
    title: 'Wocheneinkauf',
    pinned: true,
    data: {
      items: items.map((raw, i) => {
        const m = raw.match(/^(\d+)\s+(.*)$/);
        const name = m ? m[2] : raw;
        return { id: db.uid(), name, qty: m ? m[1] + '×' : '', cat: classify(name), done: i === 0 || i === 6, added: Date.now() + i, doneAt: Date.now() };
      }),
    },
  });
  mk('board', null, {
    title: 'Braindump',
    data: {
      view: 'list',
      cards: ['Podcast über Holzverbindungen anhören', 'Geburtstag Lena: Kochkurs verschenken?', 'Fahrrad zur Inspektion bringen', 'Idee: kleine Werkstatt-Website'].map((text, i) => ({ id: db.uid(), text, x: (i % 4) * 238, y: 0, w: 210, color: ['sun', 'rose', 'sky', 'lilac'][i], z: i + 1, created: Date.now() - i * 60000 })),
    },
  });
}

const LEGACY_TITLES = new Set(['Holzprojekte', 'Werkbank', 'Werkbank für die Garage', 'Schneidebrett mit Saftrille', 'Ideen', 'Wocheneinkauf', 'Braindump']);
// Example items, including ones created before they were marked: same titles,
// created within a few seconds of the example note "Werkbank für die Garage".
export function seedItems() {
  const all = db.all();
  const anchors = all.filter(i => i.type === 'note' && i.title === 'Werkbank für die Garage').map(i => i.created);
  const isSeed = it => it.seed || (LEGACY_TITLES.has(it.title) && anchors.some(t => Math.abs(it.created - t) < 5000));
  const seeds = all.filter(isSeed);
  const ids = new Set(seeds.map(i => i.id));
  const hasOwn = id => all.some(c => c.parent === id && (!ids.has(c.id) || hasOwn(c.id)));
  // keep a sample group if something of your own lives inside it
  return seeds.filter(it => it.type !== 'group' || !hasOwn(it.id));
}
export function removeSeeds() {
  const list = seedItems();
  const ids = list.flatMap(it => db.get(it.id) ? db.remove(it.id) : []);
  return ids;
}
