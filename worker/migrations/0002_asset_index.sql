CREATE TABLE IF NOT EXISTS archive_assets(
 key TEXT NOT NULL,entry TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
 PRIMARY KEY(key,entry)
);
CREATE INDEX IF NOT EXISTS archive_asset_entry ON archive_assets(entry);
CREATE VIEW IF NOT EXISTS archive_media_keys AS
 SELECT notes.id AS entry,json_extract(m.value,'$.key') AS key FROM notes,json_each(notes.media) m
 UNION ALL
 SELECT notes.id,json_extract(m.value,'$.thumb') FROM notes,json_each(notes.media) m WHERE json_extract(m.value,'$.thumb') IS NOT NULL;
INSERT OR IGNORE INTO archive_assets(key,entry) SELECT key,entry FROM archive_media_keys;
CREATE TRIGGER IF NOT EXISTS archive_index_new AFTER INSERT ON notes BEGIN
 INSERT OR IGNORE INTO archive_assets(key,entry) SELECT key,entry FROM archive_media_keys WHERE entry=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS archive_index_change AFTER UPDATE OF media ON notes BEGIN
 DELETE FROM archive_assets WHERE entry=NEW.id;
 INSERT OR IGNORE INTO archive_assets(key,entry) SELECT key,entry FROM archive_media_keys WHERE entry=NEW.id;
END;
