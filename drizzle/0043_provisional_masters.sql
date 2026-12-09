ALTER TABLE "medicines" ADD COLUMN "needs_completion" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "is_provisional" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "doctors" ADD COLUMN "needs_completion" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "medicines_tenant_needs_completion_idx" ON "medicines" USING btree ("tenant_id") WHERE "medicines"."needs_completion" = true;--> statement-breakpoint
CREATE INDEX "batches_store_med_provisional_idx" ON "batches" USING btree ("store_id","medicine_id") WHERE "batches"."is_provisional" = true;--> statement-breakpoint
CREATE INDEX "doctors_tenant_needs_completion_idx" ON "doctors" USING btree ("tenant_id") WHERE "doctors"."needs_completion" = true;