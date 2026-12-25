CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,          -- "<space>:<item id>", or the plain item id in the original space
  rev INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  doc TEXT NOT NULL,
  space TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS items_rev ON items(rev);
CREATE INDEX IF NOT EXISTS items_space_rev ON items(space, rev);
CREATE TABLE IF NOT EXISTS counter (k TEXT PRIMARY KEY, v INTEGER NOT NULL);
INSERT OR IGNORE INTO counter (k, v) VALUES ('rev', 0);
CREATE TABLE IF NOT EXISTS shares (token TEXT PRIMARY KEY, item_id TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS shares_item ON shares(item_id);
-- upgrade of an existing database (run once):
--   ALTER TABLE items ADD COLUMN space TEXT NOT NULL DEFAULT '';
--   CREATE INDEX IF NOT EXISTS items_space_rev ON items(space, rev);

-- reminders (copied from the items on every write) and the devices that get them
CREATE TABLE IF NOT EXISTS reminders (
  item_id TEXT NOT NULL,        -- row id of the item, as in items.id
  rkey TEXT NOT NULL,           -- "i" (the item), "c:<card id>", "p:<point id>", "h" (habit), "e" (calendar entry), "k" (note in the calendar)
  space TEXT NOT NULL,
  at INTEGER NOT NULL,          -- ms since epoch
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  href TEXT NOT NULL DEFAULT '',
  sent INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, rkey)
);
CREATE INDEX IF NOT EXISTS reminders_due ON reminders(sent, at);
CREATE INDEX IF NOT EXISTS reminders_space ON reminders(space, at);
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  space TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_subs_space ON push_subs(space);
