import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/env";
import { processOutbox } from "@/server/jobs/outbox";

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
    const { searchParams } = new URL(req.url);
    const parsedLimit = Number.parseInt(searchParams.get("limit") || "50", 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 50;

    const stats = await processOutbox(limit);

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...stats,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/outbox] Processing error:", message);
    return NextResponse.json(
      { success: false, error: "Outbox processing failed" },
      { status: 500 }
    );
  }
}

export const POST = GET;
