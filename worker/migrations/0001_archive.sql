CREATE TABLE IF NOT EXISTS notes(
 id TEXT PRIMARY KEY, date TEXT NOT NULL, day TEXT NOT NULL,
 body TEXT NOT NULL DEFAULT '',place TEXT NOT NULL DEFAULT '',link TEXT NOT NULL DEFAULT '',
 category TEXT NOT NULL DEFAULT '',tags TEXT NOT NULL DEFAULT '',
 media TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(media)),
 visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','invited','public')),
 comments INTEGER NOT NULL DEFAULT 0,
 source TEXT NOT NULL DEFAULT 'web', sender TEXT, version TEXT NOT NULL,
 deleted INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX IF NOT EXISTS archive_days ON notes(day,date) WHERE deleted=0;
CREATE INDEX IF NOT EXISTS archive_access ON notes(visibility,day) WHERE deleted=0;
CREATE INDEX IF NOT EXISTS archive_sender ON notes(sender,created);
CREATE TABLE IF NOT EXISTS grants(kind TEXT NOT NULL,uid TEXT NOT NULL,PRIMARY KEY(kind,uid));
CREATE TABLE IF NOT EXISTS responses(id TEXT PRIMARY KEY,entry TEXT NOT NULL REFERENCES notes(id),message TEXT NOT NULL,approved INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL DEFAULT(unixepoch()));
CREATE INDEX IF NOT EXISTS archive_responses ON responses(entry,approved);
CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY, hits INTEGER NOT NULL,until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY,created INTEGER NOT NULL DEFAULT(unixepoch()));
CREATE TABLE IF NOT EXISTS confirmations(sender TEXT PRIMARY KEY,action TEXT NOT NULL,target TEXT NOT NULL,version TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS viewers(token TEXT PRIMARY KEY,uid TEXT NOT NULL,expires INTEGER NOT NULL);
