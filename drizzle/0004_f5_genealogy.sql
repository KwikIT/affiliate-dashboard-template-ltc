CREATE TABLE IF NOT EXISTS "newu_binary_legs" (
	"rep_did" text PRIMARY KEY NOT NULL,
	"root_rep_did" text NOT NULL,
	"binary_leg" text,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sync_reps_upline_idx" ON "sync_reps" USING btree ("upline_rep_did");