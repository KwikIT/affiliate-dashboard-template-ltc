CREATE TABLE "newu_active_subscriptions" (
	"rep_did" text PRIMARY KEY NOT NULL,
	"window_start" text NOT NULL,
	"window_end" text NOT NULL,
	"total_active_subscriptions" double precision,
	"total_unique_active_members" double precision,
	"total_qv" double precision,
	"total_cv" double precision,
	"tree_type" text,
	"representatives" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer
);
--> statement-breakpoint
CREATE TABLE "newu_subscription_orders" (
	"order_id" text PRIMARY KEY NOT NULL,
	"rep_did" text NOT NULL,
	"order_date" text,
	"qv" double precision,
	"cv" double precision,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer
);
--> statement-breakpoint
CREATE INDEX "newu_subscription_orders_rep_idx" ON "newu_subscription_orders" USING btree ("rep_did");