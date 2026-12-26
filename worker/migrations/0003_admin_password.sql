CREATE TABLE admin_credentials (
  email TEXT PRIMARY KEY,
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL
);

CREATE TABLE admin_sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL REFERENCES admin_credentials(email) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX admin_sessions_expiration ON admin_sessions(expires_at);

CREATE TABLE admin_login_limits (
  scope TEXT PRIMARY KEY,
  window INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX admin_login_limits_window ON admin_login_limits(window);
