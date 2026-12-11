import "server-only";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/server/db";

export interface CreateExternalOrderInput {
  source: string;
  customerName: string;
  customerPhone: string;
  items: Array<{ medicineId: string; name: string; qty: number; rate: number }>;
  totalAmountPaise: number;
  notes?: string;
}

/**
 * Server-only domain function — called by `createExternalOrder` (session-auth)
 * and `/api/v1/orders` (API-key auth). Never expose directly in a `"use server"` file.
 */
export async function createExternalOrderForTenant(
  tenantId: string,
  storeId: string | null,
  data: CreateExternalOrderInput,
) {
  const cleanPhone = data.customerPhone.replace(/\D/g, "").slice(-10);
  const orderNo = `ORD-${Date.now().toString().slice(-6)}`;

  const [cust] = await db
    .select({ id: schema.customers.id })
    .from(schema.customers)
    .where(and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.phone, cleanPhone)))
    .limit(1);

  try {
    const [order] = await db
      .insert(schema.externalOrders)
      .values({
        tenantId,
        storeId: storeId || null,
        source: data.source || "whatsapp",
        orderNo,
        customerId: cust?.id || null,
        customerName: data.customerName.trim(),
        customerPhone: cleanPhone,
        status: "received",
        items: data.items,
        totalAmount: data.totalAmountPaise,
        notes: data.notes?.trim() || null,
      })
      .returning();

    try {
      revalidatePath("/dashboard/orders");
    } catch {
      // Safe no-op outside Next.js request context
    }
    return { success: true as const, order };
  } catch (err: unknown) {
    return {
      error: (err instanceof Error ? err.message : String(err)) || "Failed to create order",
    };
  }
}
