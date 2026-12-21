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
