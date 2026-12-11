"use server";

import { z } from "zod";
import { db, schema } from "@/server/db";
import { eq, and, desc, gte, lte, isNotNull, ilike, or, sql } from "drizzle-orm";
import { requirePermission } from "@/server/rbac";
import { protectedAction } from "@/server/action";
import { revalidatePath } from "next/cache";
import { isUniqueViolation } from "@/server/db/errors";
import { DomainError } from "@/server/errors";
import type { PendingSupplierMeta } from "@/lib/pending-supplier";
import {
  createPurchase,
  CreatePurchaseSchema,
  type CreatePurchaseInput,
  type PurchaseItemInput,
} from "@/server/domain/purchases";
import { getMedicineSupplierHistory } from "@/server/domain/purchasing/supplier-history";

export type { PurchaseItemInput };

export async function getMedicineSupplierHistoryAction(medicineId: string) {
  const ctx = await requirePermission("purchase.view");
  const validId = z.string().uuid().parse(medicineId);
  return getMedicineSupplierHistory(db, ctx.tenantId, validId);
}

export async function getPurchases(
  dateFrom?: string | null,
  dateTo?: string | null,
  opts?: { q?: string | null; limit?: number; offset?: number },
) {
  const ctx = await requirePermission("purchase.view");

  const conditions = [
    eq(schema.purchases.tenantId, ctx.tenantId),
    eq(schema.purchases.storeId, ctx.storeId),
  ];

  if (dateFrom) {
    conditions.push(gte(schema.purchases.invoiceDate, dateFrom));
  }
  if (dateTo) {
    conditions.push(lte(schema.purchases.invoiceDate, dateTo));
  }
  const q = opts?.q?.trim();
  if (q) {
    const pattern = `%${q}%`;
    conditions.push(
      or(
        ilike(schema.purchases.supplierInvoiceNo, pattern),
        ilike(schema.purchases.purchaseNo, pattern),
        ilike(schema.suppliers.name, pattern),
      )!,
    );
  }

  const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 200);
  const offset = Math.max(opts?.offset ?? 0, 0);

  return db
    .select({
      purchase: schema.purchases,
      supplier: schema.suppliers,
    })
    .from(schema.purchases)
    .innerJoin(schema.suppliers, eq(schema.purchases.supplierId, schema.suppliers.id))
    .where(and(...conditions))
    .orderBy(desc(schema.purchases.invoiceDate))
    .limit(limit)
    .offset(offset);
}

export async function getPurchasesSummary(
  dateFrom?: string | null,
  dateTo?: string | null,
  q?: string | null,
) {
  const ctx = await requirePermission("purchase.view");

  const conditions = [
    eq(schema.purchases.tenantId, ctx.tenantId),
    eq(schema.purchases.storeId, ctx.storeId),
  ];
  if (dateFrom) conditions.push(gte(schema.purchases.invoiceDate, dateFrom));
  if (dateTo) conditions.push(lte(schema.purchases.invoiceDate, dateTo));
  const cleanQ = q?.trim();
  if (cleanQ) {
    const pattern = `%${cleanQ}%`;
    conditions.push(
      or(
        ilike(schema.purchases.supplierInvoiceNo, pattern),
        ilike(schema.purchases.purchaseNo, pattern),
        ilike(schema.suppliers.name, pattern),
      )!,
    );
  }

  const [agg] = await db
    .select({
      totalCount: sql<number>`count(*)::int`,
      totalAmount: sql<number>`coalesce(sum(${schema.purchases.totalAmount}), 0)::bigint`.mapWith(Number),
    })
    .from(schema.purchases)
    .innerJoin(schema.suppliers, eq(schema.purchases.supplierId, schema.suppliers.id))
    .where(and(...conditions));

  return {
    totalCount: agg?.totalCount ?? 0,
    totalAmount: agg?.totalAmount ?? 0,
  };
}

export async function getPurchaseById(purchaseId: string) {
  const ctx = await requirePermission("purchase.view");

  const [res] = await db
    .select({
      purchase: schema.purchases,
      supplier: schema.suppliers,
      store: schema.stores,
    })
    .from(schema.purchases)
    .innerJoin(schema.suppliers, eq(schema.purchases.supplierId, schema.suppliers.id))
    .innerJoin(schema.stores, eq(schema.purchases.storeId, schema.stores.id))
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
      medicine: schema.medicines,
    })
    .from(schema.purchaseItems)
    .innerJoin(schema.medicines, eq(schema.purchaseItems.medicineId, schema.medicines.id))
    .where(eq(schema.purchaseItems.purchaseId, purchaseId));

  return {
    purchase: res.purchase,
    supplier: res.supplier,
    store: res.store,
    items,
  };
}

function revalidatePurchasePaths() {
  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/purchases/expiry-returns");
  revalidatePath("/dashboard/purchases/returns");
  revalidatePath("/dashboard/purchases/returns/new");
  revalidatePath("/dashboard/suppliers");
  revalidatePath("/dashboard/accounting");
  revalidatePath("/dashboard/gst");
  revalidatePath("/dashboard/inventory/batches");
  revalidatePath("/dashboard/inventory/quarantine");
}

/**
 * Safe action for purchase creation using next-safe-action.
 */
export const createPurchaseAction = protectedAction("purchase.create")
  .inputSchema(CreatePurchaseSchema)
  .action(async ({ parsedInput: input, ctx }) => {
    try {
      const res = await db.transaction(async (tx) => {
        return await createPurchase(tx, ctx, input);
      });
      revalidatePurchasePaths();
      return { success: true, purchase: res.purchase, totals: res.totals };
    } catch (err: unknown) {
      if (isUniqueViolation(err, "purchases_supplier_invoice_uq")) {
        throw new DomainError("DUPLICATE_INVOICE", "This invoice number has already been entered for this supplier.");
      }
      throw err;
    }
  });

/**
 * Server action callable both with object payload or positional arguments for backwards compatibility.
 */
export async function createPurchaseInvoice(
  supplierIdOrInput: string | z.infer<typeof CreatePurchaseSchema>,
  supplierInvoiceNo?: string,
  invoiceDate?: string,
  items?: PurchaseItemInput[],
  notes?: string,
  purchaseOrderId?: string,
  pendingSupplierMeta?: PendingSupplierMeta | null
): Promise<{ success?: boolean; purchaseId?: string; error?: string }> {
  const ctx = await requirePermission("purchase.create");

  let parsed: CreatePurchaseInput;
  try {
    if (typeof supplierIdOrInput === "object" && supplierIdOrInput !== null) {
      parsed = CreatePurchaseSchema.parse(supplierIdOrInput);
    } else {
      parsed = CreatePurchaseSchema.parse({
        supplierId: supplierIdOrInput,
        supplierInvoiceNo,
        invoiceDate,
        items,
        notes,
        purchaseOrderId,
        pendingSupplierMeta,
      });
    }
  } catch (validationErr) {
    if (validationErr instanceof z.ZodError) {
      return { error: validationErr.issues[0]?.message || "Validation failed" };
    }
    return { error: "Invalid purchase input" };
  }

  try {
    const res = await db.transaction(async (tx) => {
      return await createPurchase(tx, ctx, parsed);
    });

    revalidatePurchasePaths();
    return { success: true, purchaseId: res.purchase.id };
  } catch (err: unknown) {
    if (isUniqueViolation(err, "purchases_supplier_invoice_uq")) {
      return { error: "This invoice number has already been entered for this supplier." };
    }
    if (err instanceof DomainError) {
      return { error: err.message };
    }
    return { error: (err instanceof Error ? err.message : String(err)) || "Failed to create purchase invoice" };
  }
}

export async function getPendingSupplierPurchases(storeOnly = false) {
  const ctx = await requirePermission("purchase.view");

  const conditions = [
    eq(schema.purchases.tenantId, ctx.tenantId),
    eq(schema.purchases.status, "posted"),
    isNotNull(schema.purchases.pendingSupplierMeta),
  ];
  if (storeOnly) {
    conditions.push(eq(schema.purchases.storeId, ctx.storeId));
  }

  return db
    .select({
      id: schema.purchases.id,
      purchaseNo: schema.purchases.purchaseNo,
      supplierInvoiceNo: schema.purchases.supplierInvoiceNo,
      invoiceDate: schema.purchases.invoiceDate,
      totalAmount: schema.purchases.totalAmount,
      pendingSupplierMeta: schema.purchases.pendingSupplierMeta,
    })
    .from(schema.purchases)
    .where(and(...conditions))
    .orderBy(desc(schema.purchases.createdAt));
}
