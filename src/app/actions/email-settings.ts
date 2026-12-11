"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/server/db";
import { requirePermission } from "@/server/rbac";
import { encryptSecret } from "@/server/crypto";
import { isSafePublicSmtpHost, isSmtpConfigured, sendEmail } from "@/server/email/mailer";
import { renderCallout, renderEmailLayout } from "@/server/email/layout";

const SaveEmailSettingsSchema = z
  .object({
    autoReceipt: z.boolean(),
    autoPo: z.boolean(),
    autoShiftZReport: z.boolean(),
    autoOwnerDigest: z.boolean(),
    replyToEmail: z.string().trim().email("Enter a valid Reply-To email").or(z.literal("")).optional(),
    isCustomSmtpActive: z.boolean(),
    customSmtpHost: z.string().trim().optional(),
    customSmtpPort: z.coerce.number().int().min(1).max(65535).default(587),
    customSmtpSecure: z.boolean().default(false),
    customSmtpUser: z.string().trim().optional(),
    customSmtpPass: z.string().optional(),
    customSmtpFrom: z.string().trim().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.isCustomSmtpActive) {
      if (!data.customSmtpHost || !isSafePublicSmtpHost(data.customSmtpHost)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customSmtpHost"],
          message: "Enter a valid public SMTP hostname (e.g. smtp.gmail.com).",
        });
      }
      if (!data.customSmtpUser) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customSmtpUser"],
          message: "SMTP username is required when Custom SMTP is enabled.",
        });
      }
    }
  });

export async function getEmailSettingsAction() {
  const ctx = await requirePermission("settings.manage");

  const [[config], [tenant], logs] = await Promise.all([
    db
      .select()
      .from(schema.emailConfigs)
      .where(eq(schema.emailConfigs.tenantId, ctx.tenantId))
      .limit(1),
    db
      .select({ name: schema.tenants.name, email: schema.tenants.email })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, ctx.tenantId))
      .limit(1),
    db
      .select({
        id: schema.emailLogs.id,
        toEmail: schema.emailLogs.toEmail,
        subject: schema.emailLogs.subject,
        template: schema.emailLogs.template,
        status: schema.emailLogs.status,
        messageId: schema.emailLogs.messageId,
        error: schema.emailLogs.error,
        createdAt: schema.emailLogs.createdAt,
      })
      .from(schema.emailLogs)
      .where(eq(schema.emailLogs.tenantId, ctx.tenantId))
      .orderBy(desc(schema.emailLogs.createdAt))
      .limit(30),
  ]);

  return {
    smtpConfigured: isSmtpConfigured(),
    tenantName: tenant?.name ?? "MediFlow Pharmacy",
    tenantEmail: tenant?.email ?? "",
    config: {
      autoReceipt: config?.autoReceipt ?? true,
      autoPo: config?.autoPo ?? true,
      autoShiftZReport: config?.autoShiftZReport ?? true,
      autoOwnerDigest: config?.autoOwnerDigest ?? true,
      replyToEmail: config?.replyToEmail ?? "",
      isCustomSmtpActive: config?.isCustomSmtpActive ?? false,
      customSmtpHost: config?.customSmtpHost ?? "",
      customSmtpPort: config?.customSmtpPort ?? 587,
      customSmtpSecure: config?.customSmtpSecure ?? false,
      customSmtpUser: config?.customSmtpUser ?? "",
      customSmtpFrom: config?.customSmtpFrom ?? "",
      hasCustomSmtpPass: Boolean(config?.customSmtpPassEnc),
    },
    logs,
  };
}

export async function saveEmailSettingsAction(rawInput: z.infer<typeof SaveEmailSettingsSchema>) {
  try {
    const ctx = await requirePermission("settings.manage");
    const parsed = SaveEmailSettingsSchema.parse(rawInput);

    const [existing] = await db
      .select({ id: schema.emailConfigs.id, customSmtpPassEnc: schema.emailConfigs.customSmtpPassEnc })
      .from(schema.emailConfigs)
      .where(eq(schema.emailConfigs.tenantId, ctx.tenantId))
      .limit(1);

    const nextPassEnc =
      parsed.customSmtpPass && parsed.customSmtpPass.trim().length > 0
        ? encryptSecret(parsed.customSmtpPass.trim())
        : existing?.customSmtpPassEnc ?? null;

    const values = {
      tenantId: ctx.tenantId,
      autoReceipt: parsed.autoReceipt,
      autoPo: parsed.autoPo,
      autoShiftZReport: parsed.autoShiftZReport,
      autoOwnerDigest: parsed.autoOwnerDigest,
      replyToEmail: parsed.replyToEmail?.trim() || null,
      isCustomSmtpActive: parsed.isCustomSmtpActive,
      customSmtpHost: parsed.customSmtpHost?.trim() || null,
      customSmtpPort: parsed.customSmtpPort,
      customSmtpSecure: parsed.customSmtpSecure,
      customSmtpUser: parsed.customSmtpUser?.trim() || null,
      customSmtpPassEnc: nextPassEnc,
      customSmtpFrom: parsed.customSmtpFrom?.trim() || null,
      updatedAt: new Date(),
    };

    if (existing) {
      await db
        .update(schema.emailConfigs)
        .set(values)
        .where(eq(schema.emailConfigs.id, existing.id));
    } else {
      await db.insert(schema.emailConfigs).values(values);
    }

    revalidatePath("/dashboard/settings/email");
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to save email settings",
    };
  }
}

export async function sendTestEmailAction(toEmail: string) {
  try {
    const ctx = await requirePermission("settings.manage");
    const cleanEmail = toEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return { success: false, error: "Enter a valid recipient email address." };
    }

    const [tenant] = await db
      .select({ name: schema.tenants.name })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, ctx.tenantId))
      .limit(1);

    const pharmacyName = tenant?.name ?? "MediFlow Pharmacy";
    const html = renderEmailLayout({
      preheader: `Test email from ${pharmacyName} — your Nodemailer SMTP setup is working.`,
      badge: "SMTP Test",
      badgeTone: "success",
      title: "Email Delivery Is Working",
      subtitle: pharmacyName,
      brandContext: pharmacyName,
      bodyHtml: `
        <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
          This test email confirms that outbound email delivery for <strong>${pharmacyName}</strong> is configured properly.
        </p>
        ${renderCallout(
          "success",
          "Ready for Receipts, POs & Alerts",
          "Customer GST bills, supplier Purchase Orders, shift Z-Reports, and daily alerts can now be delivered automatically.",
        )}
      `,
    });

    const res = await sendEmail({
      to: cleanEmail,
      subject: `MediFlow Test Email — ${pharmacyName}`,
      html,
      text: `Test email from ${pharmacyName}. Outbound email delivery is working.`,
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
      template: "test.email",
    });

    revalidatePath("/dashboard/settings/email");
    if (res.mode === "smtp" && !res.sent) {
      return { success: false, error: res.error || "SMTP test failed" };
    }
    return { success: true, mode: res.mode };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to send test email",
    };
  }
}

export async function resendEmailLogAction(logId: string) {
  try {
    const ctx = await requirePermission("settings.manage");
    const [row] = await db
      .select()
      .from(schema.emailLogs)
      .where(and(eq(schema.emailLogs.id, logId), eq(schema.emailLogs.tenantId, ctx.tenantId)))
      .limit(1);

    if (!row) {
      return { success: false, error: "Email log entry not found." };
    }

    const res = await sendEmail({
      to: row.toEmail,
      subject: row.subject,
      html: row.htmlBody || `<p>${row.textBody || row.subject}</p>`,
      text: row.textBody || row.subject,
      tenantId: ctx.tenantId,
      storeId: row.storeId ?? ctx.storeId,
      template: `${row.template}.resend`,
    });

    revalidatePath("/dashboard/settings/email");
    if (res.mode === "smtp" && !res.sent) {
      return { success: false, error: res.error || "Failed to resend email" };
    }
    return { success: true, mode: res.mode };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to resend email",
    };
  }
}
