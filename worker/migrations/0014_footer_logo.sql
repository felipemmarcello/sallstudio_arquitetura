-- Add support for configurable footer image ('footer_logo' media kind and 'footer_logo_id' setting).
-- Drop all views and triggers referencing `media` before rebuilding `media` so SQLite's ALTER TABLE RENAME validates cleanly.
DROP VIEW visible_media;
DROP TRIGGER media_retired;
DROP TRIGGER media_limit;
DROP TRIGGER media_remove;
DROP TRIGGER project_cover_update;
DROP TRIGGER project_gallery_validate;
DROP TRIGGER project_gallery_cleanup;
DROP TRIGGER settings_revision_update;
DROP TRIGGER settings_reference_insert;
DROP TRIGGER settings_reference_update;

CREATE TABLE media_new (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('project', 'favicon', 'project_card_logo', 'footer_logo', 'portrait', 'portrait_guilherme', 'portrait_anna')),
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 2200),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 2200),
  variants TEXT NOT NULL CHECK (json_valid(variants)),
  ready INTEGER NOT NULL DEFAULT 0 CHECK (ready IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  storage_prefix TEXT NOT NULL DEFAULT 'media',
  CHECK ((kind = 'project') = (project_id IS NOT NULL))
);

INSERT INTO media_new (id, project_id, kind, width, height, variants, ready, created_at, storage_prefix)
SELECT id, project_id, kind, width, height, variants, ready, created_at, storage_prefix
FROM media;

DROP TABLE media;
ALTER TABLE media_new RENAME TO media;

CREATE INDEX media_project ON media(project_id, ready);
CREATE INDEX media_staged ON media(created_at) WHERE ready = 0;

CREATE VIEW visible_media AS
SELECT m.* FROM media m
WHERE m.ready = 1 AND (
  EXISTS (
    SELECT 1 FROM projects p
    WHERE p.id = m.project_id AND p.published = 1
      AND m.id IN (SELECT value FROM json_each(p.gallery))
  )
  OR (m.project_id IS NULL AND EXISTS (
    SELECT 1 FROM settings, json_each(settings.body)
    WHERE json_each.key IN ('favicon_id','project_card_logo_id','footer_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
      AND json_each.value = m.id
  ))
);

CREATE TRIGGER media_retired BEFORE INSERT ON media
WHEN EXISTS (SELECT 1 FROM media_cleanup WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'retired_media');
END;

CREATE TRIGGER media_limit BEFORE INSERT ON media
WHEN NEW.project_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM media WHERE id = NEW.id)
  AND (SELECT count(*) FROM media m
       WHERE m.project_id = NEW.project_id
         AND m.id NOT IN (SELECT value FROM projects p, json_each(p.gallery) WHERE p.id = NEW.project_id)) >= 400
BEGIN
  SELECT RAISE(ABORT, 'pending_media_limit');
END;

CREATE TRIGGER media_remove BEFORE DELETE ON media BEGIN
  SELECT RAISE(ABORT, 'referenced_project_media') WHERE EXISTS (
    SELECT 1 FROM projects p, json_each(p.gallery) g
    WHERE p.id = OLD.project_id AND g.value = OLD.id
  );
  SELECT RAISE(ABORT, 'referenced_media') WHERE OLD.project_id IS NULL AND EXISTS (
    SELECT 1 FROM settings, json_each(settings.body)
    WHERE json_each.key IN ('favicon_id','project_card_logo_id','footer_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
      AND json_each.value = OLD.id
  );
  INSERT OR IGNORE INTO media_cleanup(id, storage_prefix) VALUES (OLD.id, OLD.storage_prefix);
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

CREATE TRIGGER project_gallery_validate BEFORE UPDATE OF gallery, body ON projects
BEGIN
  SELECT RAISE(ABORT, 'invalid_gallery')
    WHERE json_type(NEW.gallery) <> 'array' OR json_array_length(NEW.gallery) > 400
      OR EXISTS (
        SELECT 1 FROM json_each(NEW.gallery) g
        WHERE NOT EXISTS (SELECT 1 FROM media m WHERE m.id = g.value AND m.project_id = NEW.id AND m.ready = 1)
      )
      OR (SELECT count(DISTINCT value) FROM json_each(NEW.gallery)) <> json_array_length(NEW.gallery);
  SELECT RAISE(ABORT, 'invalid_slides')
    WHERE EXISTS (
      SELECT value FROM json_each(NEW.body, '$.slideshow_image_ids')
      EXCEPT SELECT value FROM json_each(NEW.gallery)
    );
END;

CREATE TRIGGER project_gallery_cleanup AFTER UPDATE OF gallery ON projects
BEGIN
  DELETE FROM media WHERE project_id = NEW.id AND id IN (
    SELECT value FROM json_each(OLD.gallery)
    EXCEPT SELECT value FROM json_each(NEW.gallery)
  );
END;

CREATE TRIGGER settings_revision_update AFTER UPDATE ON settings BEGIN
  DELETE FROM media WHERE kind <> 'project' AND id IN (
    SELECT old.value FROM json_each(OLD.body) AS old
    WHERE old.key IN ('favicon_id','project_card_logo_id','footer_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
      AND old.value IS NOT json_extract(NEW.body, '$.' || old.key)
  );
  UPDATE revision SET value = value + 1 WHERE id = 1;
END;

CREATE TRIGGER settings_reference_insert BEFORE INSERT ON settings BEGIN
  SELECT RAISE(ABORT, 'invalid_reference') WHERE EXISTS (
    SELECT 1 FROM json_each(NEW.body) AS field
    WHERE field.key IN ('favicon_id','project_card_logo_id','footer_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
      AND field.value IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM media WHERE id = field.value AND project_id IS NULL AND ready = 1
        AND kind = CASE field.key
          WHEN 'guilherme_portrait_id' THEN 'portrait_guilherme'
          WHEN 'anna_portrait_id' THEN 'portrait_anna'
          ELSE substr(field.key, 1, length(field.key) - 3)
        END
      )
  );
END;

CREATE TRIGGER settings_reference_update BEFORE UPDATE ON settings BEGIN
  SELECT RAISE(ABORT, 'invalid_reference') WHERE EXISTS (
    SELECT 1 FROM json_each(NEW.body) AS field
    WHERE field.key IN ('favicon_id','project_card_logo_id','footer_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
      AND field.value IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM media WHERE id = field.value AND project_id IS NULL AND ready = 1
        AND kind = CASE field.key
          WHEN 'guilherme_portrait_id' THEN 'portrait_guilherme'
          WHEN 'anna_portrait_id' THEN 'portrait_anna'
          ELSE substr(field.key, 1, length(field.key) - 3)
        END
      )
  );
END;

UPDATE settings
SET body = json_insert(
  body,
  '$.footer_logo_id', NULL,
  '$.footer_logo_visible', json('true'),
  '$.footer_logo_size', 100,
  '$.footer_logo_position_x', 50,
  '$.footer_logo_position_y', 50
)
WHERE tab = 'identidade';
