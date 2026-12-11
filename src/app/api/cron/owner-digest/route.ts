import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq, isNotNull } from "drizzle-orm";
import { env } from "@/env";
import { db, schema } from "@/server/db";
import { getStoreNotifications } from "@/server/domain/notifications/alerts";
import { isAutoEmailEnabled, sendEmail } from "@/server/email/mailer";
import { buildOwnerDailyDigestEmail } from "@/server/email/templates";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isValidCronToken(token: string | undefined, expected: string | undefined): boolean {
  if (!expected || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.replace(/^Bearer\s+/i, "").trim();

  if (!isValidCronToken(token, env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const tenants = await db
      .select({ id: schema.tenants.id, name: schema.tenants.name, email: schema.tenants.email })
      .from(schema.tenants)
      .where(isNotNull(schema.tenants.email))
      .limit(100);

    const dateLabel = new Date().toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });

    let digestsSent = 0;
    let storesScanned = 0;
    let failed = 0;

    for (const tenant of tenants) {
      try {
        const toEmail = tenant.email?.trim();
        if (!toEmail) continue;
        if (!(await isAutoEmailEnabled(tenant.id, "autoOwnerDigest"))) continue;

        const stores = await db
          .select({ id: schema.stores.id, name: schema.stores.name })
          .from(schema.stores)
          .where(and(eq(schema.stores.tenantId, tenant.id), eq(schema.stores.isActive, true)));

        for (const store of stores) {
          try {
            storesScanned++;
            const alerts = await getStoreNotifications(db, tenant.id, store.id);
            if (alerts.length === 0) continue;

            const rendered = buildOwnerDailyDigestEmail({
              pharmacyName: tenant.name,
              storeName: store.name,
              dateLabel,
              alerts: alerts.map((a) => ({
                title: a.title,
                description: a.message,
                severity: a.type === "danger" ? "critical" : a.type,
              })),
            });
            const res = await sendEmail({
              to: toEmail,
              ...rendered,
              tenantId: tenant.id,
              storeId: store.id,
              template: "owner.digest",
            });
            if (res.sent || res.mode === "preview") {
              digestsSent++;
            }
          } catch (storeErr: unknown) {
            failed++;
            console.error(
              `[cron/owner-digest] Store ${store.id} failed:`,
              storeErr instanceof Error ? storeErr.message : String(storeErr),
            );
          }
        }
      } catch (tenantErr: unknown) {
        failed++;
        console.error(
          `[cron/owner-digest] Tenant ${tenant.id} failed:`,
          tenantErr instanceof Error ? tenantErr.message : String(tenantErr),
        );
      }
    }

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      storesScanned,
      digestsSent,
      failed,
    });
  } catch (err: unknown) {
    console.error("[cron/owner-digest] Failed:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ success: false, error: "Owner digest cron failed" }, { status: 500 });
  }
}

export const POST = GET;
