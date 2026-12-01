import { NextRequest, NextResponse } from "next/server";
import { db } from "@/server/db";
import { requireMobileAuth } from "@/server/domain/mobile/middleware";
import { collectCashForDelivery } from "@/server/domain/mobile/payments";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireMobileAuth(req, {
      allowedRoles: ["owner", "manager", "admin", "delivery_staff"],
    });
    if (!auth.authorized) return auth.response;

    const body = await req.json();
    const { deliveryOrderId, amountPaise } = body;

    if (!deliveryOrderId || !Number.isInteger(amountPaise) || amountPaise <= 0) {
      return NextResponse.json(
        { success: false, error: "INVALID_REQUEST", message: "deliveryOrderId and positive integer amountPaise required" },
        { status: 400 },
      );
    }

    const result = await collectCashForDelivery(db, {
      tenantId: auth.context.tenantId,
      deliveryOrderId,
      amountPaise,
      actorUserId: auth.context.userId,
      actorScope: {
        role: auth.context.role,
        allStores: auth.context.allStores,
        storeIds: auth.context.storeIds,
      },
    });

    return NextResponse.json({ success: true, data: result }, { status: 200 });
  } catch (err: unknown) {
    const msg = (err as Error)?.message || "";
    if (msg.includes("STORE_ACCESS_DENIED") || msg.includes("DELIVERY_STAFF_MISMATCH")) {
      return NextResponse.json({ success: false, error: "FORBIDDEN" }, { status: 403 });
    }
    if (msg.includes("PAYMENT_ALREADY_COLLECTED")) {
      return NextResponse.json({ success: false, error: "PAYMENT_ALREADY_COLLECTED" }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
