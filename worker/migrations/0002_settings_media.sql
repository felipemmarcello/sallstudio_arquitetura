-- Only a completed image of the matching kind can be assigned to a site slot.
CREATE TRIGGER settings_reference_insert BEFORE INSERT ON settings BEGIN
  SELECT RAISE(ABORT, 'invalid_reference') WHERE EXISTS (
    SELECT 1 FROM json_each(NEW.body) AS field
    WHERE field.key IN ('favicon_id','project_card_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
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
    WHERE field.key IN ('favicon_id','project_card_logo_id','portrait_id','guilherme_portrait_id','anna_portrait_id')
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

