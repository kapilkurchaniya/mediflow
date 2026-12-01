import { NextRequest } from "next/server";
import { db, schema } from "@/server/db";
import { and, eq } from "drizzle-orm";
import { authenticateDevice } from "@/server/domain/devices/auth";
import { requirePermission, type AuthCtx } from "@/server/rbac";
import type { Permission } from "@/lib/permissions";
import { DomainError } from "@/server/errors";

/**
 * Production POS request authenticator supporting both:
 * 1. Cashier session cookies (standard web POS browser)
 * 2. Device Bearer token (hardware POS / mobile / automated load runner)
 */
export async function authenticatePosRequest(req: NextRequest): Promise<AuthCtx> {
  const authHeader = req.headers.get("authorization");

  if (authHeader && (authHeader.startsWith("Bearer mf_dev_") || authHeader.startsWith("mf_dev_"))) {
    const dev = await authenticateDevice(db, authHeader);

    // Resolve an active user in this tenant to bind cashier identity
    const [membership] = await db
      .select({
        userId: schema.memberships.userId,
        userName: schema.users.name,
        userEmail: schema.users.email,
        pharmacistRegNo: schema.users.pharmacistRegNo,
      })
      .from(schema.memberships)
      .innerJoin(schema.users, eq(schema.memberships.userId, schema.users.id))
      .where(
        and(
          eq(schema.memberships.tenantId, dev.tenantId),
          eq(schema.memberships.status, "active"),
        ),
      )
      .limit(1);

    let userId = membership?.userId;
    let userName = membership?.userName || "POS Device Cashier";
    let userEmail = membership?.userEmail || "device@mediflow.internal";
    let pharmacistRegNo = membership?.pharmacistRegNo || null;

    if (!userId) {
      const [deviceRow] = await db
        .select({
          userId: schema.devices.createdBy,
          userName: schema.users.name,
          userEmail: schema.users.email,
          pharmacistRegNo: schema.users.pharmacistRegNo,
        })
        .from(schema.devices)
        .innerJoin(schema.users, eq(schema.devices.createdBy, schema.users.id))
        .innerJoin(
          schema.memberships,
          and(
            eq(schema.memberships.userId, schema.users.id),
            eq(schema.memberships.tenantId, dev.tenantId),
            eq(schema.memberships.status, "active"),
          ),
        )
        .where(and(eq(schema.devices.id, dev.deviceId), eq(schema.devices.tenantId, dev.tenantId)))
        .limit(1);

      if (!deviceRow?.userId) {
        throw new DomainError(
          "UNAUTHORIZED",
          "No active tenant membership found for this POS device.",
        );
      }

      userId = deviceRow.userId;
      userName = deviceRow.userName || userName;
      userEmail = deviceRow.userEmail || userEmail;
      pharmacistRegNo = deviceRow.pharmacistRegNo || null;
    }

    return {
      tenantId: dev.tenantId,
      storeId: dev.storeId,
      userId,
      user: {
        id: userId,
        name: userName,
        email: userEmail,
        pharmacistRegNo,
      },
      permissions: new Set<Permission>(["sale.create", "sale.view", "inventory.view", "medicine.view"]),
      allowedStoreIds: [dev.storeId],
    };
  }

  try {
    return await requirePermission("sale.create");
  } catch {
    throw new DomainError("UNAUTHORIZED", "Valid cashier session or device credentials required.");
  }
}
