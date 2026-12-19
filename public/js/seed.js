import * as db from './db.js';
import { classify } from './categories.js';

const pts = (list) => list.map(([text, level = 0, done = false]) => ({ id: db.uid(), text, level, done }));

export function seedExamples() {
  const wood = db.create('group', null, { title: 'Holzprojekte', icon: '🪵', color: 'clay', order: 1, pinned: false });
  const bench = db.create('group', wood.id, { title: 'Werkbank', icon: '🔨', color: 'amber', order: 1 });
  db.create('note', bench.id, {
    title: 'Werkbank für die Garage',
    data: {
      body: 'Massive Platte aus Buche, ca. 180 × 70 cm. Höhe auf Handgelenk abstimmen (≈ 92 cm).',
      points: pts([
        ['Material', 0], ['Buche Leimholz 40 mm', 1, true], ['Kanthölzer 70 × 70 für Beine', 1], ['Schrauben 6 × 120', 1],
        ['Bauschritte', 0], ['Gestell verleimen', 1], ['Platte ölen (2 Schichten)', 1], ['Vorderzange montieren', 1],
      ]),
    },
  });
  db.create('note', wood.id, {
    title: 'Schneidebrett mit Saftrille',
    pinned: true,
    data: { body: 'Stirnholz-Muster aus Nuss und Ahorn. Geschenk für Mama.', points: pts([['Holz zuschneiden', 0, true], ['Streifen verleimen', 0], ['Saftrille fräsen', 0], ['Mit Leinöl behandeln', 0]]) },
  });
  db.create('board', wood.id, {
    title: 'Ideen',
    data: {
      view: 'board',
      cards: [
        { text: 'Hochbeet aus Lärche 🌱', x: 0, y: 0, color: 'mint' },
        { text: 'Regal für die Werkstatt, Wandmontage mit French Cleats', x: 240, y: 30, color: 'sun' },
        { text: 'Vogelhaus mit den Kindern bauen', x: 30, y: 170, color: 'peach' },
        { text: 'Japanische Zugsäge ausprobieren?', x: 270, y: 200, color: 'sky' },
      ].map((c, i) => ({ ...c, id: db.uid(), w: 210, z: i + 1, created: Date.now() - i * 1000 })),
    },
  });

  const items = ['Bananen', 'Tomaten', 'Rucola', '2 Milch', 'Feta', 'Eier', 'Vollkornbrot', 'Hähnchenbrust', 'Spaghetti', 'Passata', 'Zahnpasta', 'Küchenrolle'];
  db.create('list', null, {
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
  db.create('board', null, {
    title: 'Braindump',
    data: {
      view: 'list',
      cards: ['Podcast über Holzverbindungen anhören', 'Geburtstag Lena: Kochkurs verschenken?', 'Fahrrad zur Inspektion bringen', 'Idee: kleine Werkstatt-Website'].map((text, i) => ({ id: db.uid(), text, x: (i % 4) * 238, y: 0, w: 210, color: ['sun', 'rose', 'sky', 'lilac'][i], z: i + 1, created: Date.now() - i * 60000 })),
    },
  });
}
