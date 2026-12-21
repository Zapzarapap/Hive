// From the Rezepte app (github.com/Zapzarapap/Rezepte), only the last line differs so it loads as a module. Both apps read and merge the same data.
/* Bausteine für "Entdecken". Alle Mengen gelten für 2 Portionen, die Menge steht vorne.
   Neuen Baustein ergänzen: Eintrag in die passende Liste, danach tests im Browser prüfen.
   Methoden: topf, pfanne (auch Wok), airfryer, ofen, reiskocher, schuessel, kalt. min = Minuten. */
(function (root) {
  'use strict';
  const m = (min, text) => ({ min, text });

  const WORLDS = { mild: 'Cremig & mild', med: 'Mediterran', asia: 'Asiatisch', ost: 'Osteuropäisch' };
  const FORMS = {
    teller: ['Teller', 'alles getrennt gegart und angerichtet'],
    pfanne: ['Pfanne', 'in Etappen gebraten, zusammen geschwenkt'],
    ofen: ['Ofenblech', 'aufs Blech, Soße separat'],
    wok: ['Wok', 'kleine Stücke, schnelle Soße'],
    wrap: ['Wrap / Fladen', 'gefüllt und gerollt'],
    salat: ['Salat', 'lauwarm oder kalt, mit Dressing']
  };

  const base = (id, name, category, tags, forms, ing, methods, worlds = '') => ({ id, name, category, tags, forms: forms.split(' '), ing, methods, worlds: worlds.split(' ').filter(Boolean) });
  const BASES = [
    base('reis', 'Reis', 'Reis & Getreide', 'Reis', 'teller pfanne wok ofen salat', ['150 g Reis'],
      { reiskocher: m(25, 'Reis waschen und im Reiskocher garen') }, 'asia med'),
    base('nudeln', 'Nudeln', 'Pasta', 'Nudeln', 'teller pfanne salat', ['200 g Nudeln'],
      { topf: m(18, 'Salzwasser aufkochen und die Nudeln nach Packung bissfest kochen. Eine Tasse Kochwasser aufheben') }, 'mild med'),
    base('dinkel', 'Dinkel- oder Vollkornnudeln', 'Pasta', 'Nudeln', 'teller pfanne salat', ['200 g Dinkel- oder Vollkornnudeln'],
      { topf: m(18, 'Salzwasser aufkochen und die Nudeln nach Packung bissfest kochen (früh probieren, sie kippen schnell ins Weiche). Eine Tasse Kochwasser aufheben') }, 'med'),
    base('asia', 'Asianudeln', 'Pasta', 'Nudeln', 'pfanne wok salat', ['180 g Asianudeln'],
      { topf: m(14, 'Asianudeln nach Packung garen, abgießen, kalt abspülen und mit etwas Öl mischen') }, 'asia'),
    base('gnocchi', 'Gnocchi', 'Kartoffeln & Gnocchi', 'Gnocchi', 'teller pfanne ofen', ['500 g Gnocchi (Kühlregal)'], {
      airfryer: m(14, 'Gnocchi mit etwas Öl mischen und bei 200 °C ca. 12 Minuten goldbraun backen, einmal schütteln'),
      pfanne: m(9, 'Gnocchi ungekocht in Öl und etwas Butter goldbraun braten, anfangs 3 Minuten nicht bewegen'),
      ofen: m(25, 'Gnocchi mit Öl und Salz mischen, aufs Blech geben und ca. 25 Minuten backen') }, 'mild med'),
    base('spaetzle', 'Spätzle oder Schupfnudeln', 'Kartoffeln & Gnocchi', 'Spätzle & Schupfnudeln', 'teller pfanne', ['400 g Spätzle oder Schupfnudeln (Kühlregal)'],
      { pfanne: m(8, 'Spätzle bzw. Schupfnudeln in etwas Butter goldgelb braten') }, 'ost mild'),
    base('salzkartoffeln', 'Salzkartoffeln', 'Kartoffeln & Gnocchi', 'Kartoffeln', 'teller salat', ['600 g Kartoffeln'],
      { topf: m(28, 'Kartoffeln schälen, in gleich große Stücke schneiden und in Salzwasser ca. 20 Minuten kochen') }, 'ost mild'),
    base('stampf', 'Kartoffelstampf', 'Kartoffeln & Gnocchi', 'Kartoffeln', 'teller', ['600 g Kartoffeln', '100 ml Milch', '1 EL Butter', 'Muskatnuss'],
      { topf: m(32, 'Kartoffeln schälen, würfeln und in Salzwasser ca. 20 Minuten weich kochen. Abgießen, mit warmer Milch, Butter und Muskat stampfen') }, 'ost mild'),
    base('pommes', 'Pommes', 'Kartoffeln & Gnocchi', 'Kartoffeln', 'teller ofen', ['600 g Kartoffeln'], {
      airfryer: m(30, 'Kartoffeln in Stifte schneiden, kurz wässern, gut trocknen, mit Öl mischen und bei 200 °C ca. 22 Minuten knusprig backen, zweimal schütteln. Zum Schluss salzen'),
      ofen: m(42, 'Kartoffeln in Stifte schneiden, trocknen, mit Öl mischen, aufs Blech geben und ca. 35 Minuten backen, einmal wenden. Zum Schluss salzen') }),
    base('ofenkartoffeln', 'Ofenkartoffeln', 'Kartoffeln & Gnocchi', 'Kartoffeln', 'teller ofen salat', ['600 g Kartoffeln', '1 TL Paprikapulver'], {
      airfryer: m(28, 'Kartoffeln in Spalten schneiden, mit Öl, Salz und Paprikapulver mischen und bei 190 °C ca. 22 Minuten backen, einmal schütteln'),
      ofen: m(40, 'Kartoffeln in Spalten schneiden, mit Öl, Salz und Paprikapulver mischen, aufs Blech geben und ca. 35 Minuten backen') }, 'ost med'),
    base('suesskartoffel', 'Süßkartoffel', 'Kartoffeln & Gnocchi', 'Kartoffeln', 'teller ofen salat', ['600 g Süßkartoffeln'], {
      airfryer: m(24, 'Süßkartoffeln würfeln, mit Öl und Salz mischen und bei 190 °C ca. 18 Minuten backen, einmal schütteln'),
      ofen: m(32, 'Süßkartoffeln würfeln, mit Öl und Salz mischen, aufs Blech geben und ca. 28 Minuten backen') }, 'med'),
    base('couscous', 'Couscous', 'Reis & Getreide', 'Couscous & Bulgur', 'teller pfanne ofen salat', ['150 g Couscous', '200 ml heiße Gemüsebrühe'],
      { schuessel: m(10, 'Couscous in einer Schüssel mit heißer Brühe übergießen, abgedeckt 5 Minuten quellen lassen und mit einer Gabel lockern') }, 'med'),
    base('bulgur', 'Bulgur', 'Reis & Getreide', 'Couscous & Bulgur', 'teller ofen salat', ['150 g Bulgur', '350 ml Gemüsebrühe'],
      { topf: m(18, 'Bulgur mit der Brühe aufkochen und bei kleiner Hitze zugedeckt ca. 12 Minuten quellen lassen') }, 'med'),
    base('wraps', 'Wraps', 'Snacks', 'Wraps', 'wrap', ['4 Wraps'],
      { kalt: m(3, 'Wraps kurz vor dem Füllen in der Mikrowelle erwärmen') }),
    base('fladen', 'Selbstgemachte Fladen', 'Snacks', 'Wraps', 'wrap teller', ['200 g Mehl', '150 g Joghurt', '1 TL Backpulver', '0,5 TL Salz'],
      { pfanne: m(15, 'Mehl, Joghurt, Backpulver und Salz verkneten, in 4 Stücke teilen, dünn ausrollen und in der heißen, leicht geölten Pfanne je 1–2 Minuten pro Seite backen. Unter einem Tuch warm halten') }, 'med')
  ];

  const protein = (id, name, tags, forms, ing, prefer, methods, worlds = '') => ({ id, name, tags, forms: forms.split(' '), ing, prefer, methods, worlds: worlds.split(' ').filter(Boolean) });
  const PROTEINS = [
    protein('brust', 'Hähnchenbrust', 'Hähnchen', 'teller pfanne ofen wok wrap salat', ['300 g Hähnchenbrust'],
      { teller: 'pfanne airfryer', pfanne: 'stuecke', ofen: 'ofen', wok: 'stuecke', wrap: 'airfryer stuecke', salat: 'airfryer stuecke' }, {
        pfanne: m(14, 'Hähnchenbrust waagerecht halbieren, würzen und je Seite 4–5 Minuten braten, bis sie innen nicht mehr rosa ist (75 °C). Kurz ruhen lassen'),
        stuecke: m(10, 'Hähnchenbrust in Streifen schneiden, würzen und 6–8 Minuten braten, bis sie durch ist'),
        airfryer: m(22, 'Hähnchenbrust mit Öl und Gewürzen einreiben und bei 180 °C ca. 16–18 Minuten garen (75 °C innen). Kurz ruhen lassen, dann aufschneiden'),
        ofen: m(28, 'Hähnchenbrust mit Öl und Gewürzen einreiben, mit aufs Blech legen und ca. 22–25 Minuten garen (75 °C innen)') }),
    protein('keule', 'Hähnchenoberkeule', 'Hähnchen', 'teller pfanne ofen wok wrap salat', ['350 g Hähnchenoberkeule (ohne Knochen)'],
      { teller: 'pfanne airfryer', pfanne: 'stuecke', ofen: 'ofen', wok: 'stuecke', wrap: 'airfryer stuecke', salat: 'airfryer stuecke' }, {
        pfanne: m(17, 'Oberkeulen würzen, scharf anbraten und bei mittlerer Hitze je Seite 6–7 Minuten durchgaren (mindestens 75 °C)'),
        stuecke: m(12, 'Oberkeulen in mundgerechte Stücke schneiden, würzen und 8–10 Minuten braten, bis sie durch sind'),
        airfryer: m(24, 'Oberkeulen mit Öl und Gewürzen einreiben und bei 190 °C ca. 18 Minuten garen, einmal wenden (mindestens 75 °C)'),
        ofen: m(37, 'Oberkeulen mit Öl und Gewürzen einreiben, mit aufs Blech legen und ca. 32 Minuten garen') }),
    protein('rind', 'Rinderhack', 'Rind', 'teller pfanne wok wrap salat', ['300 g Rinderhack'],
      { teller: 'pfanne', pfanne: 'pfanne', wok: 'pfanne', wrap: 'pfanne', salat: 'pfanne' },
      { pfanne: m(11, 'Rinderhack in heißem Öl krümelig anbraten, erst wenden, wenn es Farbe hat, und durchgaren. Würzen') }),
    protein('gemischt', 'Gemischtes Hack', 'Rind, Schwein', 'teller pfanne wok wrap salat', ['300 g gemischtes Hackfleisch'],
      { teller: 'pfanne', pfanne: 'pfanne', wok: 'pfanne', wrap: 'pfanne', salat: 'pfanne' },
      { pfanne: m(11, 'Gemischtes Hack krümelig und kräftig anbraten und vollständig durchgaren. Würzen') }),
    protein('baellchen', 'Hackbällchen', 'Rind, Schwein', 'teller pfanne ofen wrap', ['300 g gemischtes Hackfleisch', '1 Ei', '3 EL Semmelbrösel'],
      { teller: 'airfryer pfanne', pfanne: 'pfanne', ofen: 'ofen', wrap: 'airfryer pfanne' }, {
        pfanne: m(20, 'Hack mit Ei, Bröseln, Salz und Pfeffer verkneten, kleine Bällchen formen und rundum ca. 12 Minuten braten, bis sie durch sind'),
        airfryer: m(22, 'Hack mit Ei, Bröseln, Salz und Pfeffer verkneten, Bällchen formen und bei 180 °C ca. 12–14 Minuten garen'),
        ofen: m(30, 'Hack mit Ei, Bröseln, Salz und Pfeffer verkneten, Bällchen formen, mit aufs Blech setzen und ca. 22 Minuten backen') }, 'med ost'),
    protein('lachs', 'Lachs', 'Fisch, Lachs', 'teller pfanne ofen wrap salat', ['250 g Lachsfilet'],
      { teller: 'airfryer pfanne', pfanne: 'pfanne', ofen: 'ofen', wrap: 'airfryer pfanne', salat: 'airfryer pfanne' }, {
        pfanne: m(10, 'Lachs trocken tupfen, salzen, auf der Hautseite ca. 5 Minuten braten, wenden und 2–3 Minuten fertig garen. Herausnehmen'),
        airfryer: m(15, 'Lachs mit Öl, Salz und Pfeffer bei 180 °C ca. 10–12 Minuten garen'),
        ofen: m(18, 'Lachs mit Öl, Salz und Pfeffer mit aufs Blech legen und ca. 14 Minuten garen') }, 'med asia mild'),
    protein('steak', 'Steak / Grillgut', 'Rind', 'teller wok wrap salat', ['300 g Steak (oder Grillfleisch nach Wahl)'],
      { teller: 'pfanne', wok: 'stuecke', wrap: 'pfanne', salat: 'pfanne' }, {
        pfanne: m(13, 'Steak trocken tupfen, salzen und in sehr heißer Pfanne je nach Dicke 2–4 Minuten pro Seite braten. 5 Minuten ruhen lassen und quer zur Faser aufschneiden. Anderes Grillgut vollständig durchgaren'),
        stuecke: m(6, 'Steak in dünne Streifen quer zur Faser schneiden und portionsweise ganz kurz sehr heiß braten') }),
    protein('hirtenkaese', 'Hirtenkäse', 'Fleischlos', 'teller pfanne ofen wrap salat', ['200 g Hirtenkäse'],
      { teller: 'airfryer ofen', pfanne: 'kalt', ofen: 'ofen', wrap: 'kalt', salat: 'kalt' }, {
        airfryer: m(10, 'Hirtenkäse mit etwas Öl und Kräutern in einer kleinen Form bei 180 °C ca. 8 Minuten backen'),
        ofen: m(22, 'Hirtenkäse mit Öl und Kräutern mit aufs Blech setzen und ca. 18 Minuten backen'),
        kalt: m(2, 'Hirtenkäse grob zerbröseln und erst beim Anrichten darübergeben') }, 'med')
  ];

  const veg = (id, name, ing, methods, worlds = '') => ({ id, name, ing, methods, worlds: worlds.split(' ').filter(Boolean) });
  const VEG = [
    veg('brokkoli', 'Brokkoli', ['300 g Brokkoli'], {
      topf: m(5, 'Brokkoli in Röschen kochen, er soll noch Biss haben'),
      airfryer: m(15, 'Brokkoli in Röschen teilen, mit Öl und Salz bei 190 °C ca. 10 Minuten rösten'),
      pfanne: m(11, 'Brokkoli in Röschen anbraten, einen Schluck Wasser dazugeben und zugedeckt 5 Minuten bissfest garen'),
      ofen: m(23, 'Brokkoli in Röschen mit Öl und Salz mit aufs Blech geben, ca. 18 Minuten') }, 'asia mild'),
    veg('moehren', 'Möhren', ['300 g Möhren'], {
      topf: m(10, 'Möhren in Scheiben bissfest kochen'),
      airfryer: m(19, 'Möhren in Stifte schneiden, mit Öl und Salz bei 190 °C ca. 14 Minuten rösten'),
      pfanne: m(12, 'Möhren in dünne Scheiben schneiden, anbraten und mit einem Schluck Wasser zugedeckt bissfest garen'),
      ofen: m(32, 'Möhren in Stifte schneiden, mit Öl und Salz mit aufs Blech geben, ca. 28 Minuten') }, 'ost mild asia'),
    veg('blumenkohl', 'Blumenkohl', ['300 g Blumenkohl'], {
      topf: m(8, 'Blumenkohlröschen bissfest kochen'),
      airfryer: m(20, 'Blumenkohl in kleine Röschen teilen, mit Öl und Salz bei 200 °C ca. 15 Minuten rösten'),
      pfanne: m(13, 'Blumenkohl in kleine Röschen teilen, anbraten und mit einem Schluck Wasser zugedeckt garen'),
      ofen: m(29, 'Blumenkohlröschen mit Öl und Salz mit aufs Blech geben, ca. 25 Minuten') }, 'mild ost'),
    veg('mais', 'Mais', ['1 kleine Dose Mais'], {
      kalt: m(2, 'Mais abtropfen lassen'),
      pfanne: m(5, 'Mais abtropfen lassen und anrösten, bis er leicht Farbe bekommt'),
      airfryer: m(10, 'Mais abtropfen lassen, mit etwas Öl bei 200 °C ca. 8 Minuten rösten'),
      ofen: m(14, 'Mais abtropfen lassen und für die letzten 12 Minuten mit aufs Blech geben') }, 'med'),
    veg('erbsen', 'Erbsen', ['200 g TK-Erbsen'], {
      topf: m(4, 'TK-Erbsen 3–4 Minuten garen'),
      pfanne: m(5, 'TK-Erbsen mit einem Schluck Wasser heiß werden lassen') }, 'mild asia'),
    veg('bohnen', 'Grüne Bohnen', ['300 g grüne Bohnen (TK oder frisch)'], {
      topf: m(14, 'Bohnen putzen und in Salzwasser mindestens 10 Minuten kochen (roh sind sie giftig)'),
      pfanne: m(16, 'Bohnen putzen, mit 150 ml Wasser zugedeckt mindestens 12 Minuten sprudelnd garen (roh sind sie giftig), dann offen kurz anbraten') }, 'ost med'),
    veg('spitzkohl', 'Spitzkohl', ['0,5 Spitzkohl'], {
      kalt: m(6, 'Spitzkohl sehr fein schneiden, mit einer Prise Salz durchkneten'),
      pfanne: m(10, 'Spitzkohl in Streifen schneiden und scharf anbraten, bis die Ränder braun werden, er soll knackig bleiben'),
      ofen: m(22, 'Spitzkohl in Spalten schneiden, ölen, salzen und mit aufs Blech legen, ca. 18 Minuten') }, 'ost asia'),
    veg('zuckerschoten', 'Zuckerschoten', ['200 g Zuckerschoten'], {
      kalt: m(4, 'Zuckerschoten putzen und in feine Streifen schneiden'),
      topf: m(3, 'Zuckerschoten ganz kurz blanchieren'),
      pfanne: m(6, 'Zuckerschoten putzen und 3 Minuten knackig anbraten') }, 'asia'),
    veg('kohlrabi', 'Kohlrabi', ['1 Kohlrabi'], {
      kalt: m(5, 'Kohlrabi schälen und in feine Stifte schneiden'),
      topf: m(9, 'Kohlrabi würfeln und bissfest kochen'),
      pfanne: m(12, 'Kohlrabi in dünne Stifte schneiden, anbraten und mit einem Schluck Wasser kurz garen'),
      airfryer: m(20, 'Kohlrabi in Stifte schneiden, mit Öl und Salz bei 190 °C ca. 15 Minuten rösten'),
      ofen: m(29, 'Kohlrabi in Spalten mit Öl und Salz mit aufs Blech geben, ca. 25 Minuten') }, 'mild ost'),
    veg('kuerbis', 'Ofenkürbis', ['400 g Hokkaido-Kürbis'], {
      airfryer: m(22, 'Kürbis würfeln, mit Öl und Salz bei 190 °C ca. 16 Minuten rösten'),
      pfanne: m(15, 'Kürbis klein würfeln, anbraten und mit einem Schluck Wasser zugedeckt weich garen'),
      ofen: m(32, 'Kürbis in Spalten mit Öl und Salz mit aufs Blech geben, ca. 28 Minuten') }, 'med')
  ];

  const sauce = (id, family, name, worlds, min, ing, text, cold = false) => ({ id, family, name, worlds: worlds.split(' '), min, ing, text, cold });
  const SAUCES = [
    sauce('guacamole', 'Joghurt', 'Joghurt-Guacamole', 'med mild', 6, ['1 reife Avocado', '100 g Joghurt', '1 EL Zitronensaft'],
      ['Avocado zerdrücken, mit Joghurt, Zitronensaft, Salz und Pfeffer glatt rühren'], true),
    sauce('cocktail', 'Joghurt', 'Joghurt-Cocktailsoße', 'mild', 4, ['150 g Joghurt', '2 EL Ketchup', '1 EL Mayonnaise', '0,5 TL Paprikapulver'],
      ['Joghurt, Ketchup, Mayonnaise und Paprikapulver verrühren, salzen und pfeffern'], true),
    sauce('knoblauch', 'Joghurt', 'Knoblauch-Kräuter-Joghurt', 'med ost mild', 5, ['200 g Joghurt', '1 Knoblauchzehe', '1 Handvoll Kräuter'],
      ['Knoblauch reiben, Kräuter hacken und mit dem Joghurt verrühren, salzen. Kurz ziehen lassen'], true),
    sauce('zitrone', 'Joghurt', 'Zitronen-Joghurt', 'med mild asia', 4, ['200 g Joghurt', '0,5 Zitrone (Abrieb und Saft)', '1 TL Honig'],
      ['Joghurt mit Zitronenabrieb, etwas Saft, Honig und Salz verrühren'], true),
    sauce('tomate', 'Tomate', 'Tomatensoße', 'med', 18, ['1 Zwiebel', '1 Knoblauchzehe', '1 EL Tomatenmark', '400 g Polpa', '1 TL ital. Kräuter'],
      ['Zwiebel und Knoblauch anschwitzen, Tomatenmark kurz mitrösten, Polpa und Kräuter dazugeben', '12 Minuten offen einkochen lassen, mit Salz, Pfeffer und einer Prise Zucker abschmecken']),
    sauce('tomatesahne', 'Tomate', 'Tomaten-Sahne-Soße', 'med mild', 16, ['1 Zwiebel', '1 EL Tomatenmark', '300 g Polpa', '100 ml Sahne'],
      ['Zwiebel anschwitzen, Tomatenmark mitrösten, Polpa dazugeben und 8 Minuten einkochen', 'Sahne einrühren, kurz köcheln und abschmecken']),
    sauce('tomategemuese', 'Tomate', 'Tomatensoße mit püriertem Gemüse', 'med', 25, ['1 Zwiebel', '1 Möhre', '1 Stange Staudensellerie', '0,5 Paprika', '1 EL Tomatenmark', '300 g Polpa'],
      ['Gemüse grob schneiden und kräftig anrösten, Tomatenmark kurz mitrösten', 'Polpa dazugeben und zugedeckt 15 Minuten weich köcheln', 'Fein pürieren und abschmecken, bei Bedarf mit Wasser verdünnen oder offen einkochen']),
    sauce('zitroneparmesan', 'Sahne', 'Zitronen-Parmesan-Sahne', 'mild med', 10, ['1 Knoblauchzehe', '200 ml Sahne', '40 g Parmesan', '0,5 Zitrone (Abrieb)'],
      ['Knoblauch kurz anschwitzen, Sahne dazugeben und 4 Minuten einkochen', 'Parmesan und Zitronenabrieb einrühren, nicht mehr stark kochen. Abschmecken']),
    sauce('frischkaese', 'Sahne', 'Frischkäse-Kräuter-Soße', 'mild ost', 8, ['1 Schalotte', '100 g Kräuterfrischkäse', '100 ml Gemüsebrühe', '1 Handvoll Kräuter'],
      ['Schalotte anschwitzen, mit Brühe ablöschen und den Frischkäse einrühren', 'Sämig einköcheln, Kräuter unterheben und abschmecken']),
    sauce('paprikarahm', 'Sahne', 'Paprikarahm', 'ost mild', 14, ['1 Zwiebel', '1 EL Tomatenmark', '1 EL Paprikapulver edelsüß', '100 ml Brühe', '150 ml Sahne'],
      ['Zwiebel anschwitzen, Tomatenmark und Paprikapulver nur kurz mitrösten (verbrennt sonst bitter)', 'Mit Brühe ablöschen, Sahne dazugeben und 6 Minuten sämig einkochen. Abschmecken']),
    sauce('curry', 'Kokos', 'Kokos-Curry', 'asia mild', 15, ['1 Zwiebel', '1 Knoblauchzehe', '2 EL Tomatenmark', '1 EL Currypulver', '400 ml Kokosmilch'],
      ['Zwiebel und Knoblauch anschwitzen, Tomatenmark und Curry kurz mitrösten', 'Kokosmilch dazugeben, 8 Minuten einkochen und abschmecken. Nach Wunsch pürieren']),
    sauce('kokostomate', 'Kokos', 'Kokos-Tomaten-Soße', 'asia med mild', 14, ['1 Zwiebel', '1 Stück Ingwer', '200 g Polpa', '200 ml Kokosmilch'],
      ['Zwiebel und Ingwer anschwitzen, Polpa dazugeben und 5 Minuten einkochen', 'Kokosmilch einrühren, sämig köcheln und mit Salz und etwas Zucker abschmecken']),
    sauce('sojahonig', 'Asia', 'Soja-Honig-Knoblauch', 'asia', 6, ['4 EL Sojasauce', '1 EL Honig', '2 Knoblauchzehen', '100 ml Wasser', '2 TL Speisestärke'],
      ['Sojasauce, Honig, Wasser und Stärke glatt rühren', 'Knoblauch kurz anbraten, Mischung angießen und unter Rühren aufkochen, bis sie glänzt und andickt']),
    sauce('teriyaki', 'Asia', 'Teriyaki', 'asia', 7, ['4 EL Sojasauce', '2 EL Honig', '1 Stück Ingwer', '1 TL Sesamöl', '100 ml Wasser', '2 TL Speisestärke'],
      ['Ingwer reiben und mit Sojasauce, Honig, Wasser und Stärke verrühren', 'Unter Rühren aufkochen, bis die Soße andickt, vom Herd nehmen und das Sesamöl einrühren']),
    sauce('fivespice', 'Asia', 'Five-Spice-Soße', 'asia', 7, ['2 EL Sojasauce', '1 EL Hoisinsauce', '0,75 TL Five Spice', '200 ml Hühnerbrühe', '1 EL Speisestärke', '0,5 TL Sesamöl'],
      ['Soja, Hoisin, Five Spice, Brühe und Stärke glatt rühren', 'Aufkochen, bis die Soße sämig wird, dann das Sesamöl unterrühren']),
    sauce('cremebrokkoli', 'Gemüsecreme', 'Brokkolicreme', 'mild med', 20, ['300 g Brokkoli (für die Soße)', '1 Zwiebel', '1 Knoblauchzehe', '150 ml Gemüsebrühe', '80 g Frischkäse', '1 TL Zitronensaft'],
      ['Zwiebel und Knoblauch anschwitzen, klein geschnittenen Brokkoli und Brühe dazugeben, zugedeckt 12 Minuten weich garen', 'Mit Frischkäse und Zitronensaft sehr fein pürieren, abschmecken, Dicke mit Brühe oder Kochwasser anpassen']),
    sauce('cremekuerbis', 'Gemüsecreme', 'Möhren-Kürbis-Creme', 'asia mild', 24, ['1 Möhre', '250 g Hokkaido-Kürbis', '1 Zwiebel', '200 ml Gemüsebrühe', '100 ml Kokosmilch'],
      ['Zwiebel anschwitzen, Möhre und Kürbis klein würfeln, mit Brühe zugedeckt 15 Minuten weich garen', 'Mit Kokosmilch sehr fein pürieren und mit Salz, Pfeffer und etwas Zitrone abschmecken']),
    sauce('cremeblumenkohl', 'Gemüsecreme', 'Blumenkohlcreme', 'mild ost', 22, ['300 g Blumenkohl (für die Soße)', '1 Schalotte', '150 ml Gemüsebrühe', '80 ml Sahne', 'Muskatnuss'],
      ['Schalotte anschwitzen, klein geschnittenen Blumenkohl und Brühe dazugeben, zugedeckt 15 Minuten weich garen', 'Mit Sahne sehr fein pürieren und mit Salz, Pfeffer und Muskat abschmecken'])
  ];

  const top = (id, group, name, worlds, device, min, ing, text) => ({ id, group, name, worlds: worlds.split(' '), device, min, ing, text });
  const TOPPINGS = [
    top('broesel', 'knusprig', 'Butterbrösel', 'mild ost med', 'pfanne', 3, ['3 EL Semmelbrösel', '1 EL Butter'], 'Semmelbrösel in Butter goldbraun rösten, leicht salzen und beiseitestellen'),
    top('sesam', 'knusprig', 'Gerösteter Sesam', 'asia', 'pfanne', 3, ['2 EL Sesam'], 'Sesam ohne Fett rösten, bis er duftet, und beiseitestellen'),
    top('nuesse', 'knusprig', 'Geröstete Nüsse', 'med asia', 'pfanne', 4, ['40 g Nüsse oder Kerne'], 'Nüsse grob hacken, ohne Fett rösten und beiseitestellen'),
    top('roestzwiebeln', 'knusprig', 'Röstzwiebeln', 'ost mild', 'kalt', 1, ['4 EL Röstzwiebeln'], 'Röstzwiebeln bereitstellen'),
    top('croutons', 'knusprig', 'Knoblauch-Croutons', 'med', 'pfanne', 6, ['2 Scheiben Brot', '1 Knoblauchzehe'], 'Brot würfeln, in Öl mit angedrücktem Knoblauch knusprig braten, salzen und beiseitestellen'),
    top('eisberg', 'frisch', 'Gedresster Eisberg', 'mild asia', 'kalt', 5, ['0,25 Eisbergsalat', '1 TL Zitronensaft', '1 EL Öl'], 'Eisberg in Streifen schneiden und erst kurz vor dem Servieren mit Öl, Zitronensaft, Salz und einer Prise Zucker mischen'),
    top('gurke', 'frisch', 'Frische Gurke', 'mild asia med', 'kalt', 3, ['0,5 Salatgurke'], 'Gurke in dünne Scheiben schneiden und leicht salzen'),
    top('lauch', 'frisch', 'Frühlingszwiebeln', 'asia ost', 'kalt', 2, ['2 Frühlingszwiebeln'], 'Frühlingszwiebeln in feine Ringe schneiden'),
    top('kraeuter', 'frisch', 'Frische Kräuter', 'med ost mild', 'kalt', 2, ['1 Handvoll frische Kräuter'], 'Kräuter grob hacken'),
    top('zitronig', 'frisch', 'Zitrone', 'med mild asia', 'kalt', 1, ['0,5 Zitrone'], 'Zitrone in Spalten schneiden, Abrieb vorher über das Essen reiben'),
    top('pickles', 'wuerzig', 'Pickle-Zwiebeln', 'med ost', 'ziehen', 25, ['1 rote Zwiebel', '50 ml Essig', '50 ml Wasser', '1 TL Zucker', '0,5 TL Salz'], 'Zwiebel in feine Ringe schneiden, Essig, Wasser, Zucker und Salz heiß verrühren, darübergießen und mindestens 20 Minuten ziehen lassen (fertige aus dem Kühlschrank gehen natürlich auch)'),
    top('gurkenpickles', 'wuerzig', 'Schnelle Gurkenpickles', 'ost asia', 'ziehen', 25, ['0,5 Salatgurke', '50 ml Essig', '50 ml Wasser', '2 TL Zucker', '0,5 TL Salz'], 'Gurke in Scheiben schneiden, Essig, Wasser, Zucker und Salz verrühren, Gurke darin mindestens 20 Minuten ziehen lassen'),
    top('feta', 'wuerzig', 'Hirtenkäse', 'med', 'kalt', 1, ['80 g Hirtenkäse'], 'Hirtenkäse zerbröseln'),
    top('parmesan', 'wuerzig', 'Parmesan', 'med mild', 'kalt', 2, ['30 g Parmesan'], 'Parmesan reiben')
  ];

  const TITLES = { dinkel: 'Dinkelnudeln', fladen: 'selbstgemachten Fladen', spaetzle: 'Spätzle', steak: 'Steak', stampf: 'Kartoffelstampf' };
  [...BASES, ...PROTEINS].forEach(x => { if (TITLES[x.id]) x.title = TITLES[x.id]; });

  // short: Beschriftung der Auswahlfelder (kürzer, mit weichen Trennstellen \u00AD)
  const SHORT = {
    dinkel: 'Dinkel & Vollkorn', salzkartoffeln: 'Salz\u00ADkartoffeln', stampf: 'Kartoffel\u00ADstampf', ofenkartoffeln: 'Ofen\u00ADkartoffeln',
    suesskartoffel: 'Süß\u00ADkartoffel', spaetzle: 'Spätzle', fladen: 'Eigene Fladen', brust: 'Hähnchen\u00ADbrust', keule: 'Hähnchen\u00ADoberkeule',
    gemischt: 'Gemischtes Hack', steak: 'Steak & Grillgut', zuckerschoten: 'Zucker\u00ADschoten',
    guacamole: 'Guacamole', cocktail: 'Cocktail', knoblauch: 'Knoblauch & Kräuter', zitrone: 'Zitrone',
    tomate: 'Klassisch', tomatesahne: 'Mit Sahne', tomategemuese: 'Mit Gemüse', zitroneparmesan: 'Zitrone & Parmesan',
    frischkaese: 'Frischkäse & Kräuter', paprikarahm: 'Paprika\u00ADrahm', curry: 'Curry', kokostomate: 'Mit Tomate',
    sojahonig: 'Soja, Honig, Knoblauch', fivespice: 'Five Spice', cremebrokkoli: 'Brokkoli', cremekuerbis: 'Möhre & Kürbis',
    cremeblumenkohl: 'Blumen\u00ADkohl', broesel: 'Butter\u00ADbrösel', sesam: 'Sesam', nuesse: 'Nüsse', roestzwiebeln: 'Röst\u00ADzwiebeln',
    croutons: 'Croutons', eisberg: 'Eisberg\u00ADsalat', gurke: 'Gurke', lauch: 'Frühlings\u00ADzwiebeln', kraeuter: 'Kräuter',
    pickles: 'Pickle-Zwiebeln', gurkenpickles: 'Gurken\u00ADpickles'
  };
  [...BASES, ...PROTEINS, ...VEG, ...SAUCES, ...TOPPINGS].forEach(x => { if (SHORT[x.id]) x.short = SHORT[x.id]; });

  /* ---------- Was passt zusammen ----------
     Nur was hier steht, wird angeboten und gewürfelt.
     Je Soße: [Basen warm, Proteine, Basen als Salat] */
  const PAIRS = {
    guacamole: ['reis pommes ofenkartoffeln suesskartoffel wraps fladen', 'brust keule rind gemischt steak lachs hirtenkaese', 'reis ofenkartoffeln suesskartoffel'],
    cocktail: ['pommes ofenkartoffeln suesskartoffel wraps fladen', 'brust keule rind gemischt steak baellchen lachs', ''],
    knoblauch: ['reis salzkartoffeln pommes ofenkartoffeln suesskartoffel couscous bulgur wraps fladen', 'brust keule rind gemischt baellchen steak lachs hirtenkaese',
      'nudeln dinkel reis salzkartoffeln ofenkartoffeln suesskartoffel couscous bulgur'],
    zitrone: ['reis salzkartoffeln ofenkartoffeln suesskartoffel couscous bulgur wraps fladen', 'brust keule baellchen lachs hirtenkaese',
      'nudeln dinkel reis salzkartoffeln ofenkartoffeln suesskartoffel couscous bulgur'],
    tomate: ['nudeln dinkel gnocchi spaetzle reis couscous bulgur stampf', 'brust keule rind gemischt baellchen lachs hirtenkaese', ''],
    tomatesahne: ['nudeln dinkel gnocchi spaetzle reis', 'brust keule rind gemischt baellchen lachs hirtenkaese', ''],
    tomategemuese: ['nudeln dinkel gnocchi reis couscous bulgur stampf', 'brust keule rind gemischt baellchen lachs hirtenkaese', ''],
    zitroneparmesan: ['nudeln dinkel gnocchi', 'brust keule lachs', ''],
    frischkaese: ['nudeln dinkel gnocchi spaetzle reis salzkartoffeln stampf', 'brust keule baellchen lachs', ''],
    paprikarahm: ['nudeln dinkel spaetzle gnocchi reis salzkartoffeln stampf pommes', 'brust keule rind gemischt baellchen steak', ''],
    curry: ['reis asia fladen', 'brust keule baellchen lachs', ''],
    kokostomate: ['reis asia couscous bulgur fladen', 'brust keule baellchen lachs', ''],
    sojahonig: ['reis asia wraps', 'brust keule rind gemischt baellchen steak lachs', 'asia'],
    teriyaki: ['reis asia wraps', 'brust keule rind gemischt steak lachs', 'asia'],
    fivespice: ['reis asia', 'brust keule rind gemischt steak', 'asia'],
    cremebrokkoli: ['nudeln dinkel gnocchi reis', 'brust keule lachs', ''],
    cremekuerbis: ['nudeln dinkel gnocchi reis', 'brust keule hirtenkaese', ''],
    cremeblumenkohl: ['nudeln dinkel gnocchi spaetzle', 'brust keule lachs', '']
  };
  SAUCES.forEach(s => { const [on, meat, salad] = PAIRS[s.id].map(x => x.split(' ').filter(Boolean)); Object.assign(s, { on, with: meat, salad }); });

  // Tomatensoße zu Stampf nur mit Hack
  SAUCES.forEach(s => { s.only = s.family === 'Tomate' ? { stampf: ['rind', 'gemischt', 'baellchen'] } : {}; });

  // Proteine, die zu einer Basis nicht passen
  const NOT_WITH = { lachs: ['spaetzle'], hirtenkaese: ['asia', 'spaetzle', 'stampf', 'pommes'], rind: ['pommes'], gemischt: ['pommes'] };
  // Hack gehört nicht in Nudel- oder Kartoffelsalat
  const NOT_IN_SALAD = { rind: ['nudeln', 'dinkel', 'salzkartoffeln'], gemischt: ['nudeln', 'dinkel', 'salzkartoffeln'] };
  PROTEINS.forEach(p => { p.not = NOT_WITH[p.id] || []; p.notSalad = NOT_IN_SALAD[p.id] || []; });

  // Toppings: c = { base, protein, form, sauce, family }, family ist die Soßenfamilie ('' ohne Soße)
  const one = (value, list) => list.split(' ').includes(value);
  const PASTA = 'nudeln dinkel gnocchi';
  const HANDHELD = 'wraps fladen pommes ofenkartoffeln suesskartoffel';
  const TOP_FITS = {
    broesel: c => one(c.base, PASTA + ' spaetzle salzkartoffeln stampf') && c.form !== 'salat' && (!c.family || one(c.family, 'Sahne Gemüsecreme Tomate')),
    sesam: c => one(c.family, 'Asia Kokos') || (!c.family && one(c.base, 'reis asia')),
    nuesse: c => c.form === 'salat' || one(c.family, 'Gemüsecreme Kokos Asia') || c.sauce === 'zitroneparmesan',
    roestzwiebeln: c => c.protein !== 'lachs' && c.protein !== 'hirtenkaese' && c.form !== 'salat' && one(c.base, 'spaetzle salzkartoffeln stampf pommes wraps fladen') &&
      (!c.family || c.family === 'Sahne' || c.sauce === 'cocktail'),
    croutons: c => c.form === 'salat' && one(c.base, 'salzkartoffeln ofenkartoffeln suesskartoffel'),
    eisberg: c => one(c.base, HANDHELD + ' reis') && (!c.family || c.family === 'Joghurt' || c.form === 'wrap'),
    gurke: c => c.form === 'wrap' || c.form === 'salat' || one(c.family, 'Joghurt Asia'),
    lauch: c => one(c.family, 'Asia Kokos') || (one(c.base, 'salzkartoffeln stampf ofenkartoffeln wraps fladen') && c.family !== 'Tomate'),
    kraeuter: () => true,
    zitronig: c => c.protein === 'lachs' || one(c.family, 'Joghurt Kokos Gemüsecreme') || c.sauce === 'zitroneparmesan',
    pickles: c => one(c.base, HANDHELD + ' salzkartoffeln reis couscous bulgur') && (!c.family || one(c.family, 'Joghurt Asia')),
    gurkenpickles: c => one(c.base, HANDHELD + ' salzkartoffeln reis asia') && (!c.family || one(c.family, 'Joghurt Asia')),
    feta: c => c.protein !== 'hirtenkaese' && c.protein !== 'lachs' && !one(c.base, 'asia spaetzle stampf') && (!c.family || one(c.family, 'Joghurt Tomate')),
    parmesan: c => one(c.base, PASTA) && c.protein !== 'lachs' && c.sauce !== 'zitroneparmesan' && (!c.family || one(c.family, 'Sahne Tomate Gemüsecreme'))
  };
  TOPPINGS.forEach(t => { t.fits = TOP_FITS[t.id]; });

  // Wortform nach "mit"
  const DATIVE = { gemischt: 'gemischtem Hack', bohnen: 'grünen Bohnen' };
  [...PROTEINS, ...VEG].forEach(x => { x.dative = DATIVE[x.id]; });

  // Als Salat heißt das Gericht auch so
  const SALADS = { nudeln: 'Nudelsalat', dinkel: 'Dinkelnudelsalat', asia: 'Asianudelsalat', reis: 'Reissalat', salzkartoffeln: 'Kartoffelsalat',
    ofenkartoffeln: 'Ofenkartoffelsalat', suesskartoffel: 'Süßkartoffelsalat', couscous: 'Couscoussalat', bulgur: 'Bulgursalat' };
  BASES.forEach(x => { x.saladName = SALADS[x.id]; });

  const api = { WORLDS, FORMS, BASES, PROTEINS, VEG, SAUCES, TOPPINGS };
  if (typeof module !== 'undefined') module.exports = api;
  else root.BAUSTEINE = api;
})(globalThis);
