CREATE TABLE passages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, id)
);
CREATE INDEX passages_user ON passages(user_id, created_at);
CREATE TABLE proposals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  passage_id TEXT NOT NULL,
  deck TEXT NOT NULL,
  cards TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK(status IN ('proposed','approved','rejected')),
  created_at INTEGER NOT NULL,
  FOREIGN KEY(user_id, passage_id) REFERENCES passages(user_id, id)
);
CREATE INDEX proposals_user ON proposals(user_id, status, created_at);
CREATE TABLE app_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX tokens_user ON app_tokens(user_id);
