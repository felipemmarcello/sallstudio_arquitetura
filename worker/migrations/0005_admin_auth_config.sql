CREATE TABLE admin_auth_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  fallback_seed TEXT NOT NULL
);

INSERT INTO admin_auth_config (id, fallback_seed) VALUES (1, lower(hex(randomblob(32))));
