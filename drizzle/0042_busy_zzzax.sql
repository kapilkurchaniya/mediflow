CREATE TABLE "email_verification_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"auto_receipt" boolean DEFAULT true NOT NULL,
	"auto_po" boolean DEFAULT true NOT NULL,
	"auto_shift_z_report" boolean DEFAULT true NOT NULL,
	"auto_owner_digest" boolean DEFAULT true NOT NULL,
	"reply_to_email" text,
	"custom_smtp_host" text,
	"custom_smtp_port" integer DEFAULT 587,
	"custom_smtp_secure" boolean DEFAULT false NOT NULL,
	"custom_smtp_user" text,
	"custom_smtp_pass_enc" text,
	"custom_smtp_from" text,
	"is_custom_smtp_active" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"store_id" uuid,
	"to_email" text NOT NULL,
	"subject" text NOT NULL,
	"template" text DEFAULT 'custom' NOT NULL,
	"status" text DEFAULT 'sent' NOT NULL,
	"message_id" text,
	"error" text,
	"html_body" text,
	"text_body" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_configs" ADD CONSTRAINT "email_configs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_verification_tokens_hash_uq" ON "email_verification_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "email_verification_tokens_user_idx" ON "email_verification_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "email_configs_tenant_uq" ON "email_configs" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "email_logs_tenant_created_idx" ON "email_logs" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "email_logs_status_idx" ON "email_logs" USING btree ("tenant_id","status");