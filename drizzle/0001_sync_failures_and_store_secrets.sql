CREATE TABLE "shopify_store_secrets" (
	"store_key" text NOT NULL,
	"kind" text NOT NULL,
	"enc" text NOT NULL,
	"last4" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "shopify_store_secrets_store_key_kind_pk" PRIMARY KEY("store_key","kind")
);
--> statement-breakpoint
CREATE TABLE "shopify_sync_failures" (
	"shop_domain" text NOT NULL,
	"shopify_order_id" text NOT NULL,
	"code" text NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"first_failed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_failed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shopify_sync_failures_shop_domain_shopify_order_id_pk" PRIMARY KEY("shop_domain","shopify_order_id")
);
--> statement-breakpoint
-- Volume read from the order's own metafields is no longer trusted (copied from cart metafields, which the
-- buyer's browser can set). Clear it so resolveVolumes looks the order up in ByDesign again.
UPDATE "shopify_orders" SET "qv" = NULL, "cv" = NULL, "volume_source" = NULL, "volume_detail" = NULL, "volume_resolved_at" = NULL WHERE "volume_source" = 'shopify_metafield';
