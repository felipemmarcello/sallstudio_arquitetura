ALTER TABLE media ADD COLUMN storage_prefix TEXT NOT NULL DEFAULT 'media';
ALTER TABLE media_cleanup ADD COLUMN storage_prefix TEXT NOT NULL DEFAULT 'media';
DROP TRIGGER media_remove;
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
  INSERT OR IGNORE INTO media_cleanup(id, storage_prefix) VALUES (OLD.id, OLD.storage_prefix);
END;
