CREATE TRIGGER admin_credentials_revoke_sessions
AFTER UPDATE OF salt, verifier ON admin_credentials
BEGIN
    DELETE FROM admin_sessions WHERE email = NEW.email;
END;
