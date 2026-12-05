ALTER TABLE ideas ADD COLUMN completed_at TEXT;
--> statement-breakpoint
CREATE TABLE feed_posts (
  id TEXT PRIMARY KEY, author_id TEXT NOT NULL, author_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('event', 'help')), title TEXT NOT NULL, body TEXT NOT NULL,
  city TEXT NOT NULL, region TEXT NOT NULL, country TEXT NOT NULL,
  idea_id TEXT REFERENCES ideas(id), media_type TEXT, media_size INTEGER,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','removed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX feed_by_city ON feed_posts (status, country, region COLLATE NOCASE, city COLLATE NOCASE, created_at DESC);
--> statement-breakpoint
CREATE INDEX feed_by_author ON feed_posts (author_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE feed_responses (
  post_id TEXT NOT NULL REFERENCES feed_posts(id), user_id TEXT NOT NULL, name TEXT NOT NULL,
  email TEXT NOT NULL, message TEXT NOT NULL, PRIMARY KEY (post_id, user_id)
);
--> statement-breakpoint
CREATE TABLE organization_plans (
  account_id TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE paid_roles (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES organization_plans(account_id),
  title TEXT NOT NULL, city TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER NOT NULL,
  pay_unit TEXT NOT NULL CHECK (pay_unit IN ('hour','shift')), minimum_points INTEGER NOT NULL,
  closed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE paid_applications (
  role_id TEXT NOT NULL REFERENCES paid_roles(id), user_id TEXT NOT NULL, name TEXT NOT NULL,
  email TEXT NOT NULL, message TEXT NOT NULL, PRIMARY KEY (role_id, user_id)
);
