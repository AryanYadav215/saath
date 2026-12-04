ALTER TABLE accounts ADD COLUMN password_hash TEXT;
--> statement-breakpoint
ALTER TABLE auth_links ADD COLUMN password_hash TEXT;
--> statement-breakpoint
CREATE TABLE password_resets (
  digest TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL REFERENCES accounts(email) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX password_resets_expires ON password_resets (expires);
--> statement-breakpoint
ALTER TABLE ideas ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE reports (
  id TEXT PRIMARY KEY NOT NULL,
  idea_id TEXT NOT NULL REFERENCES ideas(id),
  reporter_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (idea_id, reporter_id)
);
--> statement-breakpoint
CREATE INDEX reports_status ON reports (status, created_at);
--> statement-breakpoint
CREATE TABLE pilot_enquiries (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  organization TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
