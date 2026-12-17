CREATE TABLE "shopify_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_domain" text NOT NULL,
	"shopify_order_id" text NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"financial_status" text,
	"fulfillment_status" text,
	"currency" text NOT NULL,
	"total_price" numeric NOT NULL,
	"current_total_price" numeric,
	"total_refunded" numeric NOT NULL,
	"refunds" jsonb NOT NULL,
	"customer_id" text,
	"customer_email" text,
	"tags" jsonb NOT NULL,
	"source_name" text,
	"note_attributes" jsonb NOT NULL,
	"line_items" jsonb NOT NULL,
	"metafields" jsonb NOT NULL,
	"rep_did" text,
	"rep_source" text,
	"sponsor_rep_did" text,
	"sponsor_source" text,
	"qv" numeric,
	"cv" numeric,
	"volume_source" text,
	"volume_detail" jsonb,
	"volume_resolved_at" timestamp with time zone,
	"raw" jsonb NOT NULL,
	"shop_created_at" timestamp with time zone NOT NULL,
	"shop_processed_at" timestamp with time zone,
	"shop_updated_at" timestamp with time zone NOT NULL,
	"cancelled_at" timestamp with time zone,
	"ingested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shopify_sync_cursors" (
	"shop_domain" text PRIMARY KEY NOT NULL,
	"cursor" text,
	"since" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "shopify_orders_shop_order_uq" ON "shopify_orders" USING btree ("shop_domain","shopify_order_id");--> statement-breakpoint
CREATE INDEX "shopify_orders_rep_idx" ON "shopify_orders" USING btree ("rep_did");--> statement-breakpoint
CREATE INDEX "shopify_orders_sponsor_idx" ON "shopify_orders" USING btree ("sponsor_rep_did");--> statement-breakpoint
CREATE INDEX "shopify_orders_created_idx" ON "shopify_orders" USING btree ("shop_created_at");