CREATE TABLE "shopify_stores" (
	"key" text PRIMARY KEY NOT NULL,
	"shop_domain" text NOT NULL,
	"api_version" text NOT NULL,
	"market" text,
	"shop_name" text,
	"currency" text,
	"status" text NOT NULL,
	"webhook_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "shopify_stores_domain_uq" ON "shopify_stores" USING btree ("shop_domain");