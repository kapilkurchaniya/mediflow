CREATE TABLE "password_reset_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drug_master" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brand_name" text NOT NULL,
	"generic_name" text NOT NULL,
	"manufacturer" text,
	"hsn" text DEFAULT '30049099' NOT NULL,
	"gst_rate_bp" integer DEFAULT 1200 NOT NULL,
	"schedule" text DEFAULT 'none' NOT NULL,
	"pack_size" text,
	"mrp_paise" bigint,
	"is_banned_fdc" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pdc_cheques" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"party_type" text NOT NULL,
	"party_id" uuid,
	"party_name" text NOT NULL,
	"cheque_no" text NOT NULL,
	"cheque_date" date NOT NULL,
	"bank_name" text NOT NULL,
	"amount" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"pay_in_slip_no" text,
	"deposited_at" date,
	"cleared_at" date,
	"dishonour_reason" text,
	"journal_entry_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tds_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"section" text NOT NULL,
	"party_name" text NOT NULL,
	"party_pan" text,
	"entry_date" date NOT NULL,
	"base_amount" bigint DEFAULT 0 NOT NULL,
	"rate_bp" integer NOT NULL,
	"tds_amount" bigint DEFAULT 0 NOT NULL,
	"net_payable" bigint DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wholesale_challans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"challan_no" text NOT NULL,
	"challan_date" date NOT NULL,
	"buyer_name" text NOT NULL,
	"buyer_gstin" text,
	"route_name" text,
	"salesman_name" text,
	"lr_no" text,
	"taxable_amount" bigint DEFAULT 0 NOT NULL,
	"gst_amount" bigint DEFAULT 0 NOT NULL,
	"grand_total" bigint DEFAULT 0 NOT NULL,
	"requires_eway_bill" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_item_map" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"supplier_id" uuid,
	"external_item_code" text,
	"external_item_name" text NOT NULL,
	"normalized_name" text NOT NULL,
	"medicine_id" uuid NOT NULL,
	"last_purchase_rate" bigint DEFAULT 0 NOT NULL,
	"use_count" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "medicines" ADD COLUMN "target_segment" text DEFAULT 'general' NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "free_qty" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "scheme_id" uuid;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "drug_license_no" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "drug_license_expiry" date;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "default_discount_bp" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdc_cheques" ADD CONSTRAINT "pdc_cheques_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdc_cheques" ADD CONSTRAINT "pdc_cheques_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdc_cheques" ADD CONSTRAINT "pdc_cheques_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tds_entries" ADD CONSTRAINT "tds_entries_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tds_entries" ADD CONSTRAINT "tds_entries_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wholesale_challans" ADD CONSTRAINT "wholesale_challans_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wholesale_challans" ADD CONSTRAINT "wholesale_challans_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_item_map" ADD CONSTRAINT "supplier_item_map_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_item_map" ADD CONSTRAINT "supplier_item_map_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "password_reset_tokens_hash_uq" ON "password_reset_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "password_reset_tokens_user_idx" ON "password_reset_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "drug_master_brand_idx" ON "drug_master" USING btree ("brand_name");--> statement-breakpoint
CREATE INDEX "drug_master_generic_idx" ON "drug_master" USING btree ("generic_name");--> statement-breakpoint
CREATE INDEX "pdc_cheques_tenant_status_idx" ON "pdc_cheques" USING btree ("tenant_id","status","cheque_date");--> statement-breakpoint
CREATE INDEX "pdc_cheques_tenant_store_idx" ON "pdc_cheques" USING btree ("tenant_id","store_id");--> statement-breakpoint
CREATE INDEX "tds_entries_tenant_date_idx" ON "tds_entries" USING btree ("tenant_id","entry_date");--> statement-breakpoint
CREATE INDEX "wholesale_challans_tenant_idx" ON "wholesale_challans" USING btree ("tenant_id","challan_date");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_item_map_uq" ON "supplier_item_map" USING btree ("tenant_id","supplier_id","normalized_name");--> statement-breakpoint
CREATE INDEX "supplier_item_map_med_idx" ON "supplier_item_map" USING btree ("tenant_id","medicine_id");--> statement-breakpoint
CREATE INDEX "medicines_tenant_segment_idx" ON "medicines" USING btree ("tenant_id","target_segment");--> statement-breakpoint
CREATE INDEX "batches_tenant_store_expiry_active_idx" ON "batches" USING btree ("tenant_id","store_id","expiry_date") WHERE "batches"."qty_on_hand" > 0;--> statement-breakpoint
CREATE INDEX "po_tenant_store_status_idx" ON "purchase_orders" USING btree ("tenant_id","store_id","status","created_at");--> statement-breakpoint
CREATE INDEX "purchases_tenant_store_status_date_idx" ON "purchases" USING btree ("tenant_id","store_id","status","invoice_date");