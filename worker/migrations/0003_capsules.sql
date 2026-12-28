-- Existing entries and their asset index remain unchanged.
ALTER TABLE notes ADD COLUMN mood TEXT NOT NULL DEFAULT '';
ALTER TABLE notes ADD COLUMN opens_on TEXT;
CREATE INDEX archive_timeline ON notes(date DESC, id DESC) WHERE deleted=0;

-- Sealed content is deliberately absent from notes and archive_assets.
-- It can only enter the regular archive as a private record.
CREATE TABLE archive_capsules (
  id TEXT PRIMARY KEY,
  opens_on TEXT NOT NULL,
  date TEXT NOT NULL, day TEXT NOT NULL,
  body TEXT NOT NULL, place TEXT NOT NULL, link TEXT NOT NULL,
  category TEXT NOT NULL, tags TEXT NOT NULL, mood TEXT NOT NULL,
  media TEXT NOT NULL CHECK(json_valid(media)), version TEXT NOT NULL
);
CREATE INDEX archive_due ON archive_capsules(opens_on);
