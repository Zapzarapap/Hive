// Grocery categories in typical supermarket walking order, plus a German
// keyword classifier. Learned overrides (from prefs) always win.

export const CATEGORIES = [
  { id: 'produce', name: 'Obst & Gemüse', icon: 'produce' },
  { id: 'bakery', name: 'Brot & Backwaren', icon: 'bakery' },
  { id: 'meat', name: 'Fleisch & Fisch', icon: 'meat' },
  { id: 'dairy', name: 'Milch, Käse & Eier', icon: 'dairy' },
  { id: 'pantry', name: 'Vorrat & Konserven', icon: 'pantry' },
  { id: 'spices', name: 'Gewürze & Backen', icon: 'spices' },
  { id: 'frozen', name: 'Tiefkühl', icon: 'frozen' },
  { id: 'sweets', name: 'Süßes & Snacks', icon: 'sweets' },
  { id: 'drinks', name: 'Getränke', icon: 'drinks' },
  { id: 'care', name: 'Drogerie', icon: 'care' },
  { id: 'household', name: 'Haushalt', icon: 'household' },
  { id: 'other', name: 'Sonstiges', icon: 'bag' },
];
export const CAT = Object.fromEntries(CATEGORIES.map((c, i) => [c.id, { ...c, index: i }]));

const KW = {
  produce: 'apfel äpfel birne banane bananen orange orangen mandarine clementine zitrone zitronen limette limetten traube trauben beere beeren erdbeere himbeere heidelbeere blaubeere brombeere kirsche kirschen pfirsich nektarine aprikose pflaume zwetschge melone ananas mango kiwi avocado granatapfel feige grapefruit papaya maracuja salat eisberg rucola feldsalat spinat tomate tomaten gurke gurken paprika zucchini aubergine karotte karotten möhre möhren kartoffel kartoffeln süßkartoffel zwiebel zwiebeln knoblauch lauch porree sellerie fenchel brokkoli blumenkohl kohl kohlrabi rosenkohl wirsing weißkohl rotkohl spargel pilze champignon champignons radieschen rettich rote bete kürbis mais ingwer petersilie basilikum schnittlauch dill koriander minze rosmarin thymian kräuter frühlingszwiebel lauchzwiebel chili obst gemüse erbsenschoten bohnen pastinake rhabarber hokkaido pak choi datteln physalis schalotte schalotten ruccola rucola zuckerschoten mangold grünkohl spitzkohl chinakohl pflaumen pilz suppengrün kaki litschi lychee babyspinat cranberries',
  bakery: 'brot brötchen semmel semmeln baguette toast toastbrot vollkornbrot laugen brezel breze croissant croissants bagel ciabatta knäckebrot zwieback kuchen torte muffin muffins wrap wraps tortilla tortillas fladenbrot pita hefezopf berliner buns pumpernickel schwarzbrot mischbrot aufbackbrötchen brioche stollen',
  meat: 'fleisch hack hackfleisch rinderhack hähnchen hühnchen huhn hähnchenbrust pute putenbrust schnitzel steak rind rindfleisch schwein schweinefleisch kotelett gulasch wurst würstchen bratwurst wiener salami schinken speck bacon leberwurst aufschnitt lachs thunfisch fisch forelle garnelen shrimps scampi kabeljau seelachs hering frikadelle ente lamm chorizo mortadella rouladen roulade leberkäse cevapcici merguez mett hackepeter räucherlachs geflügel filet kassler wienerle krakauer gyros dönerfleisch hähnchenschenkel hähnchenkeulen keulen',
  dairy: 'milch vollmilch hafermilch haferdrink sojamilch mandelmilch butter käse gouda emmentaler parmesan mozzarella feta halloumi frischkäse quark joghurt jogurt skyr sahne schmand saure crème creme fraiche fraîche mascarpone ricotta buttermilch kefir ei eier margarine pudding hüttenkäse camembert brie burrata cheddar raclette raclettekäse schafskäse ziegenkäse kondensmilch kaffeesahne kräuterbutter grießpudding sojajoghurt milchreis',
  pantry: 'nudeln pasta spaghetti penne fusilli lasagne reis risotto couscous bulgur quinoa linsen kichererbsen bohnen dose dosen konserve passata tomatenmark pesto öl olivenöl rapsöl essig balsamico senf ketchup mayo mayonnaise soße sauce sojasauce brühe bouillon müsli haferflocken cornflakes honig marmelade nutella aufstrich erdnussbutter mehl tee kaffee kakao nüsse mandeln walnüsse cashew rosinen oliven mais kidneybohnen dosentomaten sonnenblumenöl kokosöl kaffeebohnen espresso tortellini ravioli spätzle gnocchi kokosmilch sauerkraut gewürzgurken essiggurken apfelmus ahornsirup chiasamen leinsamen sonnenblumenkerne kürbiskerne semmelbrösel paniermehl grieß polenta fertigsuppe tütensuppe suppe currypaste tahini hummus mandelmus reiswaffeln mandelkerne dosenmais brühwürfel kapern sardellen sardinen pinienkerne trockenobst',
  spices: 'salz pfeffer paprikapulver curry zimt muskat oregano gewürz gewürze zucker puderzucker vanille vanillezucker backpulver hefe natron speisestärke gelatine kurkuma kreuzkümmel chiliflocken lorbeer lorbeerblätter brühpulver gemüsebrühpulver knoblauchpulver zwiebelpulver backkakao kuvertüre streusel lebensmittelfarbe agavendicksaft dicksaft provence kardamom nelken anis sternanis safran garam masala',
  frozen: 'tk tiefkühl pizza eis eiscreme pommes fischstäbchen tiefkühlgemüse rahmspinat vanilleeis kroketten eiswürfel blätterteig rösti tiefkühlbeeren tiefkühlpizza',
  sweets: 'schokolade schoki chips gummibärchen bonbons kekse cookies keks süßigkeiten riegel popcorn salzstangen cracker erdnüsse lakritz praline pralinen kaugummi haribo waffeln studentenfutter nachos flips erdnussflips marzipan lebkuchen spekulatius dominosteine fruchtgummi weingummi',
  drinks: 'wasser mineralwasser sprudel saft orangensaft apfelsaft cola limo limonade bier wein sekt prosecco schorle eistee energy mate tonic gin rum vodka whisky sirup radler fanta sprite spezi ginger ale smoothie kombucha kaffeekapseln multivitaminsaft traubensaft cider aperol',
  care: 'zahnpasta zahnbürste zahnseide shampoo duschgel spülung seife deo deodorant creme sonnencreme rasierer rasierschaum tampons binden watte wattestäbchen taschentücher pflaster bodylotion lotion haargel parfum make-up abschminktücher kontaktlinsen rasierklingen slipeinlagen wattepads handcreme gesichtscreme tagescreme nachtcreme haarspray haarshampoo mundspülung nagellackentferner windeln feuchttücher lippenpflege labello ibuprofen paracetamol aspirin kondome zahnbürstenköpfe',
  household: 'klopapier toilettenpapier küchenrolle küchenpapier spülmittel spüli spülmaschinentabs tabs waschmittel weichspüler müllbeutel mülltüten alufolie frischhaltefolie backpapier schwamm schwämme putzmittel reiniger glasreiniger batterien glühbirne kerzen servietten gefrierbeutel entkalker lappen klarspüler spülmaschinensalz geschirrspültabs mikrofasertuch tücher kaffeefilter teelichter zahnstocher grillkohle anzünder müllsäcke staubsaugerbeutel handseife vollwaschmittel colorwaschmittel feinwaschmittel',
};

const exact = new Map();
const parts = [];
for (const [cat, words] of Object.entries(KW)) {
  for (const w of words.split(/\s+/)) {
    if (!w) continue;
    if (!exact.has(w)) exact.set(w, cat);
    if (w.length >= 4) parts.push([w, cat]);
  }
}
parts.sort((a, b) => b[0].length - a[0].length);

const FROZEN_W = new Set(['tk', 'tiefkühl', 'tiefgekühlt', 'tiefgekühlte', 'gefroren', 'gefrorene']);
const TIN_W = new Set(['dose', 'dosen', 'konserve', 'gehackte', 'passierte', 'geschälte', 'stückige', 'eingelegte']);
const DRIED_W = new Set(['getrocknet', 'getrocknete', 'gemahlen', 'gemahlener', 'gemahlene']);
const HERBS = new Set('basilikum petersilie schnittlauch dill koriander minze rosmarin thymian kräuter oregano chili pfeffer kümmel ingwer knoblauch zwiebeln'.split(' '));

export function normalize(name) {
  return name.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function classify(name, learned = {}) {
  const n = normalize(name);
  if (!n) return 'other';
  if (learned[n]) return learned[n];
  if (exact.has(n)) return exact.get(n);
  const words = n.split(' ');
  // a few words decide the aisle on their own: "TK Spinat", "Mais aus der Dose", "Basilikum getrocknet"
  if (words.some(w => FROZEN_W.has(w))) return 'frozen';
  if (words.some(w => TIN_W.has(w))) return 'pantry';
  if (words.some(w => DRIED_W.has(w))) return words.some(w => HERBS.has(w)) ? 'spices' : 'pantry';
  // last word of a phrase usually carries the noun ("griechischer joghurt")
  for (let i = words.length - 1; i >= 0; i--) if (exact.has(words[i])) return exact.get(words[i]);
  // compounds: "vollkornnudeln" ends with "nudeln", "hähnchenschenkel" starts with "hähnchen"
  for (const [w, cat] of parts) if (n.endsWith(w)) return cat;
  for (const [w, cat] of parts) if (n.includes(w)) return cat;
  return 'other';
}

// "2 Milch", "Milch 2x", "500g Hack", "3 x Äpfel"
export function parseEntry(raw) {
  let s = raw.trim().replace(/\s+/g, ' ');
  let qty = '';
  const unit = '(?:x|stk|stück|g|kg|ml|l|pck|pkg|packung|packungen|dosen?|flaschen?|bund|becher|gläser|glas)';
  let m = s.match(new RegExp(`^(\\d+(?:[.,]\\d+)?\\s*${unit}?\\.?)\\s+(.+)$`, 'i'));
  if (m) { qty = m[1]; s = m[2]; }
  else if ((m = s.match(new RegExp(`^(.+?)\\s+(\\d+(?:[.,]\\d+)?\\s*${unit}?\\.?)$`, 'i')))) { s = m[1]; qty = m[2]; }
  qty = qty.replace(/\s+/g, '').replace(/^(\d+)x$/i, '$1×').replace(/^(\d+)$/, '$1×');
  const name = s.charAt(0).toUpperCase() + s.slice(1);
  return { name, qty };
}
