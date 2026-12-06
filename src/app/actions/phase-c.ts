"use server";

import { revalidatePath } from "next/cache";
import { enqueue } from "@/server/jobs/outbox";
import { buildB2BInvoiceEmail } from "@/server/email/templates";
import { and, asc, desc, eq, gt, gte, ilike, inArray, lt, or } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { can, requirePermission } from "@/server/rbac";
import { convertChallanToWholesaleInvoiceSummary, type WholesaleChallan, type WholesaleChallanLine } from "@/lib/wholesale/challan";
import { computeTdsDeduction, type TdsSection } from "@/lib/tax/composition-and-tds";
import { buildOwnerExecutivePulse, type StorePulseInput } from "@/lib/analytics/owner-pulse";
import { registerPdcCheque } from "@/server/domain/pdc";
import { extractStateCodeFromGstin } from "@/server/domain/gst";
import { nextDocNumber } from "@/server/domain/sequence";
import { recordStockMovement } from "@/server/domain/stock";
import { postCustomerOpeningBalance } from "@/server/domain/accounting-opening-balances/post-customer-opening";
import { postSupplierOpeningBalance } from "@/server/domain/accounting-opening-balances/post-supplier-opening";
import type { MigratedOpenBill, MigratedPdcRow } from "@/server/domain/import/marg-deep-migration";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listWholesaleChallansAction() {
  const ctx = await requirePermission("sale.view");
  return db
    .select()
    .from(schema.wholesaleChallans)
    .where(and(eq(schema.wholesaleChallans.tenantId, ctx.tenantId), eq(schema.wholesaleChallans.storeId, ctx.storeId)))
    .orderBy(desc(schema.wholesaleChallans.challanDate), desc(schema.wholesaleChallans.createdAt))
    .limit(50);
}

export async function saveWholesaleChallanAction(input: WholesaleChallan): Promise<{
  success: boolean;
  id?: string;
  error?: string;
}> {
  try {
    const ctx = await requirePermission("sale.create");
    const summary = convertChallanToWholesaleInvoiceSummary(input);
    const [inserted] = await db
      .insert(schema.wholesaleChallans)
      .values({
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
        challanNo: input.challanNo.trim(),
        challanDate: input.challanDate,
        buyerName: input.buyerName.trim(),
        buyerGstin: input.buyerGstin?.trim() || null,
        routeName: input.routeName?.trim() || null,
        salesmanName: input.salesmanName?.trim() || null,
        lrNo: input.lrNo?.trim() || null,
        taxableAmount: summary.taxablePaise,
        gstAmount: summary.gstPaise,
        grandTotal: summary.grandTotalPaise,
        requiresEwayBill: summary.requiresEwayBill,
        status: "open",
        lines: input.lines as unknown as Array<Record<string, unknown>>,
        createdBy: ctx.userId,
      })
      .returning({ id: schema.wholesaleChallans.id });

    revalidatePath("/dashboard/wholesale");
    return { success: true, id: inserted.id };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to save challan" };
  }
}

export async function searchWholesaleCatalogAction(query: string) {
  const ctx = await requirePermission("sale.view");
  const q = query.trim();
  if (q.length < 2) return [];

  const pattern = `%${q}%`;
  const rows = await db
    .select({
      medicineId: schema.medicines.id,
      medicineName: schema.medicines.name,
      genericName: schema.medicines.genericName,
      gstRateBp: schema.medicines.gstRateBp,
      batchId: schema.batches.id,
      batchNo: schema.batches.batchNo,
      expiryDate: schema.batches.expiryDate,
      qtyOnHand: schema.batches.qtyOnHand,
      purchaseRate: schema.batches.purchaseRate,
      mrp: schema.batches.mrp,
    })
    .from(schema.batches)
    .innerJoin(schema.medicines, eq(schema.batches.medicineId, schema.medicines.id))
    .where(
      and(
        eq(schema.batches.tenantId, ctx.tenantId),
        eq(schema.batches.storeId, ctx.storeId),
        eq(schema.batches.status, "active"),
        gt(schema.batches.qtyOnHand, 0),
        eq(schema.medicines.isActive, true),
        or(ilike(schema.medicines.name, pattern), ilike(schema.medicines.genericName, pattern))!
      )
    )
    .orderBy(asc(schema.batches.expiryDate))
    .limit(20);

  return rows.map((r) => ({
    medicineId: r.medicineId,
    medicineName: r.medicineName,
    genericName: r.genericName,
    batchId: r.batchId,
    batchNo: r.batchNo,
    expiryDate: r.expiryDate,
    qtyOnHand: r.qtyOnHand,
    ptrRatePaise: r.purchaseRate ?? r.mrp ?? 0,
    mrpPaise: r.mrp ?? 0,
    gstRateBp: r.gstRateBp ?? 1200,
  }));
}

export async function convertWholesaleChallanToInvoiceAction(challanId: string): Promise<{
  success: boolean;
  gstDocumentId?: string;
  invoiceNo?: string;
  error?: string;
}> {
  try {
    const ctx = await requirePermission("sale.create");

    const result = await db.transaction(async (tx) => {
      const [challan] = await tx
        .select()
        .from(schema.wholesaleChallans)
        .where(
          and(
            eq(schema.wholesaleChallans.id, challanId),
            eq(schema.wholesaleChallans.tenantId, ctx.tenantId),
            eq(schema.wholesaleChallans.storeId, ctx.storeId)
          )
        )
        .for("update");

      if (!challan) {
        throw new Error("Wholesale challan not found");
      }
      if (challan.status === "invoiced") {
        throw new Error(`Challan ${challan.challanNo} has already been converted to a GST invoice.`);
      }
      if (challan.status === "cancelled") {
        throw new Error(`Cancelled challan ${challan.challanNo} cannot be converted.`);
      }

      const [store] = await tx
        .select({ stateCode: schema.stores.stateCode, gstin: schema.stores.gstin })
        .from(schema.stores)
        .where(eq(schema.stores.id, ctx.storeId))
        .limit(1);

      const storeStateCode = (
        store?.stateCode ||
        (store?.gstin ? extractStateCodeFromGstin(store.gstin) : null) ||
        "27"
      ).padStart(2, "0");
      const buyerStateCode = challan.buyerGstin
        ? extractStateCodeFromGstin(challan.buyerGstin)
        : null;
      const isInterState = Boolean(buyerStateCode && buyerStateCode !== storeStateCode);

      const totalGst = challan.gstAmount ?? 0;
      const igst = isInterState ? totalGst : 0;
      const cgst = isInterState ? 0 : Math.floor(totalGst / 2);
      const sgst = isInterState ? 0 : totalGst - cgst;

      const invoiceNo = await nextDocNumber(tx, ctx.tenantId, ctx.storeId, "wholesale_invoice", "WSI");
      const lines = (challan.lines ?? []) as unknown as WholesaleChallanLine[];

      for (const line of lines) {
        const totalUnits = (line.qty ?? 0) + (line.freeQty ?? 0);
        if (totalUnits <= 0) continue;
        if (line.batchId && UUID_RE.test(line.batchId) && UUID_RE.test(line.medicineId)) {
          await recordStockMovement({
            tx,
            tenantId: ctx.tenantId,
            storeId: ctx.storeId,
            batchId: line.batchId,
            medicineId: line.medicineId,
            type: "sale",
            qtyChange: -totalUnits,
            unitCost: line.ptrRatePaise ?? null,
            refType: "wholesale_challan",
            refId: challan.id,
            note: `Wholesale Invoice ${invoiceNo} (Challan ${challan.challanNo})`,
            userId: ctx.userId,
          });
        }
      }

      const [gstDoc] = await tx
        .insert(schema.gstDocuments)
        .values({
          tenantId: ctx.tenantId,
          storeId: ctx.storeId,
          docType: "invoice",
          docNo: invoiceNo,
          docDate: challan.challanDate,
          partyGstin: challan.buyerGstin?.trim().toUpperCase() || null,
          partyName: challan.buyerName,
          partyStateCode: buyerStateCode || storeStateCode,
          placeOfSupply: buyerStateCode || storeStateCode,
          supplyType: challan.buyerGstin ? "B2B" : "B2C",
          isReverseCharge: false,
          taxableAmount: challan.taxableAmount,
          cgst,
          sgst,
          igst,
          cess: 0,
          total: challan.grandTotal,
          refType: "wholesale_challan",
          refId: challan.id,
          status: "active",
        })
        .returning({ id: schema.gstDocuments.id });

      await tx
        .update(schema.wholesaleChallans)
        .set({ status: "invoiced" })
        .where(eq(schema.wholesaleChallans.id, challan.id));

      return { gstDocumentId: gstDoc.id, invoiceNo };
    });

    revalidatePath("/dashboard/wholesale");
    revalidatePath("/dashboard/gst");
    revalidatePath("/dashboard/gst/e-invoice");
    revalidatePath("/dashboard/inventory/batches");
    try {
      const [gstDoc] = await db
        .select()
        .from(schema.gstDocuments)
        .where(and(eq(schema.gstDocuments.id, result.gstDocumentId), eq(schema.gstDocuments.tenantId, ctx.tenantId)))
        .limit(1);
      if (gstDoc?.partyGstin) {
        const [[cust], [store]] = await Promise.all([
          db
            .select({ name: schema.customers.name, email: schema.customers.email })
            .from(schema.customers)
            .where(and(eq(schema.customers.tenantId, ctx.tenantId), eq(schema.customers.gstin, gstDoc.partyGstin)))
            .limit(1),
          db
            .select({ name: schema.stores.name, gstin: schema.stores.gstin })
            .from(schema.stores)
            .where(eq(schema.stores.id, ctx.storeId))
            .limit(1),
        ]);
        const toEmail = cust?.email?.trim();
        if (toEmail) {
          const rendered = buildB2BInvoiceEmail({
            buyerName: cust?.name || gstDoc.partyName || "Buyer",
            buyerGstin: gstDoc.partyGstin,
            storeName: store?.name || "MediFlow Pharmacy",
            storeGstin: store?.gstin,
            invoiceNo: gstDoc.docNo,
            invoiceDate: String(gstDoc.docDate),
            taxablePaise: gstDoc.taxableAmount ?? 0,
            gstPaise: (gstDoc.cgst ?? 0) + (gstDoc.sgst ?? 0) + (gstDoc.igst ?? 0),
            totalPaise: gstDoc.total ?? 0,
          });
          await enqueue(db, ctx.tenantId, "email.send", { to: toEmail, ...rendered });
        }
      }
    } catch {
      // Email failure should not block challan conversion
    }

    return { success: true, ...result };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to convert challan to GST invoice",
    };
  }
}

export async function listTdsEntriesAction() {
  const ctx = await requirePermission("gst.view");
  return db
    .select()
    .from(schema.tdsEntries)
    .where(and(eq(schema.tdsEntries.tenantId, ctx.tenantId), eq(schema.tdsEntries.storeId, ctx.storeId)))
    .orderBy(desc(schema.tdsEntries.entryDate), desc(schema.tdsEntries.createdAt))
    .limit(50);
}

export async function recordTdsEntryAction(input: {
  section: TdsSection;
  partyName: string;
  partyPan?: string;
  entryDate: string;
  baseAmountPaise: number;
  hasPan: boolean;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const ctx = await requirePermission("accounting.post");
    const calc = computeTdsDeduction({
      section: input.section,
      baseAmountPaise: input.baseAmountPaise,
      hasPan: input.hasPan,
    });
    await db.insert(schema.tdsEntries).values({
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
      section: calc.section,
      partyName: input.partyName.trim() || "Vendor",
      partyPan: input.partyPan?.trim().toUpperCase() || null,
      entryDate: input.entryDate,
      baseAmount: calc.baseAmountPaise,
      rateBp: calc.rateBp,
      tdsAmount: calc.tdsAmountPaise,
      netPayable: calc.netPayablePaise,
      createdBy: ctx.userId,
    });
    revalidatePath("/dashboard/gst/ims-and-tax");
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to record TDS entry" };
  }
}

export async function getLiveOwnerPulseAction() {
  const ctx = await requirePermission("report.view");
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const nearExpiryCutoff = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);

  const allowAllStores = can(ctx, "report.all_stores");
  const storeConditions = [eq(schema.stores.tenantId, ctx.tenantId), eq(schema.stores.isActive, true)];
  if (!allowAllStores) {
    if (Array.isArray(ctx.allowedStoreIds) && ctx.allowedStoreIds.length > 0) {
      storeConditions.push(inArray(schema.stores.id, ctx.allowedStoreIds));
    } else {
      storeConditions.push(eq(schema.stores.id, ctx.storeId));
    }
  }

  const stores = await db
    .select({ id: schema.stores.id, name: schema.stores.name })
    .from(schema.stores)
    .where(and(...storeConditions));

  const pulseInputs: StorePulseInput[] = [];
  for (const s of stores) {
    const [salesRows, nearExpBatches] = await Promise.all([
      db
        .select({
          totalAmount: schema.sales.totalAmount,
          paidAmount: schema.sales.paidAmount,
          creditAmount: schema.sales.creditAmount,
        })
        .from(schema.sales)
        .where(
          and(
            eq(schema.sales.tenantId, ctx.tenantId),
            eq(schema.sales.storeId, s.id),
            eq(schema.sales.status, "completed"),
            gte(schema.sales.completedAt, todayStart),
          ),
        ),
      db
        .select({
          qtyOnHand: schema.batches.qtyOnHand,
          purchaseRate: schema.batches.purchaseRate,
        })
        .from(schema.batches)
        .where(
          and(
            eq(schema.batches.tenantId, ctx.tenantId),
            eq(schema.batches.storeId, s.id),
            eq(schema.batches.status, "active"),
            lt(schema.batches.expiryDate, nearExpiryCutoff),
          ),
        ),
    ]);

    let todaySalesPaise = 0;
    let cashCollectedPaise = 0;
    let creditIssuedPaise = 0;
    for (const r of salesRows) {
      todaySalesPaise += r.totalAmount || 0;
      cashCollectedPaise += r.paidAmount || 0;
      creditIssuedPaise += r.creditAmount || 0;
    }

    let nearExpiryValuePaise = 0;
    for (const b of nearExpBatches) {
      nearExpiryValuePaise += Math.max(0, b.qtyOnHand) * (b.purchaseRate || 0);
    }

    pulseInputs.push({
      storeId: s.id,
      storeName: s.name,
      todaySalesPaise,
      cashCollectedPaise,
      upiCollectedPaise: 0,
      cardCollectedPaise: 0,
      creditIssuedPaise,
      nearExpiryValuePaise,
      lowStockSkuCount: 0,
    });
  }

  return buildOwnerExecutivePulse(pulseInputs);
}

export async function commitMargPdcImportAction(rows: MigratedPdcRow[]): Promise<{
  success: boolean;
  importedCount?: number;
  error?: string;
}> {
  try {
    const ctx = await requirePermission("accounting.post");
    let count = 0;
    await db.transaction(async (tx) => {
      for (const row of rows) {
        await registerPdcCheque({
          tx,
          tenantId: ctx.tenantId,
          storeId: ctx.storeId,
          direction: row.direction,
          partyType: row.direction === "inward" ? "customer" : "supplier",
          partyName: row.partyName,
          chequeNo: row.chequeNo,
          chequeDate: row.chequeDate,
          bankName: row.bankName,
          amountPaise: row.amountPaise,
          createdBy: ctx.userId,
        });
        count++;
      }
    });
    revalidatePath("/dashboard/accounting/pdc");
    return { success: true, importedCount: count };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to import PDCs" };
  }
}

export async function commitMargOpenBillsImportAction(
  rows: MigratedOpenBill[],
  asOfDate?: string
): Promise<{
  success: boolean;
  importedCount?: number;
  customersUpdated?: number;
  suppliersUpdated?: number;
  error?: string;
}> {
  try {
    const ctx = await requirePermission("accounting.post");
    if (!Array.isArray(rows) || rows.length === 0) {
      return { success: false, error: "No open bill rows supplied to import." };
    }

    const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const effectiveDate = asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(asOfDate) ? asOfDate : istToday;

    // Aggregate open bills per party so unique (tenantId, entityType, entityId, asOfDate) constraints hold
    const aggregated = new Map<
      string,
      { partyType: "customer" | "supplier"; partyName: string; amountPaise: number; billCount: number }
    >();

    for (const row of rows) {
      const cleanName = row.partyName?.trim();
      const amount = Math.round(row.pendingAmountPaise ?? 0);
      if (!cleanName || amount <= 0) continue;
      const key = `${row.partyType}:${cleanName.toLowerCase()}`;
      const prev = aggregated.get(key);
      if (prev) {
        prev.amountPaise += amount;
        prev.billCount += 1;
      } else {
        aggregated.set(key, {
          partyType: row.partyType,
          partyName: cleanName,
          amountPaise: amount,
          billCount: 1,
        });
      }
    }

    if (aggregated.size === 0) {
      return { success: false, error: "No positive open bill balances found to commit." };
    }

    let customersUpdated = 0;
    let suppliersUpdated = 0;
    let importedCount = 0;

    for (const item of aggregated.values()) {
      if (item.partyType === "customer") {
        const [existing] = await db
          .select({ id: schema.customers.id })
          .from(schema.customers)
          .where(and(eq(schema.customers.tenantId, ctx.tenantId), ilike(schema.customers.name, item.partyName)))
          .limit(1);

        let customerId = existing?.id;
        if (!customerId) {
          const [created] = await db
            .insert(schema.customers)
            .values({
              tenantId: ctx.tenantId,
              name: item.partyName,
              isActive: true,
            })
            .returning({ id: schema.customers.id });
          customerId = created.id;
        }

        await postCustomerOpeningBalance(db, {
          tenantId: ctx.tenantId,
          storeId: ctx.storeId,
          customerId,
          amountPaise: item.amountPaise,
          asOfDate: effectiveDate,
          userId: ctx.userId,
        });
        customersUpdated++;
        importedCount += item.billCount;
      } else {
        const [existing] = await db
          .select({ id: schema.suppliers.id })
          .from(schema.suppliers)
          .where(and(eq(schema.suppliers.tenantId, ctx.tenantId), ilike(schema.suppliers.name, item.partyName)))
          .limit(1);

        let supplierId = existing?.id;
        if (!supplierId) {
          const [created] = await db
            .insert(schema.suppliers)
            .values({
              tenantId: ctx.tenantId,
              name: item.partyName,
              isActive: true,
            })
            .returning({ id: schema.suppliers.id });
          supplierId = created.id;
        }

        await postSupplierOpeningBalance(db, {
          tenantId: ctx.tenantId,
          storeId: ctx.storeId,
          supplierId,
          amountPaise: item.amountPaise,
          asOfDate: effectiveDate,
          userId: ctx.userId,
        });
        suppliersUpdated++;
        importedCount += item.billCount;
      }
    }

    revalidatePath("/dashboard/customers");
    revalidatePath("/dashboard/suppliers");
    revalidatePath("/dashboard/accounting");
    revalidatePath("/dashboard/accounting/opening-balances");
    return { success: true, importedCount, customersUpdated, suppliersUpdated };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to commit Marg open bills",
    };
  }
}
