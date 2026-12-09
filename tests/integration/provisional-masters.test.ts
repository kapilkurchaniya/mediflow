import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import { addDays, format } from "date-fns";
import * as schema from "@/server/db/schema";
import { seedSystemRoles } from "@/server/roles";
import { actionError } from "@/lib/action-result";
import { createTestDb } from "../setup/db";
import {
  makeBatch,
  makeMedicine,
  makeStore,
  makeSupplier,
  makeTenant,
  makeUser,
} from "../setup/factories";

const h = vi.hoisted(() => ({
  db: undefined as unknown,
  session: { tenantId: "", storeId: "" },
  user: undefined as unknown,
}));

vi.mock("@/server/db", async () => ({
  get db() {
    return h.db;
  },
  schema: await import("@/server/db/schema"),
}));
vi.mock("@/server/auth", () => ({
  requireAuth: async () => ({ session: h.session, user: h.user }),
  getCurrentSession: async () => ({ session: h.session, user: h.user }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import {
  completeProvisionalDoctor,
  completeProvisionalMedicine,
  createProvisionalPosItem,
  getPendingCompletions,
  quickAddDoctorFromPos,
  writeOffProvisionalOwedStock,
} from "@/app/actions/provisional-masters";
import { upsertDoctor } from "@/app/actions/compliance";
import { addOpeningStock } from "@/app/actions/stock";
import { searchPosMedicines } from "@/server/domain/pos/search";
import { createPurchase } from "@/server/domain/purchases";
import { createSale } from "@/server/domain/sales/create-sale";
import { holdSale, resumeHeldSale } from "@/server/domain/sales/held";
import { returnSale } from "@/server/domain/sales/return-sale";
import { SaleInput } from "@/server/domain/sales/types";
import { recordStockMovement } from "@/server/domain/stock";
import { ALL_PERMISSIONS } from "@/lib/permissions";
import type { AuthCtx } from "@/server/rbac";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
  h.db = t.db;
});
afterAll(async () => {
  await t.cleanup();
});

async function pharmacy(roleKey: string) {
  const tenant = await makeTenant(t.db);
  const store = await makeStore(t.db, tenant.id);
  const user = await makeUser(t.db);
  const roleIds = await seedSystemRoles(t.db, tenant.id);
  await t.db.insert(schema.memberships).values({
    tenantId: tenant.id,
    userId: user.id,
    roleId: roleIds[roleKey],
  });
  return { tenant, store, user, roleIds };
}

function signIn(p: { tenant: { id: string }; store: { id: string }; user: unknown }) {
  h.session = { tenantId: p.tenant.id, storeId: p.store.id };
  h.user = p.user;
}

function ctxFor(
  p: { tenant: { id: string }; store: { id: string }; user: { id: string; name: string; email: string } },
  permissions: readonly string[] = ALL_PERMISSIONS,
): AuthCtx {
  return {
    tenantId: p.tenant.id,
    storeId: p.store.id,
    userId: p.user.id,
    user: { id: p.user.id, name: p.user.name, email: p.user.email, pharmacistRegNo: "PH-901" },
    permissions: new Set(permissions) as AuthCtx["permissions"],
    allowedStoreIds: "all",
  };
}

describe("Provisional medicines from POS (§2, E2)", () => {
  it("cashier creates a provisional item with dosageForm, packSize, isProvisional batch, and audit log", async () => {
    const p = await pharmacy("cashier");
    signIn(p);

    const res = await createProvisionalPosItem({
      name: "  Amoxyclav 625  ",
      dosageForm: "tablet",
      packSize: "10 tablets",
      packUnit: "strip",
      unitsPerPack: 10,
      salePricePaise: 22000,
      mrpPaise: 25000,
      purchasePricePaise: 15000,
      gstRateBp: 500,
      schedule: "H",
    });

    expect(actionError(res)).toBeNull();
    const data = res!.data!;
    expect(data.medicine.name).toBe("Amoxyclav 625");
    expect(data.medicine.dosageForm).toBe("tablet");
    expect(data.medicine.packSize).toBe("10 tablets");
    expect(data.medicine.needsCompletion).toBe(true);
    expect(data.medicine.rxRequired).toBe(true);
    expect(data.medicine.schedule).toBe("H");
    expect(data.medicine.salePrice).toBe(22000);
    expect(data.medicine.mrp).toBe(25000);
    expect(data.medicine.purchasePrice).toBe(15000);

    expect(data.batches).toHaveLength(1);
    const batch = data.batches[0];
    expect(batch.storeId).toBe(p.store.id);
    expect(batch.qtyOnHand).toBe(0);
    expect(batch.isProvisional).toBe(true);
    expect(batch.batchNo).toMatch(/^NEW-\d{8}-[A-Z]{4}$/);
    expect(batch.saleRate).toBe(22000);
    expect(batch.mrp).toBe(25000);
    expect(batch.purchaseRate).toBe(1500); // 15000 / 10 units

    const logs = await t.db
      .select()
      .from(schema.auditLogs)
      .where(and(eq(schema.auditLogs.tenantId, p.tenant.id), eq(schema.auditLogs.entityId, data.medicine.id)));
    expect(logs).toHaveLength(1);
    expect(logs[0].action).toBe("create");
    expect(logs[0].entityType).toBe("medicine");
  });

  it("refuses unauthorized roles, invalid dosage forms, fixed unitsPerPack > 1, and bad numbers", async () => {
    const auditor = await pharmacy("auditor");
    signIn(auditor);
    const denied = await createProvisionalPosItem({
      name: "Denied Med",
      dosageForm: "tablet",
      salePricePaise: 1000,
    });
    expect(actionError(denied)).toMatch(/sale\.create/);

    const cashier = await pharmacy("cashier");
    signIn(cashier);

    const badForm = await createProvisionalPosItem({
      name: "Bad Form",
      dosageForm: "invalid_form" as "tablet",
      salePricePaise: 5000,
    });
    expect(actionError(badForm)).toBeTruthy();

    const fixedUppMismatch = await createProvisionalPosItem({
      name: "Syrup Wrong UPP",
      dosageForm: "syrup",
      unitsPerPack: 10,
      salePricePaise: 12000,
    });
    expect(actionError(fixedUppMismatch)).toMatch(/1 unit per bottle/i);

    const overMrp = await createProvisionalPosItem({
      name: "Over MRP",
      dosageForm: "tablet",
      salePricePaise: 5000,
      mrpPaise: 4000,
    });
    expect(actionError(overMrp)).toMatch(/exceed MRP/i);

    const meds = await t.db
      .select()
      .from(schema.medicines)
      .where(eq(schema.medicines.tenantId, cashier.tenant.id));
    expect(meds).toHaveLength(0);
  });

  it("reuses existing needs_completion medicine by trimmed case-insensitive name across calls and stores", async () => {
    const p = await pharmacy("cashier");
    const store2 = await makeStore(t.db, p.tenant.id, { name: "Branch 2" });
    signIn(p);

    const first = await createProvisionalPosItem({
      name: "  Zifi 200  ",
      dosageForm: "tablet",
      salePricePaise: 11000,
    });
    expect(actionError(first)).toBeNull();

    const second = await createProvisionalPosItem({
      name: "zifi 200",
      dosageForm: "tablet",
      salePricePaise: 11000,
    });
    expect(actionError(second)).toBeNull();
    expect(second!.data!.medicine.id).toBe(first!.data!.medicine.id);
    expect(second!.data!.batches[0].id).toBe(first!.data!.batches[0].id);

    const meds = await t.db
      .select()
      .from(schema.medicines)
      .where(eq(schema.medicines.tenantId, p.tenant.id));
    expect(meds).toHaveLength(1);

    h.session = { tenantId: p.tenant.id, storeId: store2.id };
    const third = await createProvisionalPosItem({
      name: "ZIFI 200",
      dosageForm: "tablet",
      salePricePaise: 11000,
    });
    expect(actionError(third)).toBeNull();
    expect(third!.data!.medicine.id).toBe(first!.data!.medicine.id);
    expect(third!.data!.batches[0].storeId).toBe(store2.id);
    expect(third!.data!.batches[0].id).not.toBe(first!.data!.batches[0].id);
    expect(third!.data!.batches[0].isProvisional).toBe(true);
  });

  it("POS search returns provisional batch only when no real in-stock batch exists, even after completion", async () => {
    const p = await pharmacy("owner");
    signIn(p);

    const created = await createProvisionalPosItem({
      name: "ProvisionalOwedMed",
      dosageForm: "syrup",
      salePricePaise: 8500,
      mrpPaise: 9000,
    });
    const provMedId = created!.data!.medicine.id;
    const provBatchId = created!.data!.batches[0].id;

    // Complete details before stock arrives (keep deduct_later)
    await completeProvisionalMedicine({
      medicineId: provMedId,
      name: "ProvisionalOwedMed",
      dosageForm: "syrup",
      hsn: "30049099",
      packUnit: "bottle",
      unitsPerPack: 1,
      gstRateBp: 500,
      schedule: "none",
      mrpPaise: 9000,
      salePricePaise: 8500,
    });

    // After completion with no real stock, search STILL returns the provisional batch
    const beforeStock = await searchPosMedicines(
      t.db,
      { tenantId: p.tenant.id, storeId: p.store.id },
      "ProvisionalOwed",
    );
    expect(beforeStock).toHaveLength(1);
    expect(beforeStock[0].medicine.needsCompletion).toBe(false);
    expect(beforeStock[0].batches).toHaveLength(1);
    expect(beforeStock[0].batches[0].id).toBe(provBatchId);
    expect(beforeStock[0].batches[0].isProvisional).toBe(true);

    // Billing after completion while owed works seamlessly
    await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: provMedId, batchId: provBatchId, qty: 2, discountBp: 0 }],
          payments: [{ method: "cash", amount: 17000 }],
        }),
        { source: "pos" },
      ),
    );
    const [afterSaleBatch] = await t.db.select().from(schema.batches).where(eq(schema.batches.id, provBatchId));
    expect(afterSaleBatch.qtyOnHand).toBe(-2);

    // Once real in-stock non-provisional batch exists, search switches to normal batches only
    const realBatch = await makeBatch(t.db, {
      tenantId: p.tenant.id,
      storeId: p.store.id,
      medicineId: provMedId,
      batchNo: "REAL-SYP-1",
      qtyOnHand: 5,
      isProvisional: false,
    });
    const afterStock = await searchPosMedicines(
      t.db,
      { tenantId: p.tenant.id, storeId: p.store.id },
      "ProvisionalOwed",
    );
    expect(afterStock).toHaveLength(1);
    expect(afterStock[0].batches).toHaveLength(1);
    expect(afterStock[0].batches[0].id).toBe(realBatch.id);
    expect(afterStock[0].batches[0].isProvisional).toBe(false);

    // Zero-stock normal medicine remains un-batched; tenant isolation holds
    const normalMed = await makeMedicine(t.db, p.tenant.id, { name: "NormalZeroMed" });
    await makeBatch(t.db, {
      tenantId: p.tenant.id,
      storeId: p.store.id,
      medicineId: normalMed.id,
      qtyOnHand: 0,
    });
    const normalResults = await searchPosMedicines(
      t.db,
      { tenantId: p.tenant.id, storeId: p.store.id },
      "NormalZero",
    );
    expect(normalResults[0].batches).toHaveLength(0);
  });
});

describe("Owed stock, returns, settlement & write-off (E1)", () => {
  it("tracks negative provisional balance, handles return, and settles automatically on purchase GRN", async () => {
    const p = await pharmacy("owner");
    signIn(p);
    const supplier = await makeSupplier(t.db, p.tenant.id, { stateCode: "27" });

    const itemRes = await createProvisionalPosItem({
      name: "Quick Syrup Owed",
      dosageForm: "syrup",
      packSize: "100 ml",
      salePricePaise: 8500,
      mrpPaise: 9000,
      gstRateBp: 500,
      schedule: "none",
    });
    const med = itemRes!.data!.medicine;
    const provBatchId = itemRes!.data!.batches[0].id;

    // 1. Sell provisional qty 3 -> batch goes -3, no conflict case, ledger has ONLY the sale movement
    const sale1 = await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: med.id, batchId: provBatchId, qty: 3, discountBp: 0, autoFefo: true }],
          payments: [{ method: "cash", amount: 25500 }],
        }),
        { source: "pos" },
      ),
    );

    const [b1] = await t.db.select().from(schema.batches).where(eq(schema.batches.id, provBatchId));
    expect(b1.qtyOnHand).toBe(-3);

    const conflicts = await t.db
      .select()
      .from(schema.stockConflictCases)
      .where(eq(schema.stockConflictCases.batchId, provBatchId));
    expect(conflicts).toHaveLength(0);

    const movesAfterSale = await t.db
      .select()
      .from(schema.stockMovements)
      .where(eq(schema.stockMovements.batchId, provBatchId))
      .orderBy(asc(schema.stockMovements.id));
    expect(movesAfterSale).toHaveLength(1);
    expect(movesAfterSale[0]).toMatchObject({
      type: "sale",
      qtyChange: -3,
      balanceAfter: -3,
      refType: "sale",
      refId: sale1.saleId,
    });

    // 2. Return 1 unit -> batch moves from -3 to -2
    const [saleItemRow] = await t.db
      .select()
      .from(schema.saleItems)
      .where(eq(schema.saleItems.saleId, sale1.saleId));
    await t.db.transaction((tx) =>
      returnSale(tx, ctxFor(p), {
        saleId: sale1.saleId,
        items: [{ saleItemId: saleItemRow.id, packQty: 1, looseQty: 0 }],
        refundMethod: "cash",
        reason: "Customer returned 1 bottle",
      }),
    );

    const [bAfterReturn] = await t.db.select().from(schema.batches).where(eq(schema.batches.id, provBatchId));
    expect(bAfterReturn.qtyOnHand).toBe(-2);

    // 3. Purchase GRN of 10 in that store -> real batch ends 8, provisional ends 0, two settlement movements
    const purchRes = await t.db.transaction((tx) =>
      createPurchase(
        tx,
        { tenantId: p.tenant.id, storeId: p.store.id, userId: p.user.id },
        {
          supplierId: supplier.id,
          supplierInvoiceNo: "GRN-SETTLE-1",
          invoiceDate: format(new Date(), "yyyy-MM-dd"),
          items: [
            {
              medicineId: med.id,
              batchNo: "REAL-100",
              expiryDate: "2028-12-31",
              qty: 10,
              freeQty: 0,
              rate: 5000,
              mrp: 9000,
              saleRate: 8500,
              discountBp: 0,
              gstRateBp: 500,
            },
          ],
        },
      ),
    );
    const realBatchId = purchRes.items[0].batchId;

    const [realBatchAfter] = await t.db.select().from(schema.batches).where(eq(schema.batches.id, realBatchId));
    const [provBatchAfter] = await t.db.select().from(schema.batches).where(eq(schema.batches.id, provBatchId));
    expect(realBatchAfter.qtyOnHand).toBe(8);
    expect(provBatchAfter.qtyOnHand).toBe(0);

    const realSettlementMoves = await t.db
      .select()
      .from(schema.stockMovements)
      .where(
        and(
          eq(schema.stockMovements.batchId, realBatchId),
          eq(schema.stockMovements.refType, "provisional_settlement"),
        ),
      );
    expect(realSettlementMoves).toHaveLength(1);
    expect(realSettlementMoves[0]).toMatchObject({
      type: "adjustment",
      qtyChange: -2,
      balanceAfter: 8,
      refType: "provisional_settlement",
      refId: provBatchId,
      note: "Deducted units sold before stock was entered",
    });

    const provSettlementMoves = await t.db
      .select()
      .from(schema.stockMovements)
      .where(
        and(
          eq(schema.stockMovements.batchId, provBatchId),
          eq(schema.stockMovements.refType, "provisional_settlement"),
        ),
      );
    expect(provSettlementMoves).toHaveLength(1);
    expect(provSettlementMoves[0]).toMatchObject({
      type: "adjustment",
      qtyChange: 2,
      balanceAfter: 0,
      refType: "provisional_settlement",
      refId: realBatchId,
      note: "Deducted units sold before stock was entered",
    });
  });

  it("handles partial settlement, store isolation, and skips stocktake/manual adjustments", async () => {
    const p = await pharmacy("owner");
    const store2 = await makeStore(t.db, p.tenant.id, { name: "Branch 2" });
    signIn(p);
    const supplier = await makeSupplier(t.db, p.tenant.id, { stateCode: "27" });

    const itemRes = await createProvisionalPosItem({
      name: "Partial Settle Cap",
      dosageForm: "capsule",
      unitsPerPack: 10,
      salePricePaise: 10000,
    });
    const med = itemRes!.data!.medicine;
    const provBatchId = itemRes!.data!.batches[0].id;

    // Sell 5 base units (0 packs + 5 loose) in store 1 -> owed 5
    await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: med.id, batchId: provBatchId, packQty: 0, looseQty: 5, discountBp: 0 }],
          payments: [{ method: "cash", amount: 5000 }],
        }),
        { source: "pos" },
      ),
    );

    // Purchase in Store 2 must NOT settle Store 1's provisional batch
    const store2Purch = await t.db.transaction((tx) =>
      createPurchase(
        tx,
        { tenantId: p.tenant.id, storeId: store2.id, userId: p.user.id },
        {
          supplierId: supplier.id,
          supplierInvoiceNo: "S2-ONLY-1",
          invoiceDate: format(new Date(), "yyyy-MM-dd"),
          items: [
            {
              medicineId: med.id,
              batchNo: "S2-B1",
              expiryDate: "2028-12-31",
              qty: 1,
              freeQty: 0,
              rate: 6000,
              mrp: 10000,
              saleRate: 10000,
              discountBp: 0,
              gstRateBp: 500,
            },
          ],
        },
      ),
    );
    const [s2Batch] = await t.db
      .select()
      .from(schema.batches)
      .where(eq(schema.batches.id, store2Purch.items[0].batchId));
    expect(s2Batch.qtyOnHand).toBe(10); // full 1 strip * 10
    const [s1ProvAfterS2] = await t.db.select().from(schema.batches).where(eq(schema.batches.id, provBatchId));
    expect(s1ProvAfterS2.qtyOnHand).toBe(-5);

    // Stocktake / manual adjustment on a Store 1 real batch must NOT settle
    const manualBatch = await makeBatch(t.db, {
      tenantId: p.tenant.id,
      storeId: p.store.id,
      medicineId: med.id,
      batchNo: "MANUAL-B1",
      qtyOnHand: 0,
      isProvisional: false,
    });
    await t.db.transaction(async (tx) => {
      await recordStockMovement({
        tx,
        tenantId: p.tenant.id,
        storeId: p.store.id,
        batchId: manualBatch.id,
        medicineId: med.id,
        type: "adjustment",
        qtyChange: 4,
        refType: "stocktake",
        note: "Stocktake adjustment should not settle",
        userId: p.user.id,
      });
    });
    const [provAfterStocktake] = await t.db
      .select()
      .from(schema.batches)
      .where(eq(schema.batches.id, provBatchId));
    expect(provAfterStocktake.qtyOnHand).toBe(-5);

    // Partial settlement: receive 2 base units via real batch purchase movement (owed 5 -> 3)
    const partialReal = await makeBatch(t.db, {
      tenantId: p.tenant.id,
      storeId: p.store.id,
      medicineId: med.id,
      batchNo: "PARTIAL-IN",
      qtyOnHand: 0,
      isProvisional: false,
    });
    const endingReal = await t.db.transaction((tx) =>
      recordStockMovement({
        tx,
        tenantId: p.tenant.id,
        storeId: p.store.id,
        batchId: partialReal.id,
        medicineId: med.id,
        type: "purchase",
        qtyChange: 2,
        userId: p.user.id,
      }),
    );
    expect(endingReal).toBe(0);
    const [provAfterPartial] = await t.db
      .select()
      .from(schema.batches)
      .where(eq(schema.batches.id, provBatchId));
    expect(provAfterPartial.qtyOnHand).toBe(-3);
  });

  it("settles on opening stock and expiry replacement, while write-off clears owed permanently", async () => {
    const p = await pharmacy("owner");
    signIn(p);
    const supplier = await makeSupplier(t.db, p.tenant.id, { stateCode: "27" });

    // 1. Opening stock settles owed qty
    const medRes1 = await createProvisionalPosItem({
      name: "Open Settle Drops",
      dosageForm: "drops",
      salePricePaise: 6000,
    });
    const med1 = medRes1!.data!.medicine;
    const prov1 = medRes1!.data!.batches[0].id;
    await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: med1.id, batchId: prov1, qty: 2, discountBp: 0 }],
          payments: [{ method: "cash", amount: 12000 }],
        }),
        { source: "pos" },
      ),
    );

    const fd = new FormData();
    fd.set("medicineId", med1.id);
    fd.set("batchNo", "OPEN-01");
    fd.set("expiryDate", "2028-12-31");
    fd.set("qty", "7");
    fd.set("mrp", "60");
    fd.set("saleRate", "60");
    const openRes = await addOpeningStock(fd);
    expect(openRes).toEqual({ success: true });

    const [openingBatch] = await t.db
      .select()
      .from(schema.batches)
      .where(
        and(
          eq(schema.batches.tenantId, p.tenant.id),
          eq(schema.batches.storeId, p.store.id),
          eq(schema.batches.medicineId, med1.id),
          eq(schema.batches.batchNo, "OPEN-01"),
        ),
      );
    expect(openingBatch.qtyOnHand).toBe(5);
    const [prov1After] = await t.db.select().from(schema.batches).where(eq(schema.batches.id, prov1));
    expect(prov1After.qtyOnHand).toBe(0);

    const [openAudit] = await t.db
      .select()
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.tenantId, p.tenant.id),
          eq(schema.auditLogs.entityType, "batch"),
          eq(schema.auditLogs.entityId, openingBatch.id),
        ),
      );
    expect(openAudit).toBeDefined();
    expect(openAudit.oldValue).toMatchObject({ qtyOnHand: 0 });
    expect(openAudit.newValue).toMatchObject({ qtyOnHand: 5 });

    // 2. Write-off zeroes owed qty and prevents subsequent settlement
    const medRes2 = await createProvisionalPosItem({
      name: "WriteOff Ointment",
      dosageForm: "ointment",
      salePricePaise: 9000,
    });
    const med2 = medRes2!.data!.medicine;
    const prov2 = medRes2!.data!.batches[0].id;
    await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: med2.id, batchId: prov2, qty: 4, discountBp: 0 }],
          payments: [{ method: "cash", amount: 36000 }],
        }),
        { source: "pos" },
      ),
    );

    const woRes = await writeOffProvisionalOwedStock({ medicineId: med2.id });
    expect(actionError(woRes)).toBeNull();
    expect(woRes!.data!.writtenOffQty).toBe(4);

    const [prov2AfterWo] = await t.db.select().from(schema.batches).where(eq(schema.batches.id, prov2));
    expect(prov2AfterWo.qtyOnHand).toBe(0);

    // Subsequent purchase receives full qty without deduction
    const postWoPurch = await t.db.transaction((tx) =>
      createPurchase(
        tx,
        { tenantId: p.tenant.id, storeId: p.store.id, userId: p.user.id },
        {
          supplierId: supplier.id,
          supplierInvoiceNo: "POST-WO-1",
          invoiceDate: format(new Date(), "yyyy-MM-dd"),
          items: [
            {
              medicineId: med2.id,
              batchNo: "WO-REAL-1",
              expiryDate: "2028-12-31",
              qty: 6,
              freeQty: 0,
              rate: 5000,
              mrp: 9000,
              saleRate: 9000,
              discountBp: 0,
              gstRateBp: 500,
            },
          ],
        },
      ),
    );
    const [realAfterWo] = await t.db
      .select()
      .from(schema.batches)
      .where(eq(schema.batches.id, postWoPurch.items[0].batchId));
    expect(realAfterWo.qtyOnHand).toBe(6);

    // 3. Supplier claim replacement (type: "purchase", refType: "claim_replacement") also settles real arriving stock
    const claimMedRes = await createProvisionalPosItem({
      name: "Claim Replacement Inj",
      dosageForm: "injection",
      salePricePaise: 15000,
    });
    const claimMed = claimMedRes!.data!.medicine;
    const claimProvBatch = claimMedRes!.data!.batches[0].id;
    await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: claimMed.id, batchId: claimProvBatch, qty: 1, discountBp: 0 }],
          payments: [{ method: "cash", amount: 15000 }],
        }),
        { source: "pos" },
      ),
    );
    const claimRealBatch = await makeBatch(t.db, {
      tenantId: p.tenant.id,
      storeId: p.store.id,
      medicineId: claimMed.id,
      batchNo: "CLAIM-REPL-1",
      qtyOnHand: 0,
      isProvisional: false,
    });
    const claimBal = await t.db.transaction((tx) =>
      recordStockMovement({
        tx,
        tenantId: p.tenant.id,
        storeId: p.store.id,
        batchId: claimRealBatch.id,
        medicineId: claimMed.id,
        type: "purchase",
        qtyChange: 5,
        refType: "claim_replacement",
        userId: p.user.id,
      }),
    );
    expect(claimBal).toBe(4);
  });

  it("keeps strict mode blocking negative stock for normal non-provisional batches", async () => {
    const p = await pharmacy("cashier");
    const med = await makeMedicine(t.db, p.tenant.id, { name: "Normal Strict Med" });
    const batch = await makeBatch(t.db, {
      tenantId: p.tenant.id,
      storeId: p.store.id,
      medicineId: med.id,
      qtyOnHand: 1,
      isProvisional: false,
    });

    await expect(
      t.db.transaction((tx) =>
        createSale(
          tx,
          ctxFor(p),
          SaleInput.parse({
            lines: [{ medicineId: med.id, batchId: batch.id, qty: 3, discountBp: 0 }],
            payments: [{ method: "cash", amount: 30000 }],
          }),
          { source: "pos" },
        ),
      ),
    ).rejects.toThrow(/Insufficient stock/);
  });

  it("still blocks scheduled provisional item sales when doctor compliance is missing", async () => {
    const p = await pharmacy("cashier");
    signIn(p);
    const itemRes = await createProvisionalPosItem({
      name: "Scheduled Prov Med",
      dosageForm: "tablet",
      unitsPerPack: 10,
      salePricePaise: 5000,
      schedule: "H1",
    });
    const item = itemRes!.data!;

    await expect(
      t.db.transaction((tx) =>
        createSale(
          tx,
          ctxFor(p),
          SaleInput.parse({
            lines: [{ medicineId: item.medicine.id, batchId: item.batches[0].id, qty: 1, discountBp: 0 }],
            payments: [{ method: "cash", amount: 5000 }],
          }),
          { source: "pos" },
        ),
      ),
    ).rejects.toThrow(/Doctor Name is required/);
  });
});

describe("Doctors on the fly (§3)", () => {
  it("quickAddDoctorFromPos creates with needs_completion=true, enforces sale.create, and returns existing on duplicate regNo", async () => {
    const auditor = await pharmacy("auditor");
    signIn(auditor);
    const denied = await quickAddDoctorFromPos({ name: "Dr. X", regNo: "REG-1" });
    expect(actionError(denied)).toMatch(/sale\.create/);

    const cashier = await pharmacy("cashier");
    signIn(cashier);

    const res1 = await quickAddDoctorFromPos({
      name: "Dr. Kavita Sharma",
      regNo: "MMC-9088",
      hospital: "Lotus Clinic",
    });
    expect(actionError(res1)).toBeNull();
    expect(res1!.data!.created).toBe(true);
    expect(res1!.data!.doctor).toMatchObject({
      name: "Dr. Kavita Sharma",
      regNo: "MMC-9088",
      hospital: "Lotus Clinic",
      needsCompletion: true,
    });

    const res2 = await quickAddDoctorFromPos({
      name: "Dr. Someone Else",
      regNo: "mmc-9088",
    });
    expect(actionError(res2)).toBeNull();
    expect(res2!.data!.created).toBe(false);
    expect(res2!.data!.doctor.id).toBe(res1!.data!.doctor.id);
  });

  it("createSale step 9b auto-created doctors get needs_completion=true and upsertDoctor clears it once complete", async () => {
    const p = await pharmacy("pharmacist");
    signIn(p);

    const med = await makeMedicine(t.db, p.tenant.id, { name: "Azithro 500", schedule: "H", rxRequired: true });
    const batch = await makeBatch(t.db, {
      tenantId: p.tenant.id,
      storeId: p.store.id,
      medicineId: med.id,
      qtyOnHand: 10,
    });

    const saleRes = await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: med.id, batchId: batch.id, qty: 1, discountBp: 0 }],
          payments: [{ method: "cash", amount: 10000 }],
          compliance: {
            doctorName: "Dr. Auto Enrolled",
            doctorRegNo: "AUTO-REG-77",
            patientName: "Suresh",
          },
        }),
        { source: "pos" },
      ),
    );

    expect(saleRes.provisionalDoctor).toMatchObject({
      name: "Dr. Auto Enrolled",
      regNo: "AUTO-REG-77",
    });

    const [doc] = await t.db
      .select()
      .from(schema.doctors)
      .where(and(eq(schema.doctors.tenantId, p.tenant.id), eq(schema.doctors.regNo, "AUTO-REG-77")));
    expect(doc).toBeDefined();
    expect(doc.needsCompletion).toBe(true);

    const partialEdit = await upsertDoctor({
      id: doc.id,
      name: "Dr. Auto Enrolled",
      regNo: "AUTO-REG-77",
      hospital: "Metro Care",
    });
    expect(partialEdit.success).toBe(true);
    const [afterPartial] = await t.db.select().from(schema.doctors).where(eq(schema.doctors.id, doc.id));
    expect(afterPartial.needsCompletion).toBe(true);

    const fullEdit = await upsertDoctor({
      id: doc.id,
      name: "Dr. Auto Enrolled",
      regNo: "AUTO-REG-77",
      qualification: "MBBS, MD",
      hospital: "Metro Care",
    });
    expect(fullEdit.success).toBe(true);
    const [afterFull] = await t.db.select().from(schema.doctors).where(eq(schema.doctors.id, doc.id));
    expect(afterFull.needsCompletion).toBe(false);
  });
});

describe("Completion actions, unitsPerPack lock & getPendingCompletions (§5, §6, E1, E2)", () => {
  it("enforces permissions, locks unitsPerPack after sales, preserves batchNo, and exposes owedMedicines", async () => {
    const p = await pharmacy("owner");
    signIn(p);

    const unsoldItemRes = await createProvisionalPosItem({
      name: "Unsold Editable Med",
      dosageForm: "tablet",
      packUnit: "strip",
      unitsPerPack: 10,
      salePricePaise: 5000,
    });
    const unsoldId = unsoldItemRes!.data!.medicine.id;

    // Without sale_items, unitsPerPack & packUnit CAN be edited at completion
    const unsoldComplete = await completeProvisionalMedicine({
      medicineId: unsoldId,
      name: "Unsold Editable Med",
      dosageForm: "tablet",
      hsn: "30049099",
      packUnit: "strip",
      unitsPerPack: 15,
      gstRateBp: 500,
      schedule: "none",
      mrpPaise: 6000,
      salePricePaise: 5000,
    });
    expect(actionError(unsoldComplete)).toBeNull();
    expect(unsoldComplete!.data!.medicine.unitsPerPack).toBe(15);

    const itemRes = await createProvisionalPosItem({
      name: "Temp Tab",
      dosageForm: "tablet",
      packSize: "10 tablets",
      packUnit: "strip",
      unitsPerPack: 10,
      salePricePaise: 5000,
      mrpPaise: 5500,
      gstRateBp: 500,
      schedule: "none",
    });
    const medId = itemRes!.data!.medicine.id;
    const batchId = itemRes!.data!.batches[0].id;
    const originalBatchNo = itemRes!.data!.batches[0].batchNo;

    // Sell 2 base units so soldQty = 2, owedQty = 2, hasSales = true
    await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: medId, batchId, packQty: 0, looseQty: 2, discountBp: 0 }],
          payments: [{ method: "cash", amount: 1000 }],
        }),
        { source: "pos" },
      ),
    );

    const docRes = await quickAddDoctorFromPos({ name: "Dr. Pending", regNo: "PND-1" });
    const docId = docRes!.data!.doctor.id;

    // Cashier denied completions & sees empty pending completions
    const cashier = await pharmacy("cashier");
    await t.db.insert(schema.memberships).values({
      tenantId: p.tenant.id,
      userId: cashier.user.id,
      roleId: p.roleIds.cashier,
    });
    h.session = { tenantId: p.tenant.id, storeId: p.store.id };
    h.user = cashier.user;

    expect(
      actionError(
        await completeProvisionalMedicine({
          medicineId: medId,
          name: "Temp Tab",
          dosageForm: "tablet",
          hsn: "30049099",
          packUnit: "strip",
          unitsPerPack: 10,
          gstRateBp: 500,
          schedule: "none",
          mrpPaise: 5500,
          salePricePaise: 5000,
        }),
      ),
    ).toMatch(/medicine\.manage/);

    expect(
      actionError(
        await completeProvisionalDoctor({
          doctorId: docId,
          name: "Dr. Pending",
          regNo: "PND-1",
          qualification: "MBBS",
          hospital: "City Hospital",
        }),
      ),
    ).toMatch(/prescription\.approve/);

    expect(await getPendingCompletions()).toEqual({ medicines: [], doctors: [], owedMedicines: [] });

    // Purchase manager has medicine.manage but NOT prescription.approve
    const pmUser = await makeUser(t.db);
    await t.db.insert(schema.memberships).values({
      tenantId: p.tenant.id,
      userId: pmUser.id,
      roleId: p.roleIds.purchase_manager,
    });
    h.user = pmUser;
    const pmPending = await getPendingCompletions();
    expect(pmPending.medicines).toHaveLength(1);
    expect(pmPending.medicines[0]).toMatchObject({
      id: medId,
      name: "Temp Tab",
      soldQty: 2,
      owedQty: 2,
      hasSales: true,
    });
    expect(pmPending.owedMedicines).toHaveLength(1);
    expect(pmPending.owedMedicines[0]).toMatchObject({ id: medId, owedQty: 2, unitsPerPack: 10 });
    expect(pmPending.doctors).toEqual([]);

    // Owner cannot change unitsPerPack after sales exist
    signIn(p);
    expect(
      actionError(
        await completeProvisionalMedicine({
          medicineId: medId,
          name: "Temp Tab",
          dosageForm: "tablet",
          hsn: "30049099",
          packUnit: "strip",
          unitsPerPack: 15,
          gstRateBp: 500,
          schedule: "none",
          mrpPaise: 5500,
          salePricePaise: 5000,
        }),
      ),
    ).toMatch(/cannot be changed/i);

    // Owner completes medicine (keep deduct_later) -> provisional batch untouched, still in owedMedicines
    const medComplete = await completeProvisionalMedicine({
      medicineId: medId,
      name: "Dolo 650 Completed",
      dosageForm: "tablet",
      packSize: "10 tablets",
      genericName: "Paracetamol 650mg",
      hsn: "30049099",
      barcode: "8901234567890",
      packUnit: "strip",
      unitsPerPack: 10,
      gstRateBp: 500,
      schedule: "none",
      mrpPaise: 5500,
      salePricePaise: 5000,
      purchasePricePaise: 3500,
      reorderLevel: 20,
      settlementChoice: "deduct_later",
    });
    expect(actionError(medComplete)).toBeNull();
    expect(medComplete!.data!.medicine.needsCompletion).toBe(false);
    expect(medComplete!.data!.medicine.hsn).toBe("30049099");

    const [provBatchAfterComplete] = await t.db
      .select()
      .from(schema.batches)
      .where(eq(schema.batches.id, batchId));
    expect(provBatchAfterComplete.batchNo).toBe(originalBatchNo); // never renamed
    expect(provBatchAfterComplete.qtyOnHand).toBe(-2);

    const docComplete = await completeProvisionalDoctor({
      doctorId: docId,
      name: "Dr. Pending Completed",
      regNo: "PND-1",
      qualification: "MBBS, MD",
      specialization: "General Medicine",
      hospital: "City Hospital",
      phone: "9876543210",
    });
    expect(actionError(docComplete)).toBeNull();

    // Medicine details completed, but owedMedicines STILL lists it until settled or written off
    const postCompletePending = await getPendingCompletions();
    expect(postCompletePending.medicines).toEqual([]);
    expect(postCompletePending.doctors).toEqual([]);
    expect(postCompletePending.owedMedicines).toHaveLength(1);
    expect(postCompletePending.owedMedicines[0]).toMatchObject({
      id: medId,
      needsCompletion: false,
      owedQty: 2,
    });
  });
});

describe("Held-bill revalidation with provisional items (§9)", () => {
  it("allows resuming a held bill containing a provisional batch, while flagging expired ones", async () => {
    const p = await pharmacy("cashier");
    signIn(p);

    const itemRes = await createProvisionalPosItem({
      name: "Held Prov Med",
      dosageForm: "tablet",
      salePricePaise: 6000,
    });
    const item = itemRes!.data!;
    const batch = item.batches[0];

    const held = await t.db.transaction((tx) =>
      holdSale(tx, ctxFor(p), {
        items: [
          {
            medicineId: item.medicine.id,
            medicineName: item.medicine.name,
            batchId: batch.id,
            batchNo: batch.batchNo,
            expiryDate: batch.expiryDate,
            packQty: 2,
            looseQty: 0,
            unitsPerPack: 1,
            packUnit: "strip",
            looseUnit: "tablet",
            rate: 6000,
            mrp: 6000,
            discountBp: 0,
            gstRateBp: 500,
            isAutoFefo: false,
          },
        ],
      }),
    );

    const resumed = await t.db.transaction((tx) => resumeHeldSale(tx, ctxFor(p), held.heldSaleId));
    expect(resumed.revalidation.hasIssues).toBe(false);
    expect(resumed.revalidation.hasStockShortage).toBe(false);
    expect(resumed.revalidation.items[0].isAvailable).toBe(true);
    expect(resumed.revalidation.items[0].isProvisional).toBe(true);

    const pastDate = format(addDays(new Date(), -1), "yyyy-MM-dd");
    await t.db.update(schema.batches).set({ expiryDate: pastDate }).where(eq(schema.batches.id, batch.id));

    const resumedExpired = await t.db.transaction((tx) => resumeHeldSale(tx, ctxFor(p), held.heldSaleId));
    expect(resumedExpired.revalidation.hasIssues).toBe(true);
    expect(resumedExpired.revalidation.hasExpiredBatches).toBe(true);
    expect(resumedExpired.revalidation.items[0].isExpired).toBe(true);
  });
});
