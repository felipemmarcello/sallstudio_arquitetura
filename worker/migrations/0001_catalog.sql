CREATE TABLE revision (id INTEGER PRIMARY KEY CHECK (id = 1), value INTEGER NOT NULL);
INSERT INTO revision VALUES (1, 0);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL CHECK (json_valid(body)),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  cover_id TEXT,
  gallery TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(gallery)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX public_projects ON projects(published, created_at DESC, id DESC);
CREATE INDEX category_projects ON projects(published, json_extract(body, '$.category'), created_at DESC, id DESC);

CREATE TABLE media (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('project', 'favicon', 'project_card_logo', 'portrait', 'portrait_guilherme', 'portrait_anna')),
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 2200),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 2200),
  variants TEXT NOT NULL CHECK (json_valid(variants)),
  ready INTEGER NOT NULL DEFAULT 0 CHECK (ready IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK ((kind = 'project') = (project_id IS NOT NULL))
);
CREATE INDEX media_project ON media(project_id, ready);
CREATE INDEX media_staged ON media(created_at) WHERE ready = 0;

CREATE TABLE settings (
  tab TEXT PRIMARY KEY CHECK (tab IN ('identidade', 'arquitetos', 'contatos')),
  body TEXT NOT NULL CHECK (json_valid(body))
);

-- Deleted IDs remain reserved so retries cannot recreate an object pending deletion.
CREATE TABLE media_cleanup (
  id TEXT PRIMARY KEY,
  queued_at INTEGER NOT NULL DEFAULT (unixepoch()),
  cleaned_at INTEGER
);
CREATE INDEX media_cleanup_pending ON media_cleanup(queued_at) WHERE cleaned_at IS NULL;

CREATE TRIGGER project_cover_insert BEFORE INSERT ON projects
WHEN NEW.cover_id IS NOT NULL OR NEW.published = 1
BEGIN
  SELECT RAISE(ABORT, 'invalid_cover');
END;

CREATE TRIGGER project_cover_update BEFORE UPDATE ON projects
WHEN (NEW.published = 1 AND NEW.cover_id IS NULL)
  OR (NEW.cover_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM media WHERE id = NEW.cover_id AND project_id = NEW.id AND ready = 1
      AND id IN (SELECT value FROM json_each(NEW.gallery))
  ))
BEGIN
  SELECT RAISE(ABORT, 'invalid_cover');
END;

CREATE TRIGGER project_revision_insert AFTER INSERT ON projects WHEN NEW.published = 1
BEGIN
  UPDATE revision SET value = value + 1 WHERE id = 1;
END;
CREATE TRIGGER project_revision_update AFTER UPDATE ON projects WHEN NEW.published = 1 OR OLD.published = 1
BEGIN
  UPDATE revision SET value = value + 1 WHERE id = 1;
END;
CREATE TRIGGER project_revision_delete AFTER DELETE ON projects WHEN OLD.published = 1
BEGIN
  UPDATE revision SET value = value + 1 WHERE id = 1;
END;

CREATE TRIGGER media_retired BEFORE INSERT ON media
WHEN EXISTS (SELECT 1 FROM media_cleanup WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'retired_media');
END;
CREATE TRIGGER media_limit BEFORE INSERT ON media
WHEN NEW.project_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM media WHERE id = NEW.id)
  AND (SELECT count(*) FROM media WHERE project_id = NEW.project_id) >= 400
BEGIN
  SELECT RAISE(ABORT, 'gallery_limit');
END;

CREATE TRIGGER media_append AFTER UPDATE OF ready ON media
WHEN OLD.ready = 0 AND NEW.ready = 1 AND NEW.project_id IS NOT NULL
BEGIN
  UPDATE projects SET gallery = json_insert(gallery, '$[#]', NEW.id)
  WHERE id = NEW.project_id;
END;

CREATE TRIGGER media_remove BEFORE DELETE ON media BEGIN
  SELECT RAISE(ABORT, 'invalid_cover') WHERE EXISTS (
    SELECT 1 FROM projects WHERE id = OLD.project_id AND cover_id = OLD.id AND published = 1
  );
  SELECT RAISE(ABORT, 'referenced_media') WHERE OLD.project_id IS NULL AND EXISTS (
    SELECT 1 FROM settings, json_each(settings.body)
     WHERE json_each.key IN ('favicon_id','project_card_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
       AND json_each.value = OLD.id
  );
  UPDATE projects
  SET gallery = (SELECT json_group_array(value) FROM json_each(gallery) WHERE value <> OLD.id),
      cover_id = CASE WHEN cover_id = OLD.id THEN NULL ELSE cover_id END
  WHERE id = OLD.project_id AND OLD.ready = 1;
  INSERT OR IGNORE INTO media_cleanup(id) VALUES (OLD.id);
END;

CREATE TRIGGER settings_revision_insert AFTER INSERT ON settings BEGIN
  UPDATE revision SET value = value + 1 WHERE id = 1;
END;
CREATE TRIGGER settings_revision_update AFTER UPDATE ON settings BEGIN
  DELETE FROM media WHERE kind <> 'project' AND id IN (
    SELECT old.value FROM json_each(OLD.body) AS old
    WHERE old.key IN ('favicon_id','project_card_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
      AND old.value IS NOT json_extract(NEW.body, '$.' || old.key)
  );
  UPDATE revision SET value = value + 1 WHERE id = 1;
END;

CREATE VIEW visible_media AS
SELECT m.* FROM media m
WHERE m.ready = 1 AND (
  EXISTS (SELECT 1 FROM projects p WHERE p.id = m.project_id AND p.published = 1)
  OR (m.project_id IS NULL AND EXISTS (
    SELECT 1 FROM settings, json_each(settings.body)
    WHERE json_each.key IN ('favicon_id','project_card_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
      AND json_each.value = m.id
  ))
);

