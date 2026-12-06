"use server";

import { db, schema } from "@/server/db";
import { eq, and, desc } from "drizzle-orm";
import { requirePermission } from "@/server/rbac";
import { protectedAction } from "@/server/action";
import { revalidatePath } from "next/cache";
import { PENDING_SUPPLIER_PLACEHOLDER_NAME } from "@/lib/pending-supplier";
import { enqueue } from "@/server/jobs/outbox";
import { buildSupplierClaimEmail } from "@/server/email/templates";
import {
  createPurchaseReturn,
  CreatePurchaseReturnSchema,
  getPurchaseReturnById,
  listPurchaseReturns,
  getBatchesForExpiryReturn,
  type CreatePurchaseReturnInput,
  type PurchaseReturnDetail,
  type ExpiryReturnCandidate,
} from "@/server/domain/purchasing/purchase-returns";

export type { CreatePurchaseReturnInput, PurchaseReturnDetail, ExpiryReturnCandidate };

export const createPurchaseReturnAction = protectedAction("purchase.return")
  .schema(CreatePurchaseReturnSchema)
  .action(async ({ parsedInput, ctx }) => {
    const returnRecord = await db.transaction(async (tx) => {
      return createPurchaseReturn(tx, ctx, parsedInput);
    });

    try {
      const detail = await getPurchaseReturnById(db, ctx.tenantId, ctx.storeId, returnRecord.id);
      if (detail?.supplierId) {
        const [[supplier], [store]] = await Promise.all([
          db
            .select({ name: schema.suppliers.name, email: schema.suppliers.email })
            .from(schema.suppliers)
            .where(and(eq(schema.suppliers.id, detail.supplierId), eq(schema.suppliers.tenantId, ctx.tenantId)))
            .limit(1),
          db
            .select({ name: schema.stores.name, gstin: schema.stores.gstin })
            .from(schema.stores)
            .where(eq(schema.stores.id, ctx.storeId))
            .limit(1),
        ]);
        const toEmail = supplier?.email?.trim();
        if (toEmail) {
          const rendered = buildSupplierClaimEmail({
            kind: "purchase_return",
            supplierName: supplier?.name || detail.supplierName || "Supplier",
            storeName: store?.name || "MediFlow Pharmacy",
            storeGstin: store?.gstin,
            documentNo: returnRecord.returnNo,
            totalPaise: detail.totalAmount ?? 0,
            itemCount: detail.items.length,
            notes: detail.reason,
          });
          await enqueue(db, ctx.tenantId, "email.send", { to: toEmail, ...rendered });
        }
      }
    } catch {
      // Email failure should not block purchase return
    }

    revalidatePath("/dashboard/purchases/returns");
    revalidatePath("/dashboard/purchases/expiry-returns");
    revalidatePath("/dashboard/purchases");
    revalidatePath("/dashboard/inventory");
    revalidatePath("/dashboard/inventory/quarantine");
    revalidatePath(`/dashboard/purchases/${parsedInput.purchaseId}`);

    return {
      success: true,
      returnId: returnRecord.id,
      returnNo: returnRecord.returnNo,
    };
  });

export async function getPurchaseReturns(options?: {
  supplierId?: string;
  limit?: number;
  offset?: number;
}) {
  const ctx = await requirePermission("purchase.view");
  return listPurchaseReturns(db, ctx.tenantId, ctx.storeId, options);
}

export async function getPurchaseReturn(returnId: string) {
  const ctx = await requirePermission("purchase.view");
  return getPurchaseReturnById(db, ctx.tenantId, ctx.storeId, returnId);
}

export async function getExpiryReturnCandidatesAction(daysAhead = 60) {
  const ctx = await requirePermission("purchase.view");
  return getBatchesForExpiryReturn(db, ctx.tenantId, ctx.storeId, daysAhead);
}

/**
 * Loads a purchase with its items and current batch stock for initiating a return.
 */
export async function getPurchaseForReturn(purchaseId: string) {
  const ctx = await requirePermission("purchase.view");

  const [res] = await db
    .select({
      purchase: schema.purchases,
      supplier: schema.suppliers,
    })
    .from(schema.purchases)
    .innerJoin(schema.suppliers, eq(schema.purchases.supplierId, schema.suppliers.id))
    .where(
      and(
        eq(schema.purchases.id, purchaseId),
        eq(schema.purchases.tenantId, ctx.tenantId),
        eq(schema.purchases.storeId, ctx.storeId)
      )
    )
    .limit(1);

  if (!res) return null;

  const items = await db
    .select({
      item: schema.purchaseItems,
      med: schema.medicines,
      batch: schema.batches,
    })
    .from(schema.purchaseItems)
    .innerJoin(schema.medicines, eq(schema.purchaseItems.medicineId, schema.medicines.id))
    .innerJoin(schema.batches, eq(schema.purchaseItems.batchId, schema.batches.id))
    .where(
      and(
        eq(schema.purchaseItems.purchaseId, purchaseId),
        eq(schema.purchaseItems.tenantId, ctx.tenantId)
      )
    );

  const supplierDisplay =
    res.supplier.name === PENDING_SUPPLIER_PLACEHOLDER_NAME
      ? {
          ...res.supplier,
          name: res.purchase.pendingSupplierMeta?.name
            ? `${res.purchase.pendingSupplierMeta.name} (Unregistered)`
            : "Unregistered Supplier",
        }
      : res.supplier;

  return {
    purchase: res.purchase,
    supplier: supplierDisplay,
    items: items.map((i) => {
      const upp = Math.max(1, i.item.unitsPerPack ?? 1);
      return {
        ...i.item,
        medicineName: i.med.name,
        currentBatchStock: i.batch.qtyOnHand,
        availableToReturn: Math.min(
          i.item.qty - (i.item.returnedQty ?? 0),
          Math.floor(i.batch.qtyOnHand / upp),
        ),
      };
    }),
  };
}
