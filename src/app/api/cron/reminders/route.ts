import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { db, schema } from "@/server/db";
import { eq, and, lte } from "drizzle-orm";
import { env } from "@/env";
import { enqueue } from "@/server/jobs/outbox";
import { recordWorkerSuccess, recordWorkerFailure } from "@/server/observability/heartbeat";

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
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

    let enqueuedCount = 0;

    await db.transaction(async (tx) => {
      const dueReminders = await tx
        .select({
          id: schema.reminders.id,
          tenantId: schema.reminders.tenantId,
        })
        .from(schema.reminders)
        .where(
          and(
            eq(schema.reminders.status, "pending"),
            lte(schema.reminders.scheduledDate, today)
          )
        )
        .for("update", { skipLocked: true })
        .limit(200);

      for (const r of dueReminders) {
        const [claimed] = await tx
          .update(schema.reminders)
          .set({ status: "queued" })
          .where(and(eq(schema.reminders.id, r.id), eq(schema.reminders.status, "pending")))
          .returning({ id: schema.reminders.id });
        if (claimed) {
          await enqueue(tx, r.tenantId, "reminder.send", { reminderId: r.id });
          enqueuedCount++;
        }
      }
    });

    await recordWorkerSuccess(db, "reminders_cron", { enqueued: enqueuedCount }).catch(() => {});

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      enqueued: enqueuedCount,
    });
  } catch (err: unknown) {
    await recordWorkerFailure(db, "reminders_cron").catch(() => {});
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/reminders] Error enqueuing reminders:", message);
    return NextResponse.json(
      { success: false, error: "Reminders cron job failed" },
      { status: 500 }
    );
  }
}

export const POST = GET;
