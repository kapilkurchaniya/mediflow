"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pill, Stethoscope, CheckCircle2, X, Scale, AlertCircle } from "lucide-react";
import { PageHeader, EmptyState } from "@/app/components/ui";
import {
  CompleteDoctorForm,
  CompleteMedicineForm,
  type ProvisionalDoctorCompletionItem,
  type ProvisionalMedicineCompletionItem,
} from "@/app/components/provisional";
import { writeOffProvisionalOwedStock } from "@/app/actions/provisional-masters";
import { actionError } from "@/lib/action-result";
import { defaultsForDosageForm } from "@/lib/packaging";
import { formatOwedQtySummary } from "@/lib/provisional-ui";
import type { OwedProvisionalMedicine } from "@/server/domain/provisional";
import { useKeyScope } from "@/lib/keyboard/KeyboardProvider";

interface PendingDetailsClientProps {
  initialMedicines: ProvisionalMedicineCompletionItem[];
  initialOwedMedicines: OwedProvisionalMedicine[];
  initialDoctors: ProvisionalDoctorCompletionItem[];
  manufacturers: Array<{ id: string; name: string }>;
  canManageMedicines: boolean;
  canApprovePrescriptions: boolean;
}

type ActiveTarget =
  | { kind: "medicine"; item: ProvisionalMedicineCompletionItem }
  | { kind: "doctor"; item: ProvisionalDoctorCompletionItem }
  | null;

export function PendingDetailsClient({
  initialMedicines,
  initialOwedMedicines,
  initialDoctors,
  manufacturers,
  canManageMedicines,
  canApprovePrescriptions,
}: PendingDetailsClientProps) {
  const router = useRouter();
  const [medicines, setMedicines] = useState(initialMedicines);
  const [owedMedicines, setOwedMedicines] = useState(initialOwedMedicines);
  const [doctors, setDoctors] = useState(initialDoctors);
  const [active, setActive] = useState<ActiveTarget>(null);
  const [writingOffId, setWritingOffId] = useState<string | null>(null);
  const [writeOffError, setWriteOffError] = useState<string | null>(null);

  useKeyScope("modal", Boolean(active));

  const totalPending = medicines.length + doctors.length + owedMedicines.length;

  const handleWriteOff = async (medicineId: string) => {
    setWritingOffId(medicineId);
    setWriteOffError(null);
    try {
      const res = await writeOffProvisionalOwedStock({ medicineId });
      const err = actionError(res);
      if (err) {
        setWriteOffError(err);
        return;
      }
      setOwedMedicines((prev) => prev.filter((m) => m.id !== medicineId));
      setMedicines((prev) => prev.map((m) => (m.id === medicineId ? { ...m, owedQty: 0 } : m)));
      router.refresh();
    } catch (e: unknown) {
      setWriteOffError(e instanceof Error ? e.message : "Failed to write off owed stock.");
    } finally {
      setWritingOffId(null);
    }
  };

  return (
    <div className="page space-y-6">
      <PageHeader
        title="Pending item & doctor details"
        description="Items and doctors added during POS billing that require master details or stock reconciliation."
      />

      {writeOffError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{writeOffError}</span>
        </div>
      )}

      {totalPending === 0 ? (
        <div className="card p-8">
          <EmptyState
            icon={CheckCircle2}
            title="All caught up"
            description="There are no provisional items, doctors, or owed stock entries waiting."
          />
        </div>
      ) : (
        <div className="space-y-6">
          {canManageMedicines && (
            <section className="card overflow-hidden">
              <div className="px-4 py-3 border-b border-ink-150 bg-ink-50/60 flex items-center justify-between">
                <h2 className="text-sm font-bold text-ink-900 flex items-center gap-2">
                  <Pill className="w-4 h-4 text-brand-600" />
                  Incomplete Items ({medicines.length})
                </h2>
              </div>
              {medicines.length === 0 ? (
                <p className="p-4 text-xs text-ink-500">No incomplete items pending.</p>
              ) : (
                <div className="divide-y divide-ink-100">
                  {medicines.map((med) => (
                    <div key={med.id} className="px-4 py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-ink-950">{med.name}</span>
                          <span className="badge !text-[10px] bg-amber-100 text-amber-800 border border-amber-300">
                            Incomplete
                          </span>
                          {(med.owedQty ?? 0) > 0 && (
                            <span className="badge !text-[10px] bg-sky-100 text-sky-800 border border-sky-300 font-mono">
                              Owed {med.owedQty}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-ink-500 font-mono mt-0.5">
                          Form: {defaultsForDosageForm(med.dosageForm).label}
                          {med.packSize ? ` · ${med.packSize}` : ""}
                          {typeof med.soldQty === "number" ? ` · Sold: ${med.soldQty}` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActive({ kind: "medicine", item: med })}
                        className="btn btn-primary btn-sm shrink-0"
                      >
                        Complete details
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {canManageMedicines && (
            <section className="card overflow-hidden">
              <div className="px-4 py-3 border-b border-ink-150 bg-ink-50/60 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-ink-900 flex items-center gap-2">
                    <Scale className="w-4 h-4 text-sky-600" />
                    Sold before stock was entered ({owedMedicines.length})
                  </h2>
                  <p className="text-[11px] text-ink-500 mt-0.5">
                    These units will automatically be deducted the next time real stock is received in this store unless written off.
                  </p>
                </div>
              </div>
              {owedMedicines.length === 0 ? (
                <p className="p-4 text-xs text-ink-500">No items owe stock from pre-entry POS bills in this store.</p>
              ) : (
                <div className="divide-y divide-ink-100">
                  {owedMedicines.map((med) => (
                    <div key={med.id} className="px-4 py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-ink-950">{med.name}</span>
                          <span className="badge !text-[10px] bg-sky-100 text-sky-800 border border-sky-300 font-mono">
                            Owed {med.owedQty}
                          </span>
                          {med.needsCompletion && (
                            <span className="badge !text-[10px] bg-amber-100 text-amber-800 border border-amber-300">
                              Incomplete
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-ink-600 font-mono mt-0.5">
                          {formatOwedQtySummary(med.owedQty, med.unitsPerPack, med.packUnit, med.looseUnit)}
                          {med.packSize ? ` · ${med.packSize}` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={writingOffId === med.id}
                        onClick={() => handleWriteOff(med.id)}
                        className="btn btn-secondary btn-sm shrink-0"
                      >
                        {writingOffId === med.id ? "Writing off…" : "Don't deduct (write off)"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {canApprovePrescriptions && (
            <section className="card overflow-hidden">
              <div className="px-4 py-3 border-b border-ink-150 bg-ink-50/60 flex items-center justify-between">
                <h2 className="text-sm font-bold text-ink-900 flex items-center gap-2">
                  <Stethoscope className="w-4 h-4 text-brand-600" />
                  Incomplete Doctors ({doctors.length})
                </h2>
              </div>
              {doctors.length === 0 ? (
                <p className="p-4 text-xs text-ink-500">No incomplete doctors pending.</p>
              ) : (
                <div className="divide-y divide-ink-100">
                  {doctors.map((doc) => (
                    <div key={doc.id} className="px-4 py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-ink-950">{doc.name}</span>
                          <span className="badge !text-[10px] bg-amber-100 text-amber-800 border border-amber-300">
                            Incomplete
                          </span>
                        </div>
                        <div className="text-xs text-ink-500 font-mono mt-0.5">
                          Reg No: {doc.regNo}
                          {doc.hospital ? ` · ${doc.hospital}` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActive({ kind: "doctor", item: doc })}
                        className="btn btn-primary btn-sm shrink-0"
                      >
                        Complete details
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {active && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pending-complete-dialog-title"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setActive(null);
            }
          }}
        >
          <div className="card w-full max-w-xl max-h-[90vh] flex flex-col shadow-pop overflow-hidden">
            <div className="px-4 py-3 border-b border-ink-150 bg-ink-50/70 flex items-center justify-between">
              <h3 id="pending-complete-dialog-title" className="text-sm font-bold text-ink-950">
                {active.kind === "medicine"
                  ? `Complete item: ${active.item.name}`
                  : `Complete doctor: ${active.item.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setActive(null)}
                aria-label="Close modal"
                className="btn btn-ghost btn-icon !h-7 !w-7"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {active.kind === "medicine" ? (
                <CompleteMedicineForm
                  initialData={active.item}
                  manufacturers={manufacturers}
                  onSuccess={(id, result) => {
                    setMedicines((prev) => prev.filter((m) => m.id !== id));
                    if ((result?.writtenOffQty ?? 0) > 0) {
                      setOwedMedicines((prev) => prev.filter((m) => m.id !== id));
                    } else {
                      setOwedMedicines((prev) =>
                        prev.map((m) => (m.id === id ? { ...m, needsCompletion: false } : m)),
                      );
                    }
                    setActive(null);
                    router.refresh();
                  }}
                  onCancel={() => setActive(null)}
                />
              ) : (
                <CompleteDoctorForm
                  initialData={active.item}
                  onSuccess={(id) => {
                    setDoctors((prev) => prev.filter((d) => d.id !== id));
                    setActive(null);
                    router.refresh();
                  }}
                  onCancel={() => setActive(null)}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
