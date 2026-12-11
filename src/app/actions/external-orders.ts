"use server";

import { db, schema } from "@/server/db";
import { eq, and, desc } from "drizzle-orm";
import { requirePermission } from "@/server/rbac";
import { revalidatePath } from "next/cache";
import {
  createExternalOrderForTenant,
  type CreateExternalOrderInput,
} from "@/server/domain/external-orders";

export async function getExternalOrders(statusFilter?: string) {
  const ctx = await requirePermission("sale.view");

  const conditions = [eq(schema.externalOrders.tenantId, ctx.tenantId)];

  if (statusFilter && statusFilter !== "all") {
    conditions.push(eq(schema.externalOrders.status, statusFilter));
  }

  return db
    .select()
    .from(schema.externalOrders)
    .where(and(...conditions))
    .orderBy(desc(schema.externalOrders.createdAt))
    .limit(100);
}

export async function getOrderById(orderId: string) {
  const ctx = await requirePermission("sale.view");

  const [order] = await db
    .select()
    .from(schema.externalOrders)
    .where(and(eq(schema.externalOrders.id, orderId), eq(schema.externalOrders.tenantId, ctx.tenantId)))
    .limit(1);

  return order || null;
}

export async function updateOrderStatus(orderId: string, status: string) {
  const ctx = await requirePermission("sale.create");

  try {
    await db
      .update(schema.externalOrders)
      .set({ status })
      .where(and(eq(schema.externalOrders.id, orderId), eq(schema.externalOrders.tenantId, ctx.tenantId)));

    revalidatePath("/dashboard/orders");
    revalidatePath(`/dashboard/orders/${orderId}`);
    return { success: true };
  } catch (err: unknown) {
    return { error: (err instanceof Error ? err.message : String(err)) || "Failed to update order status" };
  }
}

export async function createExternalOrder(data: CreateExternalOrderInput) {
  // Session-based action — tenantId comes from the authenticated session only.
  const ctx = await requirePermission("sale.create");
  return createExternalOrderForTenant(ctx.tenantId, ctx.storeId, data);
}
