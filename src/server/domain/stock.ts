import { schema } from "@/server/db";
import { and, eq, lt, sql } from "drizzle-orm";
import type { Tx } from "@/server/db";
import { AsyncLocalStorage } from "node:async_hooks";

export type StockMovementType =
  | "opening"
  | "purchase"
  | "sale"
  | "sale_return"
  | "purchase_return"
  | "adjustment"
  | "damage"
  | "expired"
  | "transfer_in"
  | "transfer_out";

export type StockMovementPolicy =
  | { mode: "strict" }
  | { mode: "allow_negative"; reason?: string }
  | {
      mode: "offline_reconciliation";
      deviceId: string;
      clientSaleId: string;
      invoiceNo?: string;
    };

export const stockMovementPolicyStorage = new AsyncLocalStorage<StockMovementPolicy>();

/**
 * Runs an asynchronous function within an ambient stock movement policy context.
 * Used during offline sales reconciliation so that stock can go negative and trigger
 * deduplicated conflict notifications without altering normal POS paths.
 */
export function runWithStockMovementPolicy<T>(
  policy: StockMovementPolicy,
  fn: () => Promise<T>,
): Promise<T> {
  return stockMovementPolicyStorage.run(policy, fn);
}

interface RecordStockParams {
  tx: Tx;
  tenantId: string;
  storeId: string;
  batchId: string;
  medicineId: string;
  type: StockMovementType;
  qtyChange: number;
  unitCost?: number | null;
  refType?: string | null;
  refId?: string | null;
  note?: string | null;
  userId: string;
  policy?: StockMovementPolicy;
}

/**
 * Core domain function to record any change in stock.
 * This MUST be called inside a database transaction (`tx`).
 * It enforces row-level locking on the batch to prevent race conditions.
 */
export async function recordStockMovement(params: RecordStockParams) {
  const {
    tx,
    tenantId,
    storeId,
    batchId,
    medicineId,
    type,
    qtyChange,
    unitCost,
    refType,
    refId,
    note,
    userId,
  } = params;

  if (qtyChange === 0) {
    throw new Error("Quantity change cannot be zero");
  }

  const activePolicy =
    params.policy ??
    stockMovementPolicyStorage.getStore() ??
    ({ mode: "strict" } as const);

  // 1. Lock the batch row for update to prevent concurrent stock modifications
  const [lockedBatch] = await tx
    .select({
      id: schema.batches.id,
      qtyOnHand: schema.batches.qtyOnHand,
      isProvisional: schema.batches.isProvisional,
    })
    .from(schema.batches)
    .where(
      and(
        eq(schema.batches.id, batchId),
        eq(schema.batches.tenantId, tenantId),
        eq(schema.batches.storeId, storeId),
      ),
    )
    .for("update");

  if (!lockedBatch) {
    throw new Error(`Batch ${batchId} not found`);
  }

  const balanceAfter = lockedBatch.qtyOnHand + qtyChange;

  if (balanceAfter < 0) {
    if (lockedBatch.isProvisional) {
      // Provisional batches track units sold before real stock entry via negative qty_on_hand
      // without creating offline conflict cases.
    } else if (activePolicy.mode === "offline_reconciliation") {
      const dedupeKey = `stock_conflict:${storeId}:${batchId}`;
      const conflictBody = `Batch balance dropped to ${balanceAfter} after offline reconciliation for sale ${activePolicy.clientSaleId} on device ${activePolicy.deviceId}.`;

      const [existingNotif] = await tx
        .select({ id: schema.notifications.id })
        .from(schema.notifications)
        .where(
          and(
            eq(schema.notifications.tenantId, tenantId),
            eq(schema.notifications.dedupeKey, dedupeKey),
          ),
        )
        .limit(1);

      if (existingNotif) {
        await tx
          .update(schema.notifications)
          .set({
            body: conflictBody,
            severity: "warning",
          })
          .where(eq(schema.notifications.id, existingNotif.id));
      } else {
        await tx.insert(schema.notifications).values({
          tenantId,
          storeId,
          type: "stock_conflict",
          severity: "warning",
          title: "Negative Stock from Offline Sale",
          body: conflictBody,
          dedupeKey,
        });
      }

      // 2. Durable Conflict Case & Contribution Tracking
      const previousDeficit = Math.max(0, -lockedBatch.qtyOnHand);
      const newDeficit = Math.max(0, -balanceAfter);
      const deficitContribution = newDeficit - previousDeficit;

      if (deficitContribution > 0) {
        const [activeCase] = await tx
          .select()
          .from(schema.stockConflictCases)
          .where(
            and(
              eq(schema.stockConflictCases.tenantId, tenantId),
              eq(schema.stockConflictCases.storeId, storeId),
              eq(schema.stockConflictCases.batchId, batchId),
              sql`${schema.stockConflictCases.status} IN ('open', 'investigating', 'partially_resolved')`,
            ),
          )
          .for("update")
          .limit(1);

        let caseId: string;
        if (activeCase) {
          caseId = activeCase.id;
          await tx
            .update(schema.stockConflictCases)
            .set({
              requiredReconciliationQty:
                activeCase.requiredReconciliationQty + deficitContribution,
              updatedAt: new Date(),
            })
            .where(eq(schema.stockConflictCases.id, activeCase.id));
        } else {
          const [inserted] = await tx
            .insert(schema.stockConflictCases)
            .values({
              tenantId,
              storeId,
              batchId,
              medicineId,
              status: "open",
              requiredReconciliationQty: deficitContribution,
              reconciledQty: 0,
            })
            .returning({ id: schema.stockConflictCases.id });
          caseId = inserted.id;
        }

        if (refId) {
          const [existingContrib] = await tx
            .select({ id: schema.stockConflictContributions.id })
            .from(schema.stockConflictContributions)
            .where(
              and(
                eq(schema.stockConflictContributions.conflictCaseId, caseId),
                eq(schema.stockConflictContributions.saleId, refId),
              ),
            )
            .limit(1);

          if (!existingContrib) {
            await tx.insert(schema.stockConflictContributions).values({
              tenantId,
              conflictCaseId: caseId,
              saleId: refId,
              clientSaleId: activePolicy.clientSaleId,
              deviceId: activePolicy.deviceId,
              invoiceNo: activePolicy.invoiceNo || "OFFLINE-SALE",
              contributedQty: deficitContribution,
            });
          }
        }
      }
    } else if (activePolicy.mode === "allow_negative") {
      // Negative stock explicitly permitted by store/item policy (A6/Q11)
    } else {
      throw new Error(
        `Insufficient stock for batch ${batchId}. Current: ${lockedBatch.qtyOnHand}, Requested change: ${qtyChange}`,
      );
    }
  }

  // 2. Insert the immutable stock movement record
  await tx.insert(schema.stockMovements).values({
    tenantId,
    storeId,
    batchId,
    medicineId,
    type,
    qtyChange,
    balanceAfter,
    unitCost: unitCost ?? undefined,
    refType: refType ?? null,
    refId: refId ?? null,
    note: note ?? null,
    userId,
  });

  // 3. Update the aggregated quantity on the batch
  await tx
    .update(schema.batches)
    .set({ qtyOnHand: balanceAfter })
    .where(eq(schema.batches.id, batchId));

  let finalBalance = balanceAfter;

  // 4. Settle owed units on provisional batches when real stock arrives via purchase / opening / transfer_in
  const isSettlementSource =
    type === "purchase" || type === "opening" || type === "transfer_in";
  if (qtyChange > 0 && !lockedBatch.isProvisional && isSettlementSource) {
    const provisionalBatches = await tx
      .select({
        id: schema.batches.id,
        qtyOnHand: schema.batches.qtyOnHand,
        createdAt: schema.batches.createdAt,
      })
      .from(schema.batches)
      .where(
        and(
          eq(schema.batches.tenantId, tenantId),
          eq(schema.batches.storeId, storeId),
          eq(schema.batches.medicineId, medicineId),
          eq(schema.batches.isProvisional, true),
          lt(schema.batches.qtyOnHand, 0),
        ),
      )
      .for("update");

    provisionalBatches.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeA !== timeB) return timeA - timeB;
      return String(a.id).localeCompare(String(b.id));
    });

    let remainingToSettle = Math.min(qtyChange, Math.max(0, finalBalance));
    for (const pb of provisionalBatches) {
      if (remainingToSettle <= 0) break;
      const owed = Math.max(0, -pb.qtyOnHand);
      const settleQty = Math.min(owed, remainingToSettle);
      if (settleQty <= 0) continue;

      finalBalance -= settleQty;
      const pbBalanceAfter = pb.qtyOnHand + settleQty;
      remainingToSettle -= settleQty;

      await tx.insert(schema.stockMovements).values({
        tenantId,
        storeId,
        batchId,
        medicineId,
        type: "adjustment",
        qtyChange: -settleQty,
        balanceAfter: finalBalance,
        unitCost: unitCost ?? undefined,
        refType: "provisional_settlement",
        refId: pb.id,
        note: "Deducted units sold before stock was entered",
        userId,
      });

      await tx
        .update(schema.batches)
        .set({ qtyOnHand: finalBalance })
        .where(eq(schema.batches.id, batchId));

      await tx.insert(schema.stockMovements).values({
        tenantId,
        storeId,
        batchId: pb.id,
        medicineId,
        type: "adjustment",
        qtyChange: settleQty,
        balanceAfter: pbBalanceAfter,
        unitCost: unitCost ?? undefined,
        refType: "provisional_settlement",
        refId: batchId,
        note: "Deducted units sold before stock was entered",
        userId,
      });

      await tx
        .update(schema.batches)
        .set({ qtyOnHand: pbBalanceAfter })
        .where(eq(schema.batches.id, pb.id));
    }
  }

  return finalBalance;
}
