import { forbidden } from "next/navigation";
import { can, getAuthCtx } from "@/server/rbac";
import { getPendingCompletions } from "@/app/actions/provisional-masters";
import { getManufacturers } from "@/app/actions/inventory";
import { PendingDetailsClient } from "./PendingDetailsClient";

export const metadata = { title: "Pending item & doctor details" };

export default async function PendingDetailsPage() {
  const ctx = await getAuthCtx();
  const canManageMedicines = can(ctx, "medicine.manage");
  const canApprovePrescriptions = can(ctx, "prescription.approve");

  if (!canManageMedicines && !canApprovePrescriptions) {
    forbidden();
  }

  const [pending, manufacturers] = await Promise.all([
    getPendingCompletions(),
    canManageMedicines ? getManufacturers() : Promise.resolve([]),
  ]);

  return (
    <PendingDetailsClient
      initialMedicines={pending.medicines}
      initialOwedMedicines={pending.owedMedicines}
      initialDoctors={pending.doctors}
      manufacturers={manufacturers.map((m) => ({ id: m.id, name: m.name }))}
      canManageMedicines={canManageMedicines}
      canApprovePrescriptions={canApprovePrescriptions}
    />
  );
}
