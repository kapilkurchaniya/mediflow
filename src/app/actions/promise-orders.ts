"use server";

import { db, schema } from "@/server/db";
import { eq, and, desc } from "drizzle-orm";
import { requirePermission } from "@/server/rbac";
import { revalidatePath } from "next/cache";
import { enqueue } from "@/server/jobs/outbox";
import { buildPromiseOrderReadyEmail } from "@/server/email/templates";

export async function getPromiseOrders(filters?: { status?: string }) {
  const ctx = await requirePermission("sale.view");

  const conditions = [
    eq(schema.promiseOrders.tenantId, ctx.tenantId),
    eq(schema.promiseOrders.storeId, ctx.storeId),
  ];

  if (filters?.status && filters.status !== "all") {
    conditions.push(eq(schema.promiseOrders.status, filters.status));
  }

  const list = await db
    .select({
      id: schema.promiseOrders.id,
      customerName: schema.promiseOrders.customerName,
      customerPhone: schema.promiseOrders.customerPhone,
      medicineId: schema.promiseOrders.medicineId,
      medicineName: schema.promiseOrders.medicineName,
      qtyRequested: schema.promiseOrders.qtyRequested,
      status: schema.promiseOrders.status,
      saleId: schema.promiseOrders.saleId,
      purchaseOrderId: schema.promiseOrders.purchaseOrderId,
      notes: schema.promiseOrders.notes,
      promisedDate: schema.promiseOrders.promisedDate,
      createdAt: schema.promiseOrders.createdAt,
      customerId: schema.promiseOrders.customerId,
      rackCode: schema.racks.code,
    })
    .from(schema.promiseOrders)
    .leftJoin(schema.medicines, eq(schema.promiseOrders.medicineId, schema.medicines.id))
    .leftJoin(
      schema.storeMedicineSettings,
      and(
        eq(schema.storeMedicineSettings.medicineId, schema.promiseOrders.medicineId),
        eq(schema.storeMedicineSettings.storeId, schema.promiseOrders.storeId),
        eq(schema.storeMedicineSettings.tenantId, schema.promiseOrders.tenantId),
      ),
    )
    .leftJoin(
      schema.racks,
      and(
        eq(schema.racks.id, schema.storeMedicineSettings.rackId),
        eq(schema.racks.storeId, schema.promiseOrders.storeId),
        eq(schema.racks.tenantId, schema.promiseOrders.tenantId),
      ),
    )
    .where(and(...conditions))
    .orderBy(desc(schema.promiseOrders.createdAt));

  return list;
}

export async function createPromiseOrder(data: {
  customerName: string;
  customerPhone: string;
  medicineId: string;
  medicineName?: string;
  qtyRequested: number;
  notes?: string;
  promisedDate?: string;
  customerId?: string | null;
}) {
  const ctx = await requirePermission("sale.create");

  if (!data.customerName?.trim()) return { error: "Customer name is required" };
  if (!data.customerPhone?.trim()) return { error: "Customer phone is required" };
  if (!data.medicineId) return { error: "Medicine is required" };
  if (!data.qtyRequested || data.qtyRequested < 1) return { error: "Quantity must be at least 1" };

  try {
    let effectiveMedName = data.medicineName?.trim();
    if (!effectiveMedName) {
      const [med] = await db
        .select({ name: schema.medicines.name })
        .from(schema.medicines)
        .where(and(eq(schema.medicines.id, data.medicineId), eq(schema.medicines.tenantId, ctx.tenantId)));
      effectiveMedName = med?.name || "Medicine";
    }

    const [order] = await db
      .insert(schema.promiseOrders)
      .values({
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
        customerId: data.customerId || null,
        customerName: data.customerName.trim(),
        customerPhone: data.customerPhone.trim(),
        medicineId: data.medicineId,
        medicineName: effectiveMedName,
        qtyRequested: data.qtyRequested,
        status: "pending",
        notes: data.notes?.trim() || null,
        promisedDate: data.promisedDate || null,
        createdBy: ctx.userId,
      })
      .returning();

    revalidatePath("/dashboard/sales/promise-orders");
    revalidatePath("/dashboard/purchases");
    return { success: true, order };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export async function updatePromiseOrderStatus(
  id: string,
  status: "pending" | "ordered" | "fulfilled" | "cancelled",
  options?: {
    saleId?: string;
    purchaseOrderId?: string;
  }
) {
  const ctx = await requirePermission("sale.create");

  try {
    const updateValues: Record<string, unknown> = { status };
    if (options?.saleId) updateValues.saleId = options.saleId;
    if (options?.purchaseOrderId) updateValues.purchaseOrderId = options.purchaseOrderId;

    const [updated] = await db
      .update(schema.promiseOrders)
      .set(updateValues)
      .where(
        and(
          eq(schema.promiseOrders.id, id),
          eq(schema.promiseOrders.tenantId, ctx.tenantId),
          eq(schema.promiseOrders.storeId, ctx.storeId)
        )
      )
      .returning();

    if (status === "fulfilled" && updated?.customerId) {
      try {
        const [[cust], [store]] = await Promise.all([
          db
            .select({ name: schema.customers.name, email: schema.customers.email })
            .from(schema.customers)
            .where(eq(schema.customers.id, updated.customerId))
            .limit(1),
          db
            .select({ name: schema.stores.name, phone: schema.stores.phone })
            .from(schema.stores)
            .where(eq(schema.stores.id, ctx.storeId))
            .limit(1),
        ]);
        const toEmail = cust?.email?.trim();
        if (toEmail) {
          const rendered = buildPromiseOrderReadyEmail({
            customerName: cust?.name || updated.customerName,
            storeName: store?.name || "MediFlow Pharmacy",
            storePhone: store?.phone,
            medicineName: updated.medicineName,
            qtyRequested: updated.qtyRequested,
          });
          await enqueue(db, ctx.tenantId, "email.send", { to: toEmail, ...rendered });
        }
      } catch {
        // Email failure should not block promise order update
      }
    }

    revalidatePath("/dashboard/sales/promise-orders");
    return { success: true, order: updated };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}
