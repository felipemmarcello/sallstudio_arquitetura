CREATE TABLE project_views (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  view_date TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 1 CHECK (views > 0),
  PRIMARY KEY (project_id, view_date)
);
