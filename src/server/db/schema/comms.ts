 /** Communications and jobs: WhatsApp, SMS, reminders, outbox, notifications. (Lane B) */
import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { id, createdAt, updatedAt } from "./_helpers";
import { medicines } from "./catalog";
import { customers } from "./crm";
import { stores, tenantId } from "./platform";

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tenantId: tenantId(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    status: text("status").notNull().default("pending"), // pending | done | failed
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    createdAt: createdAt(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [index("outbox_pending_idx").on(t.status, t.nextAttemptAt, t.id)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    tenantId: tenantId(),
    storeId: uuid("store_id"),
    type: text("type").notNull(),
    severity: text("severity").notNull().default("info"), // info | warning | critical
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("notifications_tenant_idx").on(t.tenantId, t.createdAt),
    uniqueIndex("notifications_dedupe_uq").on(t.tenantId, t.dedupeKey).where(sql`${t.dedupeKey} is not null`),
  ],
);

export const whatsappConfigs = pgTable("whatsapp_configs", {
  id: id(),
  tenantId: tenantId(),
  phoneNumberId: text("phone_number_id"),
  businessAccountId: text("business_account_id"),
  accessToken: text("access_token"),
  webhookVerifyToken: text("webhook_verify_token"),
  isActive: boolean("is_active").notNull().default(false),
  createdAt: createdAt(),
});

export const whatsappTemplates = pgTable("whatsapp_templates", {
  id: id(),
  tenantId: tenantId(),
  name: text("name").notNull(),
  category: text("category").notNull().default("UTILITY"), // MARKETING | UTILITY | AUTHENTICATION
  languageCode: text("language_code").notNull().default("en"),
  header: text("header"),
  body: text("body").notNull(),
  footer: text("footer"),
  variables: jsonb("variables"),
  status: text("status").notNull().default("approved"), // pending | approved | rejected
  metaTemplateId: text("meta_template_id"),
  createdAt: createdAt(),
});

export const whatsappMessages = pgTable(
  "whatsapp_messages",
  {
    id: id(),
    tenantId: tenantId(),
    storeId: uuid("store_id"),
    direction: text("direction").notNull().default("outbound"), // inbound | outbound
    customerId: uuid("customer_id").references(() => customers.id),
    customerPhone: text("customer_phone").notNull(),
    templateId: uuid("template_id").references(() => whatsappTemplates.id),
    messageBody: text("message_body").notNull(),
    messageType: text("message_type").notNull().default("text"), // text | template | document | image
    status: text("status").notNull().default("sent"), // sent | delivered | read | failed
    metaMessageId: text("meta_message_id"),
    errorCode: text("error_code"),
    createdAt: createdAt(),
  },
  (t) => [
    index("wa_messages_tenant_phone_idx").on(t.tenantId, t.customerPhone),
    index("wa_messages_customer_idx").on(t.customerId),
  ],
);

export const smsConfigs = pgTable("sms_configs", {
  id: id(),
  tenantId: tenantId(),
  provider: text("provider").notNull().default("msg91"), // msg91 | textlocal | twilio
  apiKey: text("api_key"),
  senderId: text("sender_id"),
  isActive: boolean("is_active").notNull().default(false),
  createdAt: createdAt(),
});

export const smsTemplates = pgTable(
  "sms_templates",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(), // e.g. "invoice_receipt", "refill_reminder", "payment_reminder", "otp"
    senderId: text("sender_id").notNull(), // 6-character alphabetic header e.g. "MEDFLW"
    dltTemplateId: text("dlt_template_id").notNull(), // Approved 19-digit DLT Content Template ID e.g. "1107161234567890123"
    entityId: text("entity_id"), // Principal Entity ID (PE ID) e.g. "1101123456789012345"
    category: text("category").notNull().default("service_implicit"), // service_implicit | service_explicit | promotional
    body: text("body").notNull(), // e.g. "Dear {#var#}, your tax invoice #{#var#} for Rs {#var#} is ready. View bill: {#var#}. MediFlow"
    variables: jsonb("variables").$type<string[]>().notNull().default([]), // ["customerName", "invoiceNo", "amount", "receiptUrl"]
    description: text("description"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("sms_templates_tenant_idx").on(t.tenantId),
    index("sms_templates_tenant_name_idx").on(t.tenantId, t.name),
    uniqueIndex("sms_templates_tenant_dlt_uq")
      .on(t.tenantId, t.dltTemplateId)
      .where(sql`${t.dltTemplateId} <> ''`),
  ],
);

export const reminders = pgTable(
  "reminders",
  {
    id: id(),
    tenantId: tenantId(),
    storeId: uuid("store_id").references(() => stores.id),
    customerId: uuid("customer_id").references(() => customers.id),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone").notNull(),
    type: text("type").notNull().default("refill"), // refill | followup | payment | custom
    medicineId: uuid("medicine_id").references(() => medicines.id),
    scheduledDate: date("scheduled_date").notNull(),
    message: text("message").notNull(),
    channel: text("channel").notNull().default("both"), // sms | whatsapp | both
    status: text("status").notNull().default("pending"), // pending | sent | failed | cancelled
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("reminders_tenant_date_idx").on(t.tenantId, t.scheduledDate, t.status),
    index("reminders_customer_idx").on(t.customerId),
  ],
);

export const emailConfigs = pgTable(
  "email_configs",
  {
    id: id(),
    tenantId: tenantId(),
    autoReceipt: boolean("auto_receipt").notNull().default(true),
    autoPo: boolean("auto_po").notNull().default(true),
    autoShiftZReport: boolean("auto_shift_z_report").notNull().default(true),
    autoOwnerDigest: boolean("auto_owner_digest").notNull().default(true),
    replyToEmail: text("reply_to_email"),
    customSmtpHost: text("custom_smtp_host"),
    customSmtpPort: integer("custom_smtp_port").default(587),
    customSmtpSecure: boolean("custom_smtp_secure").notNull().default(false),
    customSmtpUser: text("custom_smtp_user"),
    customSmtpPassEnc: text("custom_smtp_pass_enc"),
    customSmtpFrom: text("custom_smtp_from"),
    isCustomSmtpActive: boolean("is_custom_smtp_active").notNull().default(false),
    updatedAt: updatedAt(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("email_configs_tenant_uq").on(t.tenantId)],
);

export const emailLogs = pgTable(
  "email_logs",
  {
    id: id(),
    tenantId: tenantId(),
    storeId: uuid("store_id"),
    toEmail: text("to_email").notNull(),
    subject: text("subject").notNull(),
    template: text("template").notNull().default("custom"),
    status: text("status").notNull().default("sent"), // sent | preview | failed
    messageId: text("message_id"),
    error: text("error"),
    htmlBody: text("html_body"),
    textBody: text("text_body"),
    createdAt: createdAt(),
  },
  (t) => [
    index("email_logs_tenant_created_idx").on(t.tenantId, t.createdAt),
    index("email_logs_status_idx").on(t.tenantId, t.status),
  ],
);

export type WhatsAppConfig = typeof whatsappConfigs.$inferSelect;
export type NewWhatsAppConfig = typeof whatsappConfigs.$inferInsert;
export type WhatsAppTemplate = typeof whatsappTemplates.$inferSelect;
export type NewWhatsAppTemplate = typeof whatsappTemplates.$inferInsert;
export type WhatsAppMessage = typeof whatsappMessages.$inferSelect;
export type NewWhatsAppMessage = typeof whatsappMessages.$inferInsert;
export type SmsConfig = typeof smsConfigs.$inferSelect;
export type NewSmsConfig = typeof smsConfigs.$inferInsert;
export type SmsTemplate = typeof smsTemplates.$inferSelect;
export type NewSmsTemplate = typeof smsTemplates.$inferInsert;
export type Reminder = typeof reminders.$inferSelect;
export type NewReminder = typeof reminders.$inferInsert;
export type EmailConfig = typeof emailConfigs.$inferSelect;
export type NewEmailConfig = typeof emailConfigs.$inferInsert;
export type EmailLog = typeof emailLogs.$inferSelect;
export type NewEmailLog = typeof emailLogs.$inferInsert;
