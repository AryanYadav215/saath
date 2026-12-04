CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL,
  city TEXT NOT NULL,
  region TEXT NOT NULL,
  country TEXT NOT NULL,
  ranked INTEGER NOT NULL DEFAULT 0 CHECK (ranked IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE attendance (
  idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  confirmed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (idea_id, user_id)
);
--> statement-breakpoint
CREATE INDEX attendance_user_id ON attendance (user_id);
--> statement-breakpoint
CREATE TABLE action_limits (
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  bucket INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  PRIMARY KEY (user_id, action, bucket)
);
--> statement-breakpoint
CREATE INDEX action_limits_bucket ON action_limits (bucket);
