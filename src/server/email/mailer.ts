import "server-only";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/env";
import { db, schema } from "@/server/db";
import { decryptSecret } from "@/server/crypto";
import { rootLogger as logger } from "@/server/logging/logger";

export interface EmailAttachment {
  filename: string;
  content: string | Buffer;
  contentType?: string;
}

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
  tenantId?: string;
  storeId?: string;
  template?: string;
  skipLog?: boolean;
}

export interface SendEmailResult {
  sent: boolean;
  mode: "smtp" | "preview" | "skipped";
  messageId?: string;
  error?: string;
}

export type AutoEmailFeature =
  | "autoReceipt"
  | "autoPo"
  | "autoShiftZReport"
  | "autoOwnerDigest";

let cachedTransporter: Transporter | null = null;
let cachedConfigKey = "";

const DEFAULT_PUBLIC_APP_URL = "https://mediflowww.vercel.app";

function isLocalhostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1" ||
      parsed.hostname === "0.0.0.0"
    );
  } catch {
    return /localhost|127\.0\.0\.1/i.test(url);
  }
}

export function isSmtpConfigured(): boolean {
  return Boolean(env.SMTP_HOST?.trim());
}

export function getAppBaseUrl(): string {
  const explicit = env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit && !isLocalhostUrl(explicit)) {
    return explicit.replace(/\/+$/, "");
  }
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd && !isLocalhostUrl(`https://${vercelProd}`)) {
    return `https://${vercelProd.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return DEFAULT_PUBLIC_APP_URL;
}

export function isSafePublicSmtpHost(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || /\s/.test(host)) return false;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "::1" ||
    host === "::" ||
    host.startsWith("fe80:") ||
    host.startsWith("fc") ||
    host.startsWith("fd")
  ) {
    return false;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    return false; // Prefer FQDN over raw IP literals for SMTP
  }
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host);
}

function buildTransporter(opts: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}): Transporter {
  if (!isSafePublicSmtpHost(opts.host)) {
    throw new Error("Invalid or disallowed SMTP host");
  }
  const cleanPass =
    opts.host.toLowerCase() === "smtp.gmail.com" ? opts.pass.replace(/\s+/g, "") : opts.pass;
  return nodemailer.createTransport({
    host: opts.host,
    port: opts.port,
    secure: opts.secure,
    pool: true,
    maxConnections: 5,
    maxMessages: 100,
    auth: opts.user && cleanPass ? { user: opts.user, pass: cleanPass } : undefined,
  });
}

function getGlobalTransporter(): Transporter | null {
  const host = env.SMTP_HOST?.trim();
  if (!host) return null;

  const port = env.SMTP_PORT ?? 587;
  const secure =
    env.SMTP_SECURE === "true"
      ? true
      : env.SMTP_SECURE === "false"
        ? false
        : port === 465;
  const user = env.SMTP_USER?.trim() || "";
  const pass = env.SMTP_PASS || "";
  const configKey = `${host}:${port}:${secure}:${user}`;

  if (!cachedTransporter || cachedConfigKey !== configKey) {
    cachedTransporter = buildTransporter({ host, port, secure, user, pass });
    cachedConfigKey = configKey;
  }

  return cachedTransporter;
}

export async function isAutoEmailEnabled(
  tenantId: string,
  feature: AutoEmailFeature,
): Promise<boolean> {
  try {
    const [cfg] = await db
      .select({
        autoReceipt: schema.emailConfigs.autoReceipt,
        autoPo: schema.emailConfigs.autoPo,
        autoShiftZReport: schema.emailConfigs.autoShiftZReport,
        autoOwnerDigest: schema.emailConfigs.autoOwnerDigest,
      })
      .from(schema.emailConfigs)
      .where(eq(schema.emailConfigs.tenantId, tenantId))
      .limit(1);
    if (!cfg) return true;
    return cfg[feature];
  } catch {
    return true;
  }
}

async function recordEmailLog(entry: {
  tenantId?: string;
  storeId?: string;
  toEmail: string;
  subject: string;
  template: string;
  status: "sent" | "preview" | "failed";
  messageId?: string;
  error?: string;
  htmlBody?: string;
  textBody?: string;
}): Promise<void> {
  if (!entry.tenantId) return;
  try {
    await db.insert(schema.emailLogs).values({
      tenantId: entry.tenantId,
      storeId: entry.storeId ?? null,
      toEmail: entry.toEmail,
      subject: entry.subject,
      template: entry.template,
      status: entry.status,
      messageId: entry.messageId ?? null,
      error: entry.error ?? null,
      htmlBody: entry.htmlBody ?? null,
      textBody: entry.textBody ?? null,
    });
  } catch {
    // Logging should never fail the email send result
  }
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const recipients = (Array.isArray(input.to) ? input.to : [input.to])
    .map((e) => e.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    return { sent: false, mode: "skipped", error: "No valid recipient email address" };
  }

  const toJoined = recipients.join(", ");
  const templateName = input.template || "custom";

  // Check for tenant-level custom SMTP / reply-to config
  let transporter: Transporter | null = null;
  let customFrom: string | undefined;
  let configReplyTo: string | undefined;

  if (input.tenantId) {
    try {
      const [cfg] = await db
        .select()
        .from(schema.emailConfigs)
        .where(eq(schema.emailConfigs.tenantId, input.tenantId))
        .limit(1);

      if (cfg?.replyToEmail?.trim()) {
        configReplyTo = cfg.replyToEmail.trim();
      }
      if (cfg?.isCustomSmtpActive && cfg.customSmtpHost?.trim()) {
        const decPass = (cfg.customSmtpPassEnc ? decryptSecret(cfg.customSmtpPassEnc) : "") ?? "";
        transporter = buildTransporter({
          host: cfg.customSmtpHost.trim(),
          port: cfg.customSmtpPort ?? 587,
          secure: cfg.customSmtpSecure,
          user: cfg.customSmtpUser?.trim() || "",
          pass: decPass,
        });
        customFrom = cfg.customSmtpFrom?.trim() || cfg.customSmtpUser?.trim() || undefined;
      }
    } catch {
      // Fall back to global SMTP
    }
  }

  if (!transporter) {
    transporter = getGlobalTransporter();
  }

  if (!transporter) {
    logger.info(
      {
        action: "email.preview",
        to: recipients,
        subject: input.subject,
        attachments: input.attachments?.map((a) => a.filename) ?? [],
      },
      "[email] SMTP_HOST is not configured — logged email preview instead of sending",
    );
    if (!input.skipLog) {
      await recordEmailLog({
        tenantId: input.tenantId,
        storeId: input.storeId,
        toEmail: toJoined,
        subject: input.subject,
        template: templateName,
        status: "preview",
        htmlBody: input.html,
        textBody: input.text,
      });
    }
    return { sent: false, mode: "preview" };
  }

  const userEmail = env.SMTP_USER?.trim();
  const from =
    customFrom ||
    env.SMTP_FROM?.trim() ||
    (userEmail && userEmail.includes("@") ? `MediFlow <${userEmail}>` : "MediFlow <no-reply@mediflow.in>");
  const replyTo =
    input.replyTo?.trim() ||
    configReplyTo ||
    env.SMTP_REPLY_TO?.trim() ||
    (userEmail && userEmail.includes("@") ? userEmail : undefined);

  try {
    const info = await transporter.sendMail({
      from,
      to: toJoined,
      replyTo,
      subject: input.subject,
      text: input.text,
      html: input.html,
      headers: {
        "X-Entity-Ref-ID": randomUUID(),
      },
      attachments: input.attachments?.map((att) => ({
        filename: att.filename,
        content: att.content,
        contentType: att.contentType,
      })),
    });

    logger.info(
      {
        action: "email.sent",
        to: recipients,
        subject: input.subject,
        messageId: info.messageId,
      },
      "Transactional email sent via SMTP",
    );

    if (!input.skipLog) {
      await recordEmailLog({
        tenantId: input.tenantId,
        storeId: input.storeId,
        toEmail: toJoined,
        subject: input.subject,
        template: templateName,
        status: "sent",
        messageId: info.messageId,
        htmlBody: input.html,
        textBody: input.text,
      });
    }

    return {
      sent: true,
      mode: "smtp",
      messageId: info.messageId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error(
      {
        action: "email.failed",
        to: recipients,
        subject: input.subject,
        error: message,
      },
      "Failed to send email via SMTP",
    );
    if (!input.skipLog) {
      await recordEmailLog({
        tenantId: input.tenantId,
        storeId: input.storeId,
        toEmail: toJoined,
        subject: input.subject,
        template: templateName,
        status: "failed",
        error: message,
        htmlBody: input.html,
        textBody: input.text,
      });
    }
    return {
      sent: false,
      mode: "smtp",
      error: message,
    };
  }
}
