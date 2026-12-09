import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { addDays, format } from "date-fns";
import * as schema from "@/server/db/schema";
import { seedSystemRoles } from "@/server/roles";
import { actionError } from "@/lib/action-result";
import { createTestDb } from "../setup/db";
import { makeBatch, makeMedicine, makeStore, makeTenant, makeUser } from "../setup/factories";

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
} from "@/app/actions/provisional-masters";
import { upsertDoctor } from "@/app/actions/compliance";
import { searchPosMedicines } from "@/server/domain/pos/search";
import { createSale } from "@/server/domain/sales/create-sale";
import { holdSale, resumeHeldSale } from "@/server/domain/sales/held";
import { SaleInput } from "@/server/domain/sales/types";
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

describe("Provisional medicines from POS (§2)", () => {
  it("cashier can create a provisional item with zero-stock batch, rxRequired, and audit log", async () => {
    const p = await pharmacy("cashier");
    signIn(p);

    const res = await createProvisionalPosItem({
      name: "  Amoxyclav 625  ",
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

  it("refuses a role without sale.create and rejects invalid numbers", async () => {
    const auditor = await pharmacy("auditor");
    signIn(auditor);
    const denied = await createProvisionalPosItem({
      name: "Denied Med",
      salePricePaise: 1000,
    });
    expect(actionError(denied)).toMatch(/sale\.create/);

    const cashier = await pharmacy("cashier");
    signIn(cashier);

    const overMrp = await createProvisionalPosItem({
      name: "Over MRP",
      salePricePaise: 5000,
      mrpPaise: 4000,
    });
    expect(actionError(overMrp)).toMatch(/exceed MRP/i);

    const nonInt = await createProvisionalPosItem({
      name: "Float Price",
      salePricePaise: 100.5,
    });
    expect(actionError(nonInt)).toBeTruthy();

    const zeroPrice = await createProvisionalPosItem({
      name: "Zero Price",
      salePricePaise: 0,
    });
    expect(actionError(zeroPrice)).toBeTruthy();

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
      salePricePaise: 11000,
    });
    expect(actionError(first)).toBeNull();

    const second = await createProvisionalPosItem({
      name: "zifi 200",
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

    // Calling from a second store in the same tenant reuses the medicine and creates a store-2 batch
    h.session = { tenantId: p.tenant.id, storeId: store2.id };
    const third = await createProvisionalPosItem({
      name: "ZIFI 200",
      salePricePaise: 11000,
    });
    expect(actionError(third)).toBeNull();
    expect(third!.data!.medicine.id).toBe(first!.data!.medicine.id);
    expect(third!.data!.batches[0].storeId).toBe(store2.id);
    expect(third!.data!.batches[0].id).not.toBe(first!.data!.batches[0].id);
  });

  it("POS search returns zero-stock provisional medicines but keeps zero-stock normal medicines un-batched", async () => {
    const p = await pharmacy("cashier");
    signIn(p);

    const created = await createProvisionalPosItem({
      name: "ProvisionalZeroMed",
      salePricePaise: 5000,
    });
    const provId = created!.data!.medicine.id;

    const normalMed = await makeMedicine(t.db, p.tenant.id, { name: "NormalZeroMed" });
    await makeBatch(t.db, {
      tenantId: p.tenant.id,
      storeId: p.store.id,
      medicineId: normalMed.id,
      qtyOnHand: 0,
    });

    const provResults = await searchPosMedicines(t.db, { tenantId: p.tenant.id, storeId: p.store.id }, "ProvisionalZero");
    expect(provResults).toHaveLength(1);
    expect(provResults[0].medicine.id).toBe(provId);
    expect(provResults[0].medicine.needsCompletion).toBe(true);
    expect(provResults[0].batches).toHaveLength(1);
    expect(provResults[0].batches[0].qtyOnHand).toBe(0);

    const normalResults = await searchPosMedicines(t.db, { tenantId: p.tenant.id, storeId: p.store.id }, "NormalZero");
    expect(normalResults).toHaveLength(1);
    expect(normalResults[0].batches).toHaveLength(0);

    // Tenant isolation
    const other = await pharmacy("cashier");
    const otherResults = await searchPosMedicines(t.db, { tenantId: other.tenant.id, storeId: other.store.id }, "ProvisionalZero");
    expect(otherResults).toHaveLength(0);
  });
});

describe("createSale shortfall receipt & compliance (§2)", () => {
  it("receives shortfall and sells provisional item qty 3: batch ends at 0, stock_movements sum to 0, repeat sale works", async () => {
    const p = await pharmacy("cashier");
    signIn(p);

    const itemRes = await createProvisionalPosItem({
      name: "Quick Syrup",
      packUnit: "bottle",
      unitsPerPack: 1,
      salePricePaise: 8500,
      mrpPaise: 9000,
      gstRateBp: 500,
      schedule: "none",
    });
    const item = itemRes!.data!;
    const batchId = item.batches[0].id;

    // First sale of qty 3 (even with autoFefo: true as POS cart sends by default)
    const sale1 = await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: item.medicine.id, batchId, qty: 3, discountBp: 0, autoFefo: true }],
          payments: [{ method: "cash", amount: 25500 }],
        }),
        { source: "pos" },
      ),
    );

    expect(sale1.total).toBe(25500);
    expect(sale1.provisionalMedicines).toEqual([{ id: item.medicine.id, name: "Quick Syrup" }]);

    const [batchAfter1] = await t.db.select().from(schema.batches).where(eq(schema.batches.id, batchId));
    expect(batchAfter1.qtyOnHand).toBe(0);

    const movements1 = await t.db
      .select()
      .from(schema.stockMovements)
      .where(eq(schema.stockMovements.batchId, batchId));
    expect(movements1).toHaveLength(2);
    expect(movements1[0]).toMatchObject({
      type: "adjustment",
      qtyChange: 3,
      balanceAfter: 3,
      refType: "provisional_sale_receipt",
      refId: sale1.saleId,
      note: "Billed before item was registered (POS)",
    });
    expect(movements1[1]).toMatchObject({
      type: "sale",
      qtyChange: -3,
      balanceAfter: 0,
      refType: "sale",
      refId: sale1.saleId,
    });
    expect(movements1.reduce((sum, m) => sum + m.qtyChange, 0)).toBe(0);

    // Repeat sale of qty 2 using same zero-stock provisional item
    const sale2 = await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: item.medicine.id, batchId, qty: 2, discountBp: 0 }],
          payments: [{ method: "cash", amount: 17000 }],
        }),
        { source: "pos" },
      ),
    );
    expect(sale2.total).toBe(17000);

    const [batchAfter2] = await t.db.select().from(schema.batches).where(eq(schema.batches.id, batchId));
    expect(batchAfter2.qtyOnHand).toBe(0);

    const allMoves = await t.db
      .select()
      .from(schema.stockMovements)
      .where(eq(schema.stockMovements.batchId, batchId));
    expect(allMoves).toHaveLength(4);
    expect(allMoves.reduce((sum, m) => sum + m.qtyChange, 0)).toBe(0);
  });

  it("normal medicine with insufficient stock still fails exactly as before", async () => {
    const p = await pharmacy("cashier");
    const med = await makeMedicine(t.db, p.tenant.id, { name: "Normal Stock Med" });
    const batch = await makeBatch(t.db, {
      tenantId: p.tenant.id,
      storeId: p.store.id,
      medicineId: med.id,
      qtyOnHand: 1,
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

  it("scheduled provisional item without doctor still fails compliance", async () => {
    const p = await pharmacy("cashier");
    signIn(p);
    const itemRes = await createProvisionalPosItem({
      name: "Scheduled Prov Med",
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

    // Case-insensitive duplicate regNo returns existing doctor instead of error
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

    // Editing via upsertDoctor without qualification keeps needsCompletion = true
    const partialEdit = await upsertDoctor({
      id: doc.id,
      name: "Dr. Auto Enrolled",
      regNo: "AUTO-REG-77",
      hospital: "Metro Care",
    });
    expect(partialEdit.success).toBe(true);
    const [afterPartial] = await t.db.select().from(schema.doctors).where(eq(schema.doctors.id, doc.id));
    expect(afterPartial.needsCompletion).toBe(true);

    // Editing via upsertDoctor with qualification + hospital clears needsCompletion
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

describe("Completion actions & getPendingCompletions (§5, §6)", () => {
  it("enforces permissions, validates required fields, clears needs_completion, and preserves batch qty bookkeeping", async () => {
    const p = await pharmacy("owner");
    signIn(p);

    const itemRes = await createProvisionalPosItem({
      name: "Temp Tab",
      packUnit: "strip",
      unitsPerPack: 1,
      salePricePaise: 5000,
      mrpPaise: 5500,
      gstRateBp: 500,
      schedule: "none",
    });
    const medId = itemRes!.data!.medicine.id;
    const batchId = itemRes!.data!.batches[0].id;

    // Sell 2 units so soldQty = 2 and qtyOnHand = 0
    await t.db.transaction((tx) =>
      createSale(
        tx,
        ctxFor(p),
        SaleInput.parse({
          lines: [{ medicineId: medId, batchId, qty: 2, discountBp: 0 }],
          payments: [{ method: "cash", amount: 10000 }],
        }),
        { source: "pos" },
      ),
    );

    const docRes = await quickAddDoctorFromPos({ name: "Dr. Pending", regNo: "PND-1" });
    const docId = docRes!.data!.doctor.id;

    // Cashier cannot complete either medicine or doctor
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
          hsn: "30049099",
          packUnit: "strip",
          unitsPerPack: 10,
          gstRateBp: 500,
          schedule: "none",
          mrpPaise: 5500,
          salePricePaise: 5000,
          batchNo: "REAL-01",
          expiryDate: "2028-12-31",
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

    // Cashier sees empty pending completions
    expect(await getPendingCompletions()).toEqual({ medicines: [], doctors: [] });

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
    expect(pmPending.medicines[0]).toMatchObject({ id: medId, name: "Temp Tab", soldQty: 2 });
    expect(pmPending.doctors).toEqual([]);

    // Owner sees both
    signIn(p);
    const ownerPending = await getPendingCompletions();
    expect(ownerPending.medicines).toHaveLength(1);
    expect(ownerPending.doctors).toHaveLength(1);
    expect(ownerPending.doctors[0]).toMatchObject({ id: docId, name: "Dr. Pending", regNo: "PND-1" });

    // Missing required fields rejected
    expect(
      actionError(
        await completeProvisionalMedicine({
          medicineId: medId,
          name: "Temp Tab",
          hsn: "12", // invalid HSN (< 4 digits)
          packUnit: "strip",
          unitsPerPack: 10,
          gstRateBp: 500,
          schedule: "none",
          mrpPaise: 5500,
          salePricePaise: 5000,
          batchNo: "REAL-01",
          expiryDate: "2028-12-31",
        }),
      ),
    ).toMatch(/HSN/i);

    expect(
      actionError(
        await completeProvisionalDoctor({
          doctorId: docId,
          name: "Dr. Pending",
          regNo: "PND-1",
          qualification: "MBBS",
          hospital: "",
          address: "",
        }),
      ),
    ).toMatch(/hospital or address/i);

    // Tenant isolation: another pharmacy cannot complete our records or see them
    const other = await pharmacy("owner");
    signIn(other);
    expect(await getPendingCompletions()).toEqual({ medicines: [], doctors: [] });
    expect(
      actionError(
        await completeProvisionalMedicine({
          medicineId: medId,
          name: "Hijack",
          hsn: "30049099",
          packUnit: "strip",
          unitsPerPack: 10,
          gstRateBp: 500,
          schedule: "none",
          mrpPaise: 5500,
          salePricePaise: 5000,
          batchNo: "REAL-01",
          expiryDate: "2028-12-31",
        }),
      ),
    ).toBe("Medicine not found.");
    expect(
      actionError(
        await completeProvisionalDoctor({
          doctorId: docId,
          name: "Hijack",
          regNo: "PND-1",
          qualification: "MBBS",
          hospital: "City",
        }),
      ),
    ).toBe("Doctor not found.");

    // Owner completes both
    signIn(p);
    const medComplete = await completeProvisionalMedicine({
      medicineId: medId,
      name: "Dolo 650 Completed",
      genericName: "Paracetamol 650mg",
      hsn: "30049099",
      barcode: "8901234567890",
      packUnit: "strip",
      unitsPerPack: 15,
      gstRateBp: 500,
      schedule: "none",
      mrpPaise: 5500,
      salePricePaise: 5000,
      purchasePricePaise: 3500,
      reorderLevel: 20,
      batchId,
      batchNo: "B9901",
      expiryDate: "2028-10-31",
    });
    expect(actionError(medComplete)).toBeNull();
    expect(medComplete!.data!.medicine.needsCompletion).toBe(false);
    expect(medComplete!.data!.medicine.hsn).toBe("30049099");
    expect(medComplete!.data!.batch?.batchNo).toBe("B9901");
    expect(medComplete!.data!.batch?.expiryDate).toBe("2028-10-31");
    expect(medComplete!.data!.batch?.qtyOnHand).toBe(0); // qty bookkeeping unaffected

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
    expect(docComplete!.data!.doctor.needsCompletion).toBe(false);

    expect(await getPendingCompletions()).toEqual({ medicines: [], doctors: [] });
  });
});

describe("Held-bill revalidation with provisional items (§9)", () => {
  it("allows resuming a held bill containing a zero-stock provisional item, while flagging expired ones", async () => {
    const p = await pharmacy("cashier");
    signIn(p);

    const itemRes = await createProvisionalPosItem({
      name: "Held Prov Med",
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
    expect(resumed.revalidation.items[0].isStockShortage).toBe(false);
    expect(resumed.revalidation.items[0].needsCompletion).toBe(true);

    // If the batch subsequently expires, resuming flags isExpired = true
    const pastDate = format(addDays(new Date(), -1), "yyyy-MM-dd");
    await t.db.update(schema.batches).set({ expiryDate: pastDate }).where(eq(schema.batches.id, batch.id));

    const resumedExpired = await t.db.transaction((tx) => resumeHeldSale(tx, ctxFor(p), held.heldSaleId));
    expect(resumedExpired.revalidation.hasIssues).toBe(true);
    expect(resumedExpired.revalidation.hasExpiredBatches).toBe(true);
    expect(resumedExpired.revalidation.items[0].isExpired).toBe(true);
  });
});
