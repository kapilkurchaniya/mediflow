"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Pill, Stethoscope, X, CheckCircle2, Printer, ArrowRight } from "lucide-react";
import { defaultsForDosageForm } from "@/lib/packaging";
import { useKeyScope } from "@/lib/keyboard/KeyboardProvider";
import {
  CompleteMedicineForm,
  type ProvisionalMedicineCompletionItem,
} from "./CompleteMedicineForm";
import {
  CompleteDoctorForm,
  type ProvisionalDoctorCompletionItem,
} from "./CompleteDoctorForm";

type EditingTarget =
  | { kind: "medicine"; item: ProvisionalMedicineCompletionItem }
  | { kind: "doctor"; item: ProvisionalDoctorCompletionItem }
  | null;

interface ProvisionalEntriesModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  medicines: ProvisionalMedicineCompletionItem[];
  doctors: ProvisionalDoctorCompletionItem[];
  canManageMedicines: boolean;
  canApprovePrescriptions: boolean;
  completeButtonLabel?: string;
  dismissLabel?: string;
  viewAllHref?: string;
  onPrintReceipt?: () => void;
  onCompletedMedicine?: (medicineId: string) => void;
  onCompletedDoctor?: (doctorId: string) => void;
  onClose: () => void;
}

export function ProvisionalEntriesModal({
  isOpen,
  title,
  subtitle,
  medicines,
  doctors,
  canManageMedicines,
  canApprovePrescriptions,
  completeButtonLabel = "Complete now",
  dismissLabel = "Not now",
  viewAllHref,
  onPrintReceipt,
  onCompletedMedicine,
  onCompletedDoctor,
  onClose,
}: ProvisionalEntriesModalProps) {
  useKeyScope("modal", isOpen);

  const [editing, setEditing] = useState<EditingTarget>(null);
  const [completedMedIds, setCompletedMedIds] = useState<Set<string>>(() => new Set());
  const [completedDocIds, setCompletedDocIds] = useState<Set<string>>(() => new Set());
  const dismissBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    dismissBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (editing) {
          setEditing(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, editing, onClose]);

  if (!isOpen) return null;

  const remainingMedicines = medicines.filter((m) => !completedMedIds.has(m.id));
  const remainingDoctors = doctors.filter((d) => !completedDocIds.has(d.id));
  const allCompleted = remainingMedicines.length === 0 && remainingDoctors.length === 0;
  const hasAnyActionable =
    (remainingMedicines.length > 0 && canManageMedicines) ||
    (remainingDoctors.length > 0 && canApprovePrescriptions);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="provisional-entries-modal-title"
    >
      <div className="card w-full max-w-xl max-h-[90vh] flex flex-col shadow-pop overflow-hidden">
        <div className="px-4 py-3 border-b border-ink-150 bg-ink-50/70 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2 id="provisional-entries-modal-title" className="text-sm font-bold text-ink-950">
              {editing
                ? editing.kind === "medicine"
                  ? `Complete item: ${editing.item.name}`
                  : `Complete doctor: ${editing.item.name}`
                : title}
            </h2>
            {!editing && subtitle && (
              <p className="text-xs text-ink-600 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="btn btn-ghost btn-icon !h-7 !w-7 text-ink-500 hover:text-ink-900 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {editing?.kind === "medicine" ? (
            <CompleteMedicineForm
              initialData={editing.item}
              onSuccess={(id) => {
                setCompletedMedIds((prev) => new Set(prev).add(id));
                onCompletedMedicine?.(id);
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : editing?.kind === "doctor" ? (
            <CompleteDoctorForm
              initialData={editing.item}
              onSuccess={(id) => {
                setCompletedDocIds((prev) => new Set(prev).add(id));
                onCompletedDoctor?.(id);
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : allCompleted ? (
            <div className="py-6 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="text-sm font-semibold text-ink-900">All new entries are complete.</p>
            </div>
          ) : (
            <>
              {!hasAnyActionable && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                  Ask a manager to complete these details.
                </div>
              )}

              {remainingMedicines.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-ink-500 flex items-center gap-1.5">
                    <Pill className="w-3.5 h-3.5 text-brand-600" />
                    <span>New Items ({remainingMedicines.length})</span>
                  </div>
                  <div className="divide-y divide-ink-100 border border-ink-200 rounded-xl overflow-hidden bg-white">
                    {remainingMedicines.map((med) => (
                      <div key={med.id} className="px-3 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-xs text-ink-900 truncate">{med.name}</span>
                            <span className="badge !text-[10px] bg-amber-100 text-amber-800 border border-amber-300">
                              Incomplete
                            </span>
                          </div>
                          <div className="text-[11px] text-ink-500 font-mono mt-0.5">
                            {defaultsForDosageForm(med.dosageForm).label}
                            {med.packSize ? ` · ${med.packSize}` : ""}
                            {(med.owedQty ?? 0) > 0
                              ? ` · Owed: ${med.owedQty}`
                              : typeof med.soldQty === "number" && med.soldQty > 0
                                ? ` · Sold: ${med.soldQty}`
                                : ""}
                          </div>
                        </div>
                        {canManageMedicines ? (
                          <button
                            type="button"
                            onClick={() => setEditing({ kind: "medicine", item: med })}
                            className="btn btn-primary btn-xs shrink-0"
                          >
                            {completeButtonLabel}
                          </button>
                        ) : (
                          <span className="text-[11px] text-ink-500 shrink-0">
                            Ask a manager to complete these details.
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {remainingDoctors.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-ink-500 flex items-center gap-1.5">
                    <Stethoscope className="w-3.5 h-3.5 text-brand-600" />
                    <span>New Doctors ({remainingDoctors.length})</span>
                  </div>
                  <div className="divide-y divide-ink-100 border border-ink-200 rounded-xl overflow-hidden bg-white">
                    {remainingDoctors.map((doc) => (
                      <div key={doc.id} className="px-3 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-xs text-ink-900 truncate">
                              {doc.name}
                            </span>
                            <span className="badge !text-[10px] bg-amber-100 text-amber-800 border border-amber-300">
                              Incomplete
                            </span>
                          </div>
                          <div className="text-[11px] text-ink-500 font-mono mt-0.5">
                            Reg: {doc.regNo}
                            {doc.hospital ? ` · ${doc.hospital}` : ""}
                          </div>
                        </div>
                        {canApprovePrescriptions ? (
                          <button
                            type="button"
                            onClick={() => setEditing({ kind: "doctor", item: doc })}
                            className="btn btn-primary btn-xs shrink-0"
                          >
                            {completeButtonLabel}
                          </button>
                        ) : (
                          <span className="text-[11px] text-ink-500 shrink-0">
                            Ask a manager to complete these details.
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {!editing && (
          <div className="px-4 py-3 border-t border-ink-150 bg-ink-50/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              {onPrintReceipt && (
                <button
                  type="button"
                  onClick={onPrintReceipt}
                  className="btn btn-secondary btn-sm inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print receipt
                </button>
              )}
              {viewAllHref && (
                <Link
                  href={viewAllHref}
                  onClick={onClose}
                  className="btn btn-ghost btn-sm text-brand-700 inline-flex items-center gap-1"
                >
                  View all <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
            <button
              ref={dismissBtnRef}
              type="button"
              onClick={onClose}
              className="btn btn-secondary btn-sm ml-auto"
            >
              {allCompleted ? "Done" : hasAnyActionable ? dismissLabel : "Close"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
