-- SOLUM Backend SQLite Schema (extracted verbatim from server.py -> init())
-- Automatically created on server startup inside SOLUM_DB (default: exercise.sqlite3).

-- 1. Rescue Desk SOS incidents
CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY,
  token TEXT UNIQUE,
  zone TEXT,
  block TEXT,
  floor TEXT,
  count INTEGER,
  need TEXT,
  created INTEGER,
  updated INTEGER,
  stage INTEGER DEFAULT 0,
  team TEXT DEFAULT '',
  version INTEGER DEFAULT 1
);

-- 2. Rescue Desk case audit / transition timeline
CREATE TABLE IF NOT EXISTS events (
  cid INTEGER,
  stamp INTEGER,
  label TEXT
);

-- 3. Resolve Desk per-zone district budget & crew capacity
CREATE TABLE IF NOT EXISTS civic_settings (
  zone TEXT PRIMARY KEY,
  budget INTEGER DEFAULT 1000000,
  capacity INTEGER DEFAULT 24,
  updated INTEGER
);

-- 4. Resolve Desk citizen damage complaints & official repair progress
CREATE TABLE IF NOT EXISTS civic_issues (
  id TEXT PRIMARY KEY,
  zone TEXT,
  title TEXT,
  site TEXT,
  kind INTEGER,
  urgency TEXT,
  phase INTEGER,
  percent INTEGER,
  workers INTEGER,
  cost INTEGER,
  hours INTEGER,
  team TEXT,
  message TEXT,
  dependency TEXT,
  checked TEXT,
  repair TEXT,
  is_user INTEGER DEFAULT 0,
  proof_id TEXT DEFAULT '',
  history_json TEXT DEFAULT '[]',
  created INTEGER,
  updated INTEGER
);
