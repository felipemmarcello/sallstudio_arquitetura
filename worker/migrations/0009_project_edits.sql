ALTER TABLE projects ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0);

DROP TRIGGER media_append;
DROP TRIGGER media_limit;
DROP TRIGGER media_remove;
DROP VIEW visible_media;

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
    WHERE json_each.key IN ('favicon_id','project_card_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
      AND json_each.value = m.id
  ))
);

CREATE TRIGGER media_limit BEFORE INSERT ON media
WHEN NEW.project_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM media WHERE id = NEW.id)
  AND (SELECT count(*) FROM media m
       WHERE m.project_id = NEW.project_id
         AND m.id NOT IN (SELECT value FROM projects p, json_each(p.gallery) WHERE p.id = NEW.project_id)) >= 400
BEGIN
  SELECT RAISE(ABORT, 'pending_media_limit');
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

CREATE TRIGGER media_remove BEFORE DELETE ON media BEGIN
  SELECT RAISE(ABORT, 'referenced_project_media') WHERE EXISTS (
    SELECT 1 FROM projects p, json_each(p.gallery) g
    WHERE p.id = OLD.project_id AND g.value = OLD.id
  );
  SELECT RAISE(ABORT, 'referenced_media') WHERE OLD.project_id IS NULL AND EXISTS (
    SELECT 1 FROM settings, json_each(settings.body)
    WHERE json_each.key IN ('favicon_id','project_card_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
      AND json_each.value = OLD.id
  );
  INSERT OR IGNORE INTO media_cleanup(id, storage_prefix) VALUES (OLD.id, OLD.storage_prefix);
END;
