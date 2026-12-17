CREATE TABLE "sync_commissions" (
	"rep_did" text NOT NULL,
	"kind" text NOT NULL,
	"bonus_run_key" text NOT NULL,
	"description" text NOT NULL,
	"seq" integer DEFAULT 0 NOT NULL,
	"period_key" text,
	"amount" numeric NOT NULL,
	"total_earned" numeric,
	"currency" text,
	"status" text,
	"paid_date" text,
	"extra" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer,
	CONSTRAINT "sync_commissions_rep_did_kind_bonus_run_key_description_seq_pk" PRIMARY KEY("rep_did","kind","bonus_run_key","description","seq")
);
--> statement-breakpoint
CREATE TABLE "sync_downline" (
	"root_rep_did" text NOT NULL,
	"member_rep_did" text NOT NULL,
	"parent_rep_did" text,
	"first_name" text,
	"last_name" text,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer,
	CONSTRAINT "sync_downline_root_rep_did_member_rep_did_pk" PRIMARY KEY("root_rep_did","member_rep_did")
);
--> statement-breakpoint
CREATE TABLE "sync_drift" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" integer NOT NULL,
	"check" text NOT NULL,
	"rep_did" text NOT NULL,
	"item_key" text NOT NULL,
	"kind" text NOT NULL,
	"local" text,
	"remote" text,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_order_links" (
	"shop_domain" text NOT NULL,
	"shopify_order_id" text NOT NULL,
	"reference_id" text NOT NULL,
	"bydesign_order_id" text,
	"rep_did" text,
	"status" text NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer,
	CONSTRAINT "sync_order_links_shop_domain_shopify_order_id_pk" PRIMARY KEY("shop_domain","shopify_order_id")
);
--> statement-breakpoint
CREATE TABLE "sync_periods" (
	"period_key" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"bydesign_id" text,
	"calendar" text,
	"description" text,
	"period_start" text,
	"period_end" text,
	"is_official" boolean,
	"is_projected" boolean,
	"extra" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer
);
--> statement-breakpoint
CREATE TABLE "sync_ranks" (
	"rep_did" text NOT NULL,
	"period_key" text NOT NULL,
	"rank_type_id" integer,
	"rank" text,
	"values" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"extra" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer,
	CONSTRAINT "sync_ranks_rep_did_period_key_pk" PRIMARY KEY("rep_did","period_key")
);
--> statement-breakpoint
CREATE TABLE "sync_reps" (
	"rep_did" text PRIMARY KEY NOT NULL,
	"first_name" text,
	"last_name" text,
	"email" text,
	"country" text,
	"sponsor_rep_did" text,
	"upline_rep_did" text,
	"rank_type_id" integer,
	"status_type_id" integer,
	"status" text,
	"rep_type_id" integer,
	"join_date" text,
	"extra" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"job" text NOT NULL,
	"mode" text NOT NULL,
	"status" text NOT NULL,
	"lock_token" text,
	"counts" jsonb,
	"failures" jsonb,
	"error_code" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sync_volumes" (
	"rep_did" text NOT NULL,
	"period_key" text NOT NULL,
	"column" text NOT NULL,
	"volume_type_id" integer,
	"label" text,
	"value" numeric NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_id" integer,
	CONSTRAINT "sync_volumes_rep_did_period_key_column_pk" PRIMARY KEY("rep_did","period_key","column")
);
--> statement-breakpoint
CREATE INDEX "sync_commissions_period_idx" ON "sync_commissions" USING btree ("period_key");--> statement-breakpoint
CREATE INDEX "sync_downline_member_idx" ON "sync_downline" USING btree ("member_rep_did");--> statement-breakpoint
CREATE INDEX "sync_drift_run_idx" ON "sync_drift" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "sync_order_links_rep_idx" ON "sync_order_links" USING btree ("rep_did");--> statement-breakpoint
CREATE INDEX "sync_order_links_bd_idx" ON "sync_order_links" USING btree ("bydesign_order_id");--> statement-breakpoint
CREATE INDEX "sync_periods_kind_idx" ON "sync_periods" USING btree ("kind","period_start");--> statement-breakpoint
CREATE INDEX "sync_ranks_period_idx" ON "sync_ranks" USING btree ("period_key");--> statement-breakpoint
CREATE INDEX "sync_reps_sponsor_idx" ON "sync_reps" USING btree ("sponsor_rep_did");--> statement-breakpoint
CREATE INDEX "sync_runs_job_idx" ON "sync_runs" USING btree ("job","started_at");--> statement-breakpoint
CREATE INDEX "sync_volumes_period_idx" ON "sync_volumes" USING btree ("period_key");