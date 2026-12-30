-- studio_submissions_db schema (v1.1)
-- Compatible with Cloudflare D1 and Node 24 node:sqlite

CREATE TABLE IF NOT EXISTS studio_submissions (
  id TEXT PRIMARY KEY,
  submitter_user_id TEXT NOT NULL,
  submitter_handle TEXT NOT NULL,
  stream_origin TEXT,
  source_slug TEXT NOT NULL,
  title TEXT NOT NULL,
  target_group_id TEXT,
  portable_markdown TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  source_public INTEGER NOT NULL DEFAULT 1,
  lang TEXT NOT NULL DEFAULT 'zh-CN',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn')),
  review_note TEXT,
  merged_doc_id TEXT,
  merged_pr_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_studio_submissions_user ON studio_submissions(submitter_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_studio_submissions_status ON studio_submissions(status, created_at DESC);

CREATE TABLE IF NOT EXISTS studio_handshakes (
  handshake_id TEXT PRIMARY KEY,
  token_value TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS studio_oauth_states (
  state_sha256 TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  handshake_id TEXT,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS studio_bot_approval_jtis (
  jti TEXT PRIMARY KEY,
  bot_id TEXT NOT NULL,
  owner_sub TEXT NOT NULL,
  consumed_at TEXT NOT NULL
);
