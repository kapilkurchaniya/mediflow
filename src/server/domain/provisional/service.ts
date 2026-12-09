import "server-only";
import { and, asc, desc, eq, gt, inArray, like, sql } from "drizzle-orm";
import { format } from "date-fns";
import { schema, type DbOrTx, type Tx } from "@/server/db";
import { isUniqueViolation } from "@/server/db/errors";
import { writeAudit } from "@/server/audit";
import { DomainError } from "@/server/errors";
import { can, type AuthCtx } from "@/server/rbac";
import { canViewCost } from "@/server/redact";
import type { PosSearchResultItem } from "@/server/domain/pos/search";
import {
  CompleteProvisionalDoctorInputSchema,
  CompleteProvisionalMedicineInputSchema,
  CreateProvisionalPosItemInputSchema,
  QuickAddDoctorInputSchema,
  computeProvisionalExpiryDate,
  generateProvisionalBatchNo,
  type CompleteProvisionalDoctorInput,
  type CompleteProvisionalMedicineInput,
  type CreateProvisionalPosItemInput,
  type QuickAddDoctorInput,
} from "./validation";

async function insertProvisionalBatchWithRetry(
  tx: Tx,
  params: {
    tenantId: string;
    storeId: string;
    medicineId: string;
    expiryDate: string;
    purchaseRate: number;
    mrp: number;
    saleRate: number;
    now: Date;
  },
): Promise<typeof schema.batches.$inferSelect> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const batchNo = generateProvisionalBatchNo(params.now);
    try {
      const [batch] = await tx
        .insert(schema.batches)
        .values({
          tenantId: params.tenantId,
          storeId: params.storeId,
          medicineId: params.medicineId,
          batchNo,
          expiryDate: params.expiryDate,
          purchaseRate: params.purchaseRate,
          mrp: params.mrp,
          saleRate: params.saleRate,
          qtyOnHand: 0,
          status: "active",
        })
        .returning();
      return batch;
    } catch (err: unknown) {
      if (isUniqueViolation(err, "batches_store_med_batch_uq") && attempt < 4) {
        continue;
      }
      throw err;
    }
  }
  throw new DomainError("BATCH_GENERATION_FAILED", "Could not generate a unique provisional batch number.");
}

/**
 * Creates a provisional medicine + zero-stock batch from POS (or reuses an existing
 * `needs_completion` medicine with the same trimmed case-insensitive name in the tenant).
 */
export async function createProvisionalPosItemDomain(
  tx: Tx,
  ctx: Pick<AuthCtx, "tenantId" | "storeId" | "userId">,
  rawInput: CreateProvisionalPosItemInput,
  opts: { now?: Date } = {},
): Promise<PosSearchResultItem> {
  const parsed = CreateProvisionalPosItemInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid provisional item input.");
  }

  const input = parsed.data;
  const now = opts.now ?? new Date();
  const todayStr = format(now, "yyyy-MM-dd");
  const cleanPackUnit = input.packUnit.toLowerCase();
  const cleanLooseUnit = (input.looseUnit || (cleanPackUnit === "strip" ? "tablet" : "unit")).toLowerCase();
  const effectiveMrp = input.mrpPaise ?? input.salePricePaise;
  const effectivePurchasePerPack = input.purchasePricePaise ?? 0;
  const effectivePurchasePerUnit =
    effectivePurchasePerPack > 0 ? Math.round(effectivePurchasePerPack / input.unitsPerPack) : 0;
  const rxRequired = input.schedule !== "none";

  // Reuse an existing provisional medicine with the same name (case-insensitive, trimmed) in this tenant
  const [existingMed] = await tx
    .select()
    .from(schema.medicines)
    .where(
      and(
        eq(schema.medicines.tenantId, ctx.tenantId),
        eq(schema.medicines.needsCompletion, true),
        eq(schema.medicines.isActive, true),
        sql`lower(btrim(${schema.medicines.name})) = lower(${input.name})`,
      ),
    )
    .limit(1);

  if (existingMed) {
    const existingBatches = await tx
      .select()
      .from(schema.batches)
      .where(
        and(
          eq(schema.batches.tenantId, ctx.tenantId),
          eq(schema.batches.storeId, ctx.storeId),
          eq(schema.batches.medicineId, existingMed.id),
          eq(schema.batches.status, "active"),
          gt(schema.batches.expiryDate, todayStr),
        ),
      )
      .orderBy(asc(schema.batches.expiryDate), asc(schema.batches.id));

    let batchesToReturn = existingBatches;
    if (batchesToReturn.length === 0) {
      const createdBatch = await insertProvisionalBatchWithRetry(tx, {
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
        medicineId: existingMed.id,
        expiryDate: computeProvisionalExpiryDate(now),
        purchaseRate: effectivePurchasePerUnit,
        mrp: effectiveMrp,
        saleRate: input.salePricePaise,
        now,
      });
      batchesToReturn = [createdBatch];

      await writeAudit(tx, ctx, {
        action: "create",
        entityType: "batch",
        entityId: createdBatch.id,
        newValue: {
          medicineId: existingMed.id,
          medicineName: existingMed.name,
          batchNo: createdBatch.batchNo,
          expiryDate: createdBatch.expiryDate,
          saleRate: createdBatch.saleRate,
          mrp: createdBatch.mrp,
          provisional: true,
        },
        reason: "Provisional batch created for existing provisional medicine from POS",
      });
    }

    const [rackRow] = await tx
      .select({
        rackCode: schema.racks.code,
        rackName: schema.racks.name,
        salePriceOverride: schema.storeMedicineSettings.salePriceOverride,
      })
      .from(schema.storeMedicineSettings)
      .leftJoin(
        schema.racks,
        and(
          eq(schema.racks.id, schema.storeMedicineSettings.rackId),
          eq(schema.racks.storeId, ctx.storeId),
          eq(schema.racks.tenantId, ctx.tenantId),
        ),
      )
      .where(
        and(
          eq(schema.storeMedicineSettings.medicineId, existingMed.id),
          eq(schema.storeMedicineSettings.storeId, ctx.storeId),
          eq(schema.storeMedicineSettings.tenantId, ctx.tenantId),
        ),
      )
      .limit(1);

    return {
      medicine: {
        ...existingMed,
        salePrice: rackRow?.salePriceOverride ?? existingMed.salePrice,
        rackCode: rackRow?.rackCode ?? null,
        rackName: rackRow?.rackName ?? null,
      },
      batches: batchesToReturn,
    };
  }

  const [medicine] = await tx
    .insert(schema.medicines)
    .values({
      tenantId: ctx.tenantId,
      name: input.name,
      unit: cleanPackUnit,
      unitsPerPack: input.unitsPerPack,
      packUnit: cleanPackUnit,
      looseUnit: cleanLooseUnit,
      gstRateBp: input.gstRateBp,
      mrp: effectiveMrp,
      salePrice: input.salePricePaise,
      purchasePrice: effectivePurchasePerPack,
      rxRequired,
      schedule: input.schedule,
      isActive: true,
      needsCompletion: true,
    })
    .returning();

  const batch = await insertProvisionalBatchWithRetry(tx, {
    tenantId: ctx.tenantId,
    storeId: ctx.storeId,
    medicineId: medicine.id,
    expiryDate: computeProvisionalExpiryDate(now),
    purchaseRate: effectivePurchasePerUnit,
    mrp: effectiveMrp,
    saleRate: input.salePricePaise,
    now,
  });

  await writeAudit(tx, ctx, {
    action: "create",
    entityType: "medicine",
    entityId: medicine.id,
    newValue: {
      name: medicine.name,
      packUnit: medicine.packUnit,
      unitsPerPack: medicine.unitsPerPack,
      gstRateBp: medicine.gstRateBp,
      schedule: medicine.schedule,
      rxRequired: medicine.rxRequired,
      mrp: medicine.mrp,
      salePrice: medicine.salePrice,
      needsCompletion: true,
      batchId: batch.id,
      batchNo: batch.batchNo,
    },
    reason: "Provisional medicine created from POS",
  });

  return {
    medicine: {
      ...medicine,
      rackCode: null,
      rackName: null,
    },
    batches: [batch],
  };
}

/**
 * Quick-adds a doctor from POS with `needs_completion = true`.
 * If a doctor with the same registration number already exists in the tenant (case-insensitive),
 * returns that existing doctor instead of throwing a duplicate error.
 */
export async function quickAddDoctorFromPosDomain(
  tx: Tx,
  ctx: Pick<AuthCtx, "tenantId" | "storeId" | "userId">,
  rawInput: QuickAddDoctorInput,
): Promise<{ doctor: typeof schema.doctors.$inferSelect; created: boolean }> {
  const parsed = QuickAddDoctorInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid doctor details.");
  }

  const input = parsed.data;
  const cleanHospital = input.hospital?.trim() || null;

  const [existing] = await tx
    .select()
    .from(schema.doctors)
    .where(
      and(
        eq(schema.doctors.tenantId, ctx.tenantId),
        sql`lower(${schema.doctors.regNo}) = lower(${input.regNo})`,
      ),
    )
    .limit(1);

  if (existing) {
    return { doctor: existing, created: false };
  }

  const [inserted] = await tx
    .insert(schema.doctors)
    .values({
      tenantId: ctx.tenantId,
      name: input.name,
      regNo: input.regNo,
      hospital: cleanHospital,
      isActive: true,
      needsCompletion: true,
    })
    .onConflictDoNothing()
    .returning();

  if (!inserted) {
    const [concurrent] = await tx
      .select()
      .from(schema.doctors)
      .where(
        and(
          eq(schema.doctors.tenantId, ctx.tenantId),
          sql`lower(${schema.doctors.regNo}) = lower(${input.regNo})`,
        ),
      )
      .limit(1);
    if (concurrent) {
      return { doctor: concurrent, created: false };
    }
    throw new DomainError("DOCTOR_CREATE_FAILED", "Could not register doctor.");
  }

  await writeAudit(tx, ctx, {
    action: "create",
    entityType: "doctor",
    entityId: inserted.id,
    newValue: {
      name: inserted.name,
      regNo: inserted.regNo,
      hospital: inserted.hospital,
      needsCompletion: true,
    },
    reason: "Quick-added doctor from POS",
  });

  return { doctor: inserted, created: true };
}

/**
 * Completes master details for a provisional medicine (and updates its provisional batch's
 * real batch number / expiry without altering stock quantity bookkeeping) and clears `needs_completion`.
 */
export async function completeProvisionalMedicineDomain(
  tx: Tx,
  ctx: Pick<AuthCtx, "tenantId" | "storeId" | "userId">,
  rawInput: CompleteProvisionalMedicineInput,
): Promise<{
  medicine: typeof schema.medicines.$inferSelect;
  batch: typeof schema.batches.$inferSelect | null;
}> {
  const parsed = CompleteProvisionalMedicineInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid medicine details.");
  }

  const input = parsed.data;

  const [existingMed] = await tx
    .select()
    .from(schema.medicines)
    .where(and(eq(schema.medicines.id, input.medicineId), eq(schema.medicines.tenantId, ctx.tenantId)))
    .for("update");

  if (!existingMed) {
    throw new DomainError("NOT_FOUND", "Medicine not found.");
  }

  const mfgId = input.manufacturerId?.trim() || null;
  if (mfgId) {
    const [mfg] = await tx
      .select({ id: schema.manufacturers.id })
      .from(schema.manufacturers)
      .where(and(eq(schema.manufacturers.id, mfgId), eq(schema.manufacturers.tenantId, ctx.tenantId)))
      .limit(1);
    if (!mfg) {
      throw new DomainError("NOT_FOUND", "Manufacturer not found.");
    }
  }

  const cleanPackUnit = input.packUnit.toLowerCase();
  const cleanLooseUnit = (
    input.looseUnit?.trim() ||
    existingMed.looseUnit ||
    (cleanPackUnit === "strip" ? "tablet" : "unit")
  ).toLowerCase();
  const cleanBarcode = input.barcode?.trim() || null;
  const cleanGeneric = input.genericName?.trim() || null;
  const cleanComposition =
    input.composition !== undefined ? input.composition?.trim() || null : cleanGeneric ?? existingMed.composition;
  const cleanStrength =
    input.strength !== undefined ? input.strength?.trim() || null : existingMed.strength;
  const rxRequired = input.schedule !== "none" ? true : Boolean(input.rxRequired);
  const purchasePriceToSave =
    input.purchasePricePaise !== undefined && input.purchasePricePaise !== null
      ? input.purchasePricePaise
      : existingMed.purchasePrice;

  let updatedMed: typeof schema.medicines.$inferSelect;
  try {
    const [medRow] = await tx
      .update(schema.medicines)
      .set({
        name: input.name,
        genericName: cleanGeneric,
        composition: cleanComposition,
        strength: cleanStrength,
        manufacturerId: mfgId,
        hsn: input.hsn,
        barcode: cleanBarcode,
        unit: cleanPackUnit,
        packUnit: cleanPackUnit,
        looseUnit: cleanLooseUnit,
        unitsPerPack: input.unitsPerPack,
        gstRateBp: input.gstRateBp,
        schedule: input.schedule,
        rxRequired,
        mrp: input.mrpPaise,
        salePrice: input.salePricePaise,
        purchasePrice: purchasePriceToSave,
        reorderLevel: input.reorderLevel,
        needsCompletion: false,
        updatedAt: new Date(),
      })
      .where(and(eq(schema.medicines.id, existingMed.id), eq(schema.medicines.tenantId, ctx.tenantId)))
      .returning();
    updatedMed = medRow;
  } catch (err: unknown) {
    if (isUniqueViolation(err, "medicines_tenant_barcode_uq")) {
      throw new DomainError("DUPLICATE_BARCODE", "A medicine with this barcode already exists.");
    }
    throw err;
  }

  // Locate target batch in current store (explicit batchId, or latest NEW-% provisional batch)
  let targetBatch: typeof schema.batches.$inferSelect | undefined;
  if (input.batchId) {
    const [b] = await tx
      .select()
      .from(schema.batches)
      .where(
        and(
          eq(schema.batches.id, input.batchId),
          eq(schema.batches.tenantId, ctx.tenantId),
          eq(schema.batches.storeId, ctx.storeId),
          eq(schema.batches.medicineId, existingMed.id),
        ),
      )
      .for("update");
    if (!b) {
      throw new DomainError("NOT_FOUND", "Batch not found.");
    }
    targetBatch = b;
  } else {
    const [b] = await tx
      .select()
      .from(schema.batches)
      .where(
        and(
          eq(schema.batches.tenantId, ctx.tenantId),
          eq(schema.batches.storeId, ctx.storeId),
          eq(schema.batches.medicineId, existingMed.id),
          like(schema.batches.batchNo, "NEW-%"),
        ),
      )
      .orderBy(desc(schema.batches.createdAt))
      .limit(1)
      .for("update");
    targetBatch = b;
  }

  let updatedBatch: typeof schema.batches.$inferSelect | null = null;
  if (targetBatch) {
    const cleanBatchNo = input.batchNo.trim().toUpperCase();
    const unitPurchaseRate =
      input.purchasePricePaise !== undefined && input.purchasePricePaise !== null
        ? Math.round(input.purchasePricePaise / input.unitsPerPack)
        : targetBatch.purchaseRate;

    try {
      // Never mutate qtyOnHand or stock_movements here; qty bookkeeping stays untouched.
      const [bRow] = await tx
        .update(schema.batches)
        .set({
          batchNo: cleanBatchNo,
          expiryDate: input.expiryDate,
          mrp: input.mrpPaise,
          saleRate: input.salePricePaise,
          purchaseRate: unitPurchaseRate,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.batches.id, targetBatch.id),
            eq(schema.batches.tenantId, ctx.tenantId),
            eq(schema.batches.storeId, ctx.storeId),
          ),
        )
        .returning();
      updatedBatch = bRow ?? null;
    } catch (err: unknown) {
      if (isUniqueViolation(err, "batches_store_med_batch_uq")) {
        throw new DomainError(
          "DUPLICATE_BATCH",
          "A batch with this number already exists for this medicine in this store.",
        );
      }
      throw err;
    }
  }

  await writeAudit(tx, ctx, {
    action: "update",
    entityType: "medicine",
    entityId: existingMed.id,
    oldValue: {
      name: existingMed.name,
      hsn: existingMed.hsn,
      barcode: existingMed.barcode,
      packUnit: existingMed.packUnit,
      unitsPerPack: existingMed.unitsPerPack,
      gstRateBp: existingMed.gstRateBp,
      schedule: existingMed.schedule,
      mrp: existingMed.mrp,
      salePrice: existingMed.salePrice,
      needsCompletion: existingMed.needsCompletion,
      ...(targetBatch ? { batchNo: targetBatch.batchNo, expiryDate: targetBatch.expiryDate } : {}),
    },
    newValue: {
      name: updatedMed.name,
      hsn: updatedMed.hsn,
      barcode: updatedMed.barcode,
      packUnit: updatedMed.packUnit,
      unitsPerPack: updatedMed.unitsPerPack,
      gstRateBp: updatedMed.gstRateBp,
      schedule: updatedMed.schedule,
      mrp: updatedMed.mrp,
      salePrice: updatedMed.salePrice,
      needsCompletion: false,
      ...(updatedBatch ? { batchNo: updatedBatch.batchNo, expiryDate: updatedBatch.expiryDate } : {}),
    },
    reason: "Completed provisional medicine details",
  });

  return { medicine: updatedMed, batch: updatedBatch };
}

/**
 * Completes master details for a provisional doctor and clears `needs_completion`.
 */
export async function completeProvisionalDoctorDomain(
  tx: Tx,
  ctx: Pick<AuthCtx, "tenantId" | "storeId" | "userId">,
  rawInput: CompleteProvisionalDoctorInput,
): Promise<{ doctor: typeof schema.doctors.$inferSelect }> {
  const parsed = CompleteProvisionalDoctorInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid doctor details.");
  }

  const input = parsed.data;

  const [existingDoc] = await tx
    .select()
    .from(schema.doctors)
    .where(and(eq(schema.doctors.id, input.doctorId), eq(schema.doctors.tenantId, ctx.tenantId)))
    .for("update");

  if (!existingDoc) {
    throw new DomainError("NOT_FOUND", "Doctor not found.");
  }

  const cleanSpec = input.specialization?.trim() || null;
  const cleanHospital = input.hospital?.trim() || null;
  const cleanPhone = input.phone?.trim() || null;
  const cleanAddress = input.address?.trim() || null;

  let updatedDoc: typeof schema.doctors.$inferSelect;
  try {
    const [row] = await tx
      .update(schema.doctors)
      .set({
        name: input.name,
        regNo: input.regNo,
        qualification: input.qualification,
        specialization: cleanSpec,
        hospital: cleanHospital,
        phone: cleanPhone,
        address: cleanAddress,
        needsCompletion: false,
        updatedAt: new Date(),
      })
      .where(and(eq(schema.doctors.id, existingDoc.id), eq(schema.doctors.tenantId, ctx.tenantId)))
      .returning();
    updatedDoc = row;
  } catch (err: unknown) {
    if (isUniqueViolation(err, "doctors_tenant_reg_uq")) {
      throw new DomainError(
        "DUPLICATE_REG_NO",
        "A doctor with this registration number already exists in your registry.",
      );
    }
    throw err;
  }

  await writeAudit(tx, ctx, {
    action: "update",
    entityType: "doctor",
    entityId: existingDoc.id,
    oldValue: {
      name: existingDoc.name,
      regNo: existingDoc.regNo,
      qualification: existingDoc.qualification,
      hospital: existingDoc.hospital,
      address: existingDoc.address,
      needsCompletion: existingDoc.needsCompletion,
    },
    newValue: {
      name: updatedDoc.name,
      regNo: updatedDoc.regNo,
      qualification: updatedDoc.qualification,
      hospital: updatedDoc.hospital,
      address: updatedDoc.address,
      needsCompletion: false,
    },
    reason: "Completed provisional doctor details",
  });

  return { doctor: updatedDoc };
}

export interface PendingProvisionalMedicine {
  id: string;
  name: string;
  createdAt: Date;
  soldQty: number;
  packUnit: string;
  looseUnit: string;
  unitsPerPack: number;
  gstRateBp: number;
  schedule: string;
  mrp: number;
  salePrice: number;
  purchasePrice: number | null;
  hsn: string | null;
  genericName: string | null;
  composition: string | null;
  strength: string | null;
  barcode: string | null;
  reorderLevel: number;
  batch: { id: string; batchNo: string; expiryDate: string } | null;
}

export interface PendingProvisionalDoctor {
  id: string;
  name: string;
  regNo: string;
  createdAt: Date;
  qualification: string | null;
  specialization: string | null;
  hospital: string | null;
  phone: string | null;
  address: string | null;
}

export interface PendingCompletionsResult {
  medicines: PendingProvisionalMedicine[];
  doctors: PendingProvisionalDoctor[];
}

/**
 * Lists provisional medicines and doctors awaiting completion for `ctx.tenantId`,
 * filtered strictly by the caller's permissions (`medicine.manage` and `prescription.approve`).
 */
export async function getPendingCompletionsDomain(
  dbOrTx: DbOrTx,
  ctx: Pick<AuthCtx, "tenantId" | "storeId" | "permissions">,
): Promise<PendingCompletionsResult> {
  const canCompleteMedicines = can(ctx, "medicine.manage");
  const canCompleteDoctors = can(ctx, "prescription.approve");

  if (!canCompleteMedicines && !canCompleteDoctors) {
    return { medicines: [], doctors: [] };
  }

  let medicines: PendingProvisionalMedicine[] = [];
  if (canCompleteMedicines) {
    const medRows = await dbOrTx
      .select()
      .from(schema.medicines)
      .where(
        and(
          eq(schema.medicines.tenantId, ctx.tenantId),
          eq(schema.medicines.needsCompletion, true),
          eq(schema.medicines.isActive, true),
        ),
      )
      .orderBy(desc(schema.medicines.createdAt));

    if (medRows.length > 0) {
      const medIds = medRows.map((m) => m.id);
      const allowCost = canViewCost(ctx);

      const [soldRows, batchRows] = await Promise.all([
        dbOrTx
          .select({
            medicineId: schema.saleItems.medicineId,
            soldQty: sql<number>`COALESCE(SUM(${schema.saleItems.qty}), 0)::int`,
          })
          .from(schema.saleItems)
          .innerJoin(schema.sales, eq(schema.saleItems.saleId, schema.sales.id))
          .where(
            and(
              eq(schema.saleItems.tenantId, ctx.tenantId),
              eq(schema.sales.tenantId, ctx.tenantId),
              eq(schema.sales.status, "completed"),
              inArray(schema.saleItems.medicineId, medIds),
            ),
          )
          .groupBy(schema.saleItems.medicineId),
        dbOrTx
          .select({
            id: schema.batches.id,
            medicineId: schema.batches.medicineId,
            batchNo: schema.batches.batchNo,
            expiryDate: schema.batches.expiryDate,
            createdAt: schema.batches.createdAt,
          })
          .from(schema.batches)
          .where(
            and(
              eq(schema.batches.tenantId, ctx.tenantId),
              eq(schema.batches.storeId, ctx.storeId),
              inArray(schema.batches.medicineId, medIds),
            ),
          )
          .orderBy(desc(schema.batches.createdAt)),
      ]);

      const soldMap = new Map(soldRows.map((r) => [r.medicineId, r.soldQty]));
      const batchMap = new Map<string, { id: string; batchNo: string; expiryDate: string }>();
      for (const b of batchRows) {
        const existing = batchMap.get(b.medicineId);
        // Prefer NEW-% provisional batch if multiple exist
        if (!existing || (!existing.batchNo.startsWith("NEW-") && b.batchNo.startsWith("NEW-"))) {
          batchMap.set(b.medicineId, { id: b.id, batchNo: b.batchNo, expiryDate: b.expiryDate });
        }
      }

      medicines = medRows.map((m) => ({
        id: m.id,
        name: m.name,
        createdAt: m.createdAt,
        soldQty: soldMap.get(m.id) ?? 0,
        packUnit: m.packUnit,
        looseUnit: m.looseUnit,
        unitsPerPack: m.unitsPerPack,
        gstRateBp: m.gstRateBp,
        schedule: m.schedule,
        mrp: m.mrp,
        salePrice: m.salePrice,
        purchasePrice: allowCost ? m.purchasePrice : null,
        hsn: m.hsn,
        genericName: m.genericName,
        composition: m.composition,
        strength: m.strength,
        barcode: m.barcode,
        reorderLevel: m.reorderLevel,
        batch: batchMap.get(m.id) ?? null,
      }));
    }
  }

  let doctors: PendingProvisionalDoctor[] = [];
  if (canCompleteDoctors) {
    doctors = await dbOrTx
      .select({
        id: schema.doctors.id,
        name: schema.doctors.name,
        regNo: schema.doctors.regNo,
        createdAt: schema.doctors.createdAt,
        qualification: schema.doctors.qualification,
        specialization: schema.doctors.specialization,
        hospital: schema.doctors.hospital,
        phone: schema.doctors.phone,
        address: schema.doctors.address,
      })
      .from(schema.doctors)
      .where(
        and(
          eq(schema.doctors.tenantId, ctx.tenantId),
          eq(schema.doctors.needsCompletion, true),
          eq(schema.doctors.isActive, true),
        ),
      )
      .orderBy(desc(schema.doctors.createdAt));
  }

  return { medicines, doctors };
}
