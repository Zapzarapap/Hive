// Hive – Erinnerungen als iPhone-Widget (für die App Scriptable)
//
// Zeigt die nächsten Erinnerungen aus Hive. Hive in den Einstellungen unter
// Erinnerungen > Widget fürs iPhone kopiert dieses Skript mit deinem Code.
// Der Code ist geheim: wer ihn kennt, kann alles in Hive lesen und ändern.

const CODE = '';
const SERVER = '';

const HONEY = new Color('#d4860b');
const BG = Color.dynamic(new Color('#fbfaf7'), new Color('#1c1b19'));
const INK = Color.dynamic(new Color('#26231f'), new Color('#efebe4'));
const MUTED = Color.dynamic(new Color('#8a837a'), new Color('#9a948b'));

const fm = FileManager.local();
const cachePath = fm.joinPath(fm.cacheDirectory(), 'hive-reminders.json');

async function load() {
  try {
    const r = new Request(SERVER + '/api/reminders');
    r.headers = { authorization: 'Bearer ' + CODE };
    r.timeoutInterval = 10;
    const data = await r.loadJSON();
    if (!Array.isArray(data.reminders)) throw new Error(data.error || 'Antwort ohne Erinnerungen');
    fm.writeString(cachePath, JSON.stringify(data));
    return { list: data.reminders, offline: false };
  } catch (e) {
    if (fm.fileExists(cachePath)) return { list: JSON.parse(fm.readString(cachePath)).reminders, offline: true };
    return { list: [], error: String(e.message || e) };
  }
}

function when(at) {
  const d = new Date(at), now = new Date();
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(d) - day(now)) / 864e5);
  const time = d.toLocaleTimeString('de-DE', { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return time;
  if (days === 1) return 'Morgen ' + time;
  if (days === -1) return 'Gestern ' + time;
  if (days > 1 && days < 7) return d.toLocaleDateString('de-DE', { weekday: 'short' }) + ' ' + time;
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}

const { list, offline, error } = await load();
const now = Date.now();
const items = list.filter(r => r.at > now - 12 * 3600e3);
const family = config.widgetFamily || 'medium';

function widget() {
  const w = new ListWidget();
  w.refreshAfterDate = new Date(Date.now() + 15 * 60e3);

  if (family.startsWith('accessory')) {
    const r = items.find(x => x.at > now) || items[0];
    if (family === 'accessoryCircular') {
      w.addAccessoryWidgetBackground = true;
      const t = w.addText(r ? when(r.at) : '–'); t.font = Font.semiboldSystemFont(12); t.centerAlignText(); t.minimumScaleFactor = 0.6;
      return w;
    }
    const head = w.addText(r ? when(r.at) : 'Hive'); head.font = Font.semiboldSystemFont(13);
    const t = w.addText(r ? r.title : 'Keine Erinnerungen'); t.font = Font.systemFont(13); t.lineLimit = 2;
    return w;
  }

  w.backgroundColor = BG;
  w.setPadding(14, 14, 12, 14);
  const head = w.addStack(); head.centerAlignContent();
  const bell = head.addImage(SFSymbol.named('bell').image); bell.imageSize = new Size(13, 13); bell.tintColor = HONEY;
  head.addSpacer(5);
  const ht = head.addText('Erinnerungen'); ht.font = Font.semiboldSystemFont(13); ht.textColor = HONEY;
  head.addSpacer();
  if (offline) { const o = head.addText('offline'); o.font = Font.systemFont(10); o.textColor = MUTED; }
  w.addSpacer(8);

  const max = { small: 3, medium: 4, large: 10, extraLarge: 10 }[family] || 4;
  if (!items.length) {
    const t = w.addText(error ? 'Keine Verbindung zu Hive' : 'Nichts geplant');
    t.font = Font.systemFont(14); t.textColor = MUTED;
  }
  for (const r of items.slice(0, max)) {
    const due = r.at <= now;
    const row = w.addStack(); row.layoutHorizontally(); row.topAlignContent();
    if (family === 'small') {
      const col = row.addStack(); col.layoutVertically();
      const a = col.addText(when(r.at)); a.font = Font.semiboldSystemFont(11); a.textColor = due ? HONEY : MUTED;
      const t = col.addText(r.title); t.font = Font.systemFont(13); t.textColor = INK; t.lineLimit = 1;
    } else {
      const a = row.addText(when(r.at)); a.font = Font.semiboldSystemFont(13); a.textColor = due ? HONEY : MUTED;
      row.addSpacer(8);
      const col = row.addStack(); col.layoutVertically();
      const t = col.addText(r.title); t.font = Font.systemFont(14); t.textColor = INK; t.lineLimit = 1;
      if (family === 'large' && r.body) { const b = col.addText(r.body); b.font = Font.systemFont(11); b.textColor = MUTED; b.lineLimit = 1; }
    }
    w.addSpacer(6);
  }
  w.addSpacer();
  return w;
}

if (config.runsInWidget || config.runsInAccessoryWidget) {
  Script.setWidget(widget());
} else {
  // opened by tapping the widget or from Scriptable: the whole list
  const table = new UITable();
  table.showSeparators = true;
  const head = new UITableRow(); head.isHeader = true; head.addText('Erinnerungen', offline ? 'offline, letzter Stand' : error || null);
  table.addRow(head);
  if (!items.length) { const r = new UITableRow(); r.addText('Nichts geplant'); table.addRow(r); }
  for (const x of items) {
    const r = new UITableRow(); r.height = 56;
    const a = r.addText(when(x.at)); a.widthWeight = 28; a.titleColor = x.at <= now ? HONEY : MUTED;
    const t = r.addText(x.title, x.body || null); t.widthWeight = 72;
    table.addRow(r);
  }
  await table.present();
}
Script.complete();
