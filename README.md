# Hive

Habits, Kalender, Notizen und Quickies, Einkaufslisten, Projekte und Rezepte in einer App. Offline zuerst, als PWA auf iPhone und Linux-Desktop, synchronisiert über einen kleinen Cloudflare Worker mit D1.

## Features

- **Fünf Tabs**: Habits, Kalender, Notizen, Projekte und Küche (Umschalter zwischen Einkaufslisten und Rezepten); „Neu“ legt immer im aktuellen Bereich an. Beim Öffnen geht es zum zuletzt benutzten Tab
- **Habits** (aus [Pixelhabits](https://github.com/Zapzarapap/Pixelhabit) übernommen): vorne nur heute abhaken, daneben die Woche als Wabenreihe; umschaltbar auf das Wochenraster mit KW-Wechsel. Machen (1–7× pro Woche) oder Vermeiden (mit erlaubten Ausrutschern), Pausieren, Nachtragen. **Zähler** (Antippen zählt hoch, setzt sich täglich/wöchentlich/… zurück). **Challenges** als schmale Karte oben, solange sie laufen, mit Soll-Marke pro Ziel. **Statistik** oben rechts: Quote, Serien, Verlauf, Kalender, Wochentage. Erinnerung pro Habit zu einer Uhrzeit, nur solange es offen ist. Übernahme per Pixelhabits-Backup (Einstellungen › Daten)
- **Kalender**: Woche und Monat, jeweils genau ein Bildschirm ohne Scrollen. Am Handy sind die Wochentage Zeilen, deren Höhe sich danach richtet, wie voll der Tag ist; ab 700 px ein Stundenraster, das sich an die Fensterhöhe anpasst (Verschieben mit der Maus). Arten mit Farbe (Termin, Abgabe, Geburtstag, Arbeit, Freizeit, Reise), Erinnerung, Wiederholung (einzelne Tage änderbar), bundesweite Feiertage. **Notizen im Kalender**: „Im Kalender anzeigen“ unter dem Titel, die Notiz bleibt dabei die Notiz (`data.cal`). Import und Export als `.ics`
- **Rezepte**: eigene Sammlung mit eigenem Code, getrennt vom restlichen Hive und kompatibel mit der [Rezepte-App](https://github.com/Zapzarapap/Rezepte) (derselbe Sync-Worker `rezepte-sync`). Suche, Kategorien, Filter nach Tags, Portionen umrechnen, beim Kochen abhaken, Bildschirm bleibt an, Entdecken (Gericht zusammenklicken oder würfeln), Import/Export, Drucken. **Zutaten auf die Einkaufsliste** für die eingestellte Portionszahl, Vorrat wie Salz ist vorab abgewählt
- **Gruppen mit Untergruppen** innerhalb eines Bereichs (z. B. „Holzprojekte › Werkbank“), mit Symbol und Farbe
- **Notizen** mit Text und verschachtelten, abhakbaren Unterpunkten (Tab/⇧Tab, Alt+↑/↓)
- **Einkaufslisten**, die sich automatisch nach Abteilungen sortieren (Obst & Gemüse, Fleisch, Milchprodukte …), Mengen erkennen („2 Milch“), Vorschläge aus deinen häufigsten Artikeln machen und Korrekturen dazulernen
- **Notizen und Quickies** in einem Tab: oben ein Schnell-Eingabefeld. Was nur eine Zeile hat, ist ein Quickie und steht als kompakte Kachel oben (zwei pro Reihe, Neuestes zuerst). Kommt Text darunter, wird es von selbst zur Notiz; verliert eine Notiz ihren Text, wird sie wieder ein Quickie
- **Projekte**: Gruppen als Projekt führen, mit Fortschrittsring aus allen Unterpunkten und optionaler **Materialliste mit Kosten** (Summe, bereits gekauft)
- **Prioritäten** P1–P3 für Projekte; Gruppen sortieren sich danach
- **Tags** in Ideen (`#holz`): filtern per Chip, in der Liste nach Tag gruppieren; Ideen lassen sich **zum Projekt machen** (mit Priorität)
- **Archiv statt Löschen**: nach links wischen oder „Archivieren“; Archiviertes bleibt durchsuchbar und lässt sich zurückholen, fertige Projekte per „Abschließen“
- **Wartet auf**: Einträge markieren, worauf man wartet (Person, Lieferung …), mit eigener Liste im Tab Projekte
- **[[Verknüpfungen]]**: `[[` tippen und Notiz, Liste oder Gruppe auswählen; jede Seite zeigt „Verknüpft“ und „Erwähnt in“
- **Wochenrückblick**: ab Samstagabend oben im Tab Projekte; zeigt Erledigtes, stillstehende Projekte, Wartendes, Ideen ohne Tag und Lose ohne Gruppe
- **Vorlagen**: eingebaute (Holzprojekt, Packliste, Wocheneinkauf) und eigene über „⋯ → Als Vorlage speichern“
- **Einkaufslisten per Link teilen**: Empfänger brauchen nichts zu installieren, können abhaken und ergänzen
- **Erinnerungen**: Glocke an jedem Quickie, jeder Notiz und jedem Punkt (Heute Abend, Morgen früh, Wochenende, eigene Zeit). Kommen als Mitteilung aufs iPhone, auch wenn Hive zu ist (Web Push vom Sync-Server, Hive muss auf dem Home-Bildschirm liegen). Dazu ein **iPhone-Widget** über die App Scriptable (`public/scriptable/hive-widget.js`, in den Einstellungen mit Code kopierbar)
- Suche über alles (Strg/⌘ K), Anheften, Verschieben, Wischgesten, Rückgängig
- Hell/Dunkel automatisch, sechs Akzentfarben
- Export als JSON-Backup oder Markdown, Import von Backups
- Komplett offline nutzbar (IndexedDB + Service Worker)

## Aufbau

```
public/   Die App (reines HTML/CSS/JS, kein Build-Schritt) → GitHub Pages
worker/   Sync-Server für Cloudflare Workers + D1
```

## Hosting auf GitHub Pages

Der Workflow `.github/workflows/pages.yml` veröffentlicht `public/` bei jedem Push auf `main`.
Einmalig unter *Settings → Pages → Source* „GitHub Actions“ auswählen. Die App läuft dann unter `https://zapzarapap.github.io/Hive/`.

## Sync einrichten (Cloudflare)

```bash
cd worker
npm install
npx wrangler login
npx wrangler d1 create hive            # die ausgegebene database_id in wrangler.toml eintragen
npm run db:init                          # Tabellen anlegen
npx wrangler secret put SYNC_TOKEN       # einen langen, zufälligen Schlüssel eingeben
npm run deploy
```

Danach in der App unter **Einstellungen → Synchronisierung** (oder per Verbindungslink `…/#/connect/<base64url von {"url","token"}>`) die Worker-Adresse
(z. B. `https://hive-sync.<name>.workers.dev`) und den Schlüssel eintragen. Auf jedem Gerät dasselbe.

Optional in `wrangler.toml` `ALLOWED_ORIGIN` auf deine Pages-Adresse setzen (z. B. `https://zapzarapap.github.io`).

### Erinnerungen (Web Push)

Der Worker kopiert bei jedem Sync die Erinnerungen eines Eintrags in die Tabelle `reminders`. Habit-Erinnerungen (`worker/src/habits.js`) wiederholen sich: Nach dem Senden rechnet der Worker die nächste Zeit in der Zeitzone des Habits aus. Für Termine und Serien macht das `worker/src/calendar.js`, eine identische Kopie von `public/js/calendar/rules.js` (beide immer zusammen ändern). Ein Cron-Trigger (jede Minute) schickt fällige als Web Push an alle Geräte mit demselben Code (`push_subs`). Einmalig VAPID-Schlüssel erzeugen (P-256): den öffentlichen als `VAPID_PUBLIC` in `wrangler.toml`, den privaten als JWK per `npx wrangler secret put VAPID_PRIVATE`. Für eine bestehende Datenbank reicht `npm run db:init` (legt nur die neuen Tabellen an).

### Wie der Sync funktioniert

Jeder Eintrag ist ein Dokument mit Zeitstempel. Geräte schicken geänderte Einträge und holen alles, was seit ihrem letzten Stand neu ist. Bei Konflikten gewinnt die jüngste Änderung pro Eintrag. Gelöschtes bleibt als Grabstein erhalten, damit es auf allen Geräten verschwindet.

## Lokal starten

```bash
cd public && python3 -m http.server 8000
# Sync-Server lokal:
cd worker && echo "SYNC_TOKEN=test" > .dev.vars && npm run db:init:local && npm run dev
```
