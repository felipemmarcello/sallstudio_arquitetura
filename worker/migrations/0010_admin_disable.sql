ALTER TABLE admin_credentials ADD COLUMN disabled_at INTEGER;

CREATE TRIGGER admin_credentials_disable_sessions
AFTER UPDATE OF disabled_at ON admin_credentials
WHEN NEW.disabled_at IS NOT NULL
BEGIN
  DELETE FROM admin_sessions WHERE email = NEW.email;
END;
