-- Valve Oil's filament library, /home/qidi/printer_data/valve_oil/filaments.db.
-- The installer creates it and replaces `shipped` on every install; vo-services filaments writes `operator` and the
-- report flags in `meta`; Klipper, the service, and the touchscreen copy read `merged`. See
-- openspec/changes/add-valve-oil-filament-library/design.md, "Contract".

PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipped (
    id TEXT PRIMARY KEY,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    entry TEXT NOT NULL,
    hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS operator (
    id TEXT PRIMARY KEY,
    origin TEXT NOT NULL CHECK (origin IN ('edited', 'own', 'retired')),
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    entry TEXT NOT NULL,
    base_hash TEXT
);

DROP VIEW IF EXISTS merged;

-- Shipped filaments, an edit in place of its shipped values, unless an own filament holds the ID or the name; then
-- edits and kept filaments whose ID is no longer shipped; then the operator's own.
CREATE VIEW merged AS
SELECT id, name, entry, origin FROM (
    SELECT s.id AS id,
           COALESCE(e.name, s.name) AS name,
           COALESCE(e.entry, s.entry) AS entry,
           CASE WHEN e.id IS NULL THEN 'valve_oil' ELSE 'edited' END AS origin,
           0 AS part,
           s.position AS position
    FROM shipped s
    LEFT JOIN operator e ON e.id = s.id AND e.origin = 'edited'
    WHERE s.id NOT IN (SELECT id FROM operator WHERE origin = 'own')
      AND COALESCE(e.name, s.name) NOT IN (SELECT name FROM operator WHERE origin = 'own')
    UNION ALL
    SELECT o.id, o.name, o.entry, o.origin, 1, o.position
    FROM operator o
    WHERE o.origin IN ('edited', 'retired') AND o.id NOT IN (SELECT id FROM shipped)
    UNION ALL
    SELECT o.id, o.name, o.entry, 'own', 2, o.position
    FROM operator o
    WHERE o.origin = 'own'
)
ORDER BY part, position;

INSERT OR IGNORE INTO meta (key, value) VALUES ('schema', '1');
