"use server";

import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { revalidatePath } from "next/cache";
import { protectedAction } from "@/server/action";
import { requirePermission } from "@/server/rbac";
import { enqueue } from "@/server/jobs/outbox";
import { isAutoEmailEnabled, sendEmail } from "@/server/email/mailer";
import { buildPurchaseOrderEmail } from "@/server/email/templates";
import { generatePurchaseOrderPdf } from "@/server/email/pdf";
import {
  CreatePurchaseOrderSchema,
  createPurchaseOrder,
  approvePurchaseOrder,
  markPurchaseOrderSent,
  cancelPurchaseOrder,
  getPurchaseOrderById,
  listPurchaseOrders,
} from "@/server/domain/purchasing/purchase-orders";

function revalidatePOPaths(id?: string) {
  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/purchases/orders");
  if (id) {
    revalidatePath(`/dashboard/purchases/orders/${id}`);
    revalidatePath(`/dashboard/purchases/orders/${id}/print`);
  }
}

/** Plain Server Component read: list purchase orders */
export async function getPurchaseOrders(filters?: { status?: string; supplierId?: string }) {
  const ctx = await requirePermission("purchase.view");
  return listPurchaseOrders(db, ctx.tenantId, ctx.storeId, filters);
}

/** Plain Server Component read: get purchase order by ID */
export async function getPurchaseOrder(id: string) {
  const ctx = await requirePermission("purchase.view");
  return getPurchaseOrderById(db, ctx.tenantId, id);
}

/** Action: Create Purchase Order (Draft) */
export const createPurchaseOrderAction = protectedAction("purchase.create")
  .schema(CreatePurchaseOrderSchema)
  .action(async ({ parsedInput, ctx }) => {
    const result = await db.transaction(async (tx) => {
      return createPurchaseOrder(tx, ctx, parsedInput);
    });

    revalidatePOPaths(result.id);
    return result;
  });

/** Action: Approve Purchase Order */
export const approvePurchaseOrderAction = protectedAction("purchase.approve")
  .schema(z.object({ poId: z.string().uuid() }))
  .action(async ({ parsedInput, ctx }) => {
    const result = await db.transaction(async (tx) => {
      return approvePurchaseOrder(tx, ctx, parsedInput.poId);
    });

    revalidatePOPaths(parsedInput.poId);
    return result;
  });

/** Action: Mark Purchase Order as Sent (and email supplier if email is on file) */
export const markPurchaseOrderSentAction = protectedAction("purchase.create")
  .schema(z.object({ poId: z.string().uuid() }))
  .action(async ({ parsedInput, ctx }) => {
    const result = await db.transaction(async (tx) => {
      return markPurchaseOrderSent(tx, ctx, parsedInput.poId);
    });

    try {
      const autoPo = await isAutoEmailEnabled(ctx.tenantId, "autoPo");
      const po = autoPo ? await getPurchaseOrderById(db, ctx.tenantId, parsedInput.poId) : null;
      const supplierEmail = po?.supplierEmail?.trim();
      if (po && supplierEmail) {
        const [store] = await db
          .select({ name: schema.stores.name, gstin: schema.stores.gstin, address: schema.stores.address })
          .from(schema.stores)
          .where(eq(schema.stores.id, ctx.storeId))
          .limit(1);

        const items = po.items.map((it) => {
          const qty = it.qty ?? 0;
          const ratePaise = it.rate ?? 0;
          return {
            name: it.medicineName || "Medicine",
            qty,
            unitLabel: it.packUnit,
            ratePaise,
            amountPaise: qty * ratePaise,
          };
        });
        const totalPaise = po.estimatedTotal || items.reduce((sum, it) => sum + it.amountPaise, 0);

        const rendered = buildPurchaseOrderEmail({
          supplierName: po.supplierName || "Supplier",
          storeName: store?.name || "MediFlow Pharmacy",
          storeGstin: store?.gstin,
          storeAddress: store?.address,
          poNumber: po.poNo,
          expectedDate: po.expectedDate ? String(po.expectedDate) : null,
          notes: po.notes,
          items,
          totalPaise,
        });

        const pdfBuffer = await generatePurchaseOrderPdf({
          storeName: store?.name || "MediFlow Pharmacy",
          storeGstin: store?.gstin,
          storeAddress: store?.address,
          poNumber: po.poNo,
          expectedDate: po.expectedDate ? String(po.expectedDate) : null,
          supplierName: po.supplierName || "Supplier",
          items,
          totalPaise,
          notes: po.notes,
        });

        const res = await sendEmail({
          to: supplierEmail,
          ...rendered,
          tenantId: ctx.tenantId,
          storeId: ctx.storeId,
          template: "purchase.order",
          attachments: [
            {
              filename: `${po.poNo.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`,
              content: pdfBuffer,
              contentType: "application/pdf",
            },
          ],
        });
        if (res.mode === "smtp" && !res.sent) {
          await enqueue(db, ctx.tenantId, "email.send", {
            to: supplierEmail,
            ...rendered,
            storeId: ctx.storeId,
            template: "purchase.order",
          });
        }
      }
    } catch {
      // Email queuing failure should never block PO status update
    }

    revalidatePOPaths(parsedInput.poId);
    return result;
  });

/** Action: Cancel Purchase Order */
export const cancelPurchaseOrderAction = protectedAction("purchase.create")
  .schema(z.object({ poId: z.string().uuid(), reason: z.string().min(1, "Reason is required").max(500) }))
  .action(async ({ parsedInput, ctx }) => {
    const result = await db.transaction(async (tx) => {
      return cancelPurchaseOrder(tx, ctx, parsedInput.poId, parsedInput.reason);
    });

    revalidatePOPaths(parsedInput.poId);
    return result;
  });

export async function emailPurchaseOrderAction(input: {
  poId: string;
  email: string;
}): Promise<{ success: boolean; mode?: string; error?: string }> {
  const ctx = await requirePermission("purchase.view");
  const cleanEmail = input.email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) {
    return { success: false, error: "Enter a valid supplier email address." };
  }

  const po = await getPurchaseOrderById(db, ctx.tenantId, input.poId);
  if (!po) return { success: false, error: "Purchase Order not found." };

  const [store] = await db
    .select({ name: schema.stores.name, gstin: schema.stores.gstin, address: schema.stores.address })
    .from(schema.stores)
    .where(eq(schema.stores.id, ctx.storeId))
    .limit(1);

  const items = po.items.map((it) => {
    const qty = it.qty ?? 0;
    const ratePaise = it.rate ?? 0;
    return {
      name: it.medicineName || "Medicine",
      qty,
      unitLabel: it.packUnit,
      ratePaise,
      amountPaise: qty * ratePaise,
    };
  });
  const totalPaise = po.estimatedTotal || items.reduce((sum, it) => sum + it.amountPaise, 0);

  const rendered = buildPurchaseOrderEmail({
    supplierName: po.supplierName || "Supplier",
    storeName: store?.name || "MediFlow Pharmacy",
    storeGstin: store?.gstin,
    storeAddress: store?.address,
    poNumber: po.poNo,
    expectedDate: po.expectedDate ? String(po.expectedDate) : null,
    notes: po.notes,
    items,
    totalPaise,
  });

  const pdfBuffer = await generatePurchaseOrderPdf({
    storeName: store?.name || "MediFlow Pharmacy",
    storeGstin: store?.gstin,
    storeAddress: store?.address,
    poNumber: po.poNo,
    expectedDate: po.expectedDate ? String(po.expectedDate) : null,
    supplierName: po.supplierName || "Supplier",
    items,
    totalPaise,
    notes: po.notes,
  });

  const res = await sendEmail({
    to: cleanEmail,
    ...rendered,
    tenantId: ctx.tenantId,
    storeId: ctx.storeId,
    template: "purchase.order.manual",
    attachments: [
      {
        filename: `${po.poNo.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`,
        content: pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  });

  if (res.mode === "smtp" && !res.sent) {
    return { success: false, error: res.error || "Failed to send PO email." };
  }
  return { success: true, mode: res.mode };
}

