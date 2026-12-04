ALTER TABLE ideas ADD COLUMN venue TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE ideas ADD COLUMN starts_at TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE ideas ADD COLUMN agenda TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE ideas ADD COLUMN preparation TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE ideas ADD COLUMN accessibility TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE profiles ADD COLUMN bio TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE profiles ADD COLUMN show_on_events INTEGER NOT NULL DEFAULT 0 CHECK (show_on_events IN (0, 1));
