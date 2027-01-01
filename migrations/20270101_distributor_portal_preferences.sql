-- Additive, isolated distributor-only preferences. Apply only to disposable preview D1.
CREATE TABLE IF NOT EXISTS distributor_portal_preferences (
  distributor_id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Rollback after exporting/discarding preview preferences only:
-- DROP TABLE IF EXISTS distributor_portal_preferences;