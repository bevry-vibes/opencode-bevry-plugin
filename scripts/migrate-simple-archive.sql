-- Move Bevry's plugin state from the old local plugin id (simple-archive)
-- to the public id (opencode-bevry-plugin).
-- Quit OpenCode first so it releases the SQLite lock on opencode.sqlite.
--
-- Usage (macOS OpenCode Dev profile):
--   sqlite3 "$HOME/Library/Application Support/rune-opencode/opencode.sqlite" \
--     < scripts/migrate-simple-archive.sql
PRAGMA busy_timeout = 5000;
BEGIN IMMEDIATE;
INSERT OR REPLACE INTO state (name, key, value, updated_at)
  SELECT 'plugin.opencode-bevry-plugin', key, value, updated_at
  FROM state
  WHERE name = 'plugin.simple-archive';
DELETE FROM state WHERE name = 'plugin.simple-archive';
COMMIT;
