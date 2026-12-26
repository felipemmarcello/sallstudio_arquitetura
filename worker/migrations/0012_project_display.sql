CREATE TABLE project_display (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  body TEXT NOT NULL CHECK (json_valid(body))
);
INSERT INTO project_display VALUES (1, '{"show_project_descriptions":true}');

CREATE TRIGGER project_display_revision AFTER UPDATE ON project_display
WHEN OLD.body <> NEW.body BEGIN
  UPDATE revision SET value = value + 1 WHERE id = 1;
END;
