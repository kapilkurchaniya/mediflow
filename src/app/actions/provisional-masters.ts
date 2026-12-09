"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/server/db";
import { protectedAction } from "@/server/action";
import { getAuthCtx } from "@/server/rbac";
import {
  CompleteProvisionalDoctorInputSchema,
  CompleteProvisionalMedicineInputSchema,
  CreateProvisionalPosItemInputSchema,
  QuickAddDoctorInputSchema,
  WriteOffProvisionalOwedStockInputSchema,
  completeProvisionalDoctorDomain,
  completeProvisionalMedicineDomain,
  createProvisionalPosItemDomain,
  getPendingCompletionsDomain,
  quickAddDoctorFromPosDomain,
  writeOffProvisionalOwedStockDomain,
  type PendingCompletionsResult,
} from "@/server/domain/provisional";

function revalidateProvisionalPaths() {
  revalidatePath("/dashboard/sales/pos");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/inventory/batches");
  revalidatePath("/dashboard/inventory/pending-details");
  revalidatePath("/dashboard/compliance/doctors");
  revalidatePath("/dashboard/compliance");
  revalidatePath("/dashboard");
}

export const createProvisionalPosItem = protectedAction("sale.create")
  .inputSchema(CreateProvisionalPosItemInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const item = await db.transaction((tx) => createProvisionalPosItemDomain(tx, ctx, parsedInput));
    revalidatePath("/dashboard/sales/pos");
    revalidatePath("/dashboard/inventory");
    revalidatePath("/dashboard/inventory/pending-details");
    return item;
  });

export const quickAddDoctorFromPos = protectedAction("sale.create")
  .inputSchema(QuickAddDoctorInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const result = await db.transaction((tx) => quickAddDoctorFromPosDomain(tx, ctx, parsedInput));
    revalidatePath("/dashboard/sales/pos");
    revalidatePath("/dashboard/compliance/doctors");
    revalidatePath("/dashboard/inventory/pending-details");
    return result;
  });

export const completeProvisionalMedicine = protectedAction("medicine.manage")
  .inputSchema(CompleteProvisionalMedicineInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const result = await db.transaction((tx) => completeProvisionalMedicineDomain(tx, ctx, parsedInput));
    revalidateProvisionalPaths();
    return result;
  });

export const writeOffProvisionalOwedStock = protectedAction("medicine.manage")
  .inputSchema(WriteOffProvisionalOwedStockInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const result = await db.transaction((tx) =>
      writeOffProvisionalOwedStockDomain(tx, ctx, parsedInput.medicineId),
    );
    revalidateProvisionalPaths();
    return result;
  });

export const completeProvisionalDoctor = protectedAction("prescription.approve")
  .inputSchema(CompleteProvisionalDoctorInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const result = await db.transaction((tx) => completeProvisionalDoctorDomain(tx, ctx, parsedInput));
    revalidateProvisionalPaths();
    return result;
  });

export async function getPendingCompletions(): Promise<PendingCompletionsResult> {
  const ctx = await getAuthCtx();
  return getPendingCompletionsDomain(db, ctx);
}
