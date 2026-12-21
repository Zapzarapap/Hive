# Hive

Notizen, Einkaufslisten und Braindump in einer App. Offline zuerst, als PWA auf iPhone und Linux-Desktop, synchronisiert über einen kleinen Cloudflare Worker mit D1.

## Features

- **Vier feste Bereiche**: ein Braindump, Notizen, Einkaufslisten und Projekte, jeweils mit beliebig vielen Einträgen darin; „Neu“ legt immer im aktuellen Bereich an
- **Gruppen mit Untergruppen** innerhalb eines Bereichs (z. B. „Holzprojekte › Werkbank“), mit Symbol und Farbe
- **Notizen** mit Text und verschachtelten, abhakbaren Unterpunkten (Tab/⇧Tab, Alt+↑/↓)
- **Einkaufslisten**, die sich automatisch nach Abteilungen sortieren (Obst & Gemüse, Fleisch, Milchprodukte …), Mengen erkennen („2 Milch“), Vorschläge aus deinen häufigsten Artikeln machen und Korrekturen dazulernen
- **Braindump** als unendliches Whiteboard mit Zetteln (ziehen, zoomen, Farben) oder als schnelle Liste; Zettel lassen sich in Notizen umwandeln
- **Heute**: Unterpunkte aus beliebigen Notizen mit ☀︎ für heute vormerken (Alt+H) und direkt auf der Übersicht abhaken; Unerledigtes wandert mit
- **Projekte**: Gruppen als Projekt führen, mit Fortschrittsring aus allen Unterpunkten und optionaler **Materialliste mit Kosten** (Summe, bereits gekauft)
- **Prioritäten** P1–P3 für Projekte; Gruppen sortieren sich danach
- **Tags** in Ideen (`#holz`): filtern per Chip, in der Liste nach Tag gruppieren; Ideen lassen sich **zum Projekt machen** (mit Priorität)
- **Archiv statt Löschen**: nach links wischen oder „Archivieren“; Archiviertes bleibt durchsuchbar und lässt sich zurückholen, fertige Projekte per „Abschließen“
- **Wartet auf**: Einträge markieren, worauf man wartet (Person, Lieferung …), mit eigener Liste auf der Übersicht
- **[[Verknüpfungen]]**: `[[` tippen und Notiz, Liste oder Gruppe auswählen; jede Seite zeigt „Verknüpft“ und „Erwähnt in“
- **Wochenrückblick**: ab Samstagabend auf der Übersicht; zeigt Erledigtes, stillstehende Projekte, Wartendes, Ideen ohne Tag und Lose ohne Gruppe
- **Vorlagen**: eingebaute (Holzprojekt, Packliste, Wocheneinkauf) und eigene über „⋯ → Als Vorlage speichern“
- **Einkaufslisten per Link teilen**: Empfänger brauchen nichts zu installieren, können abhaken und ergänzen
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

### Wie der Sync funktioniert

Jeder Eintrag ist ein Dokument mit Zeitstempel. Geräte schicken geänderte Einträge und holen alles, was seit ihrem letzten Stand neu ist. Bei Konflikten gewinnt die jüngste Änderung pro Eintrag. Gelöschtes bleibt als Grabstein erhalten, damit es auf allen Geräten verschwindet.

## Lokal starten

```bash
cd public && python3 -m http.server 8000
# Sync-Server lokal:
cd worker && echo "SYNC_TOKEN=test" > .dev.vars && npm run db:init:local && npm run dev
```
