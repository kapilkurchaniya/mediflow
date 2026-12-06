import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/env";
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
}

export interface SendEmailResult {
  sent: boolean;
  mode: "smtp" | "preview" | "skipped";
  messageId?: string;
  error?: string;
}

let cachedTransporter: Transporter | null = null;
let cachedConfigKey = "";

export function isSmtpConfigured(): boolean {
  return Boolean(env.SMTP_HOST?.trim());
}

export function getAppBaseUrl(): string {
  return (env.APP_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
}

function getTransporter(): Transporter | null {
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
  const rawPass = env.SMTP_PASS || "";
  const pass = host.toLowerCase() === "smtp.gmail.com" ? rawPass.replace(/\s+/g, "") : rawPass;
  const configKey = `${host}:${port}:${secure}:${user}`;

  if (!cachedTransporter || cachedConfigKey !== configKey) {
    cachedTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      auth: user && pass ? { user, pass } : undefined,
    });
    cachedConfigKey = configKey;
  }

  return cachedTransporter;
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const recipients = (Array.isArray(input.to) ? input.to : [input.to])
    .map((e) => e.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    return { sent: false, mode: "skipped", error: "No valid recipient email address" };
  }

  const transporter = getTransporter();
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
    return { sent: false, mode: "preview" };
  }

  const userEmail = env.SMTP_USER?.trim();
  const from =
    env.SMTP_FROM?.trim() ||
    (userEmail && userEmail.includes("@") ? `MediFlow <${userEmail}>` : "MediFlow <no-reply@mediflow.in>");
  const replyTo = input.replyTo?.trim() || env.SMTP_REPLY_TO?.trim() || undefined;

  try {
    const info = await transporter.sendMail({
      from,
      to: recipients.join(", "),
      replyTo,
      subject: input.subject,
      text: input.text,
      html: input.html,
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
    return {
      sent: false,
      mode: "smtp",
      error: message,
    };
  }
}
