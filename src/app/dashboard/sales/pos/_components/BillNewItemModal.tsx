"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Pill, X, Loader2, AlertCircle } from "lucide-react";
import { createProvisionalPosItem } from "@/app/actions/provisional-masters";
import { actionError } from "@/lib/action-result";
import { DEFAULT_GST_RATE_BP, GST_RATES_BP } from "@/lib/regulatory";
import { SCHEDULE_OPTIONS } from "@/lib/schedule";
import { DOSAGE_FORM_OPTIONS, defaultsForDosageForm, type DosageForm } from "@/lib/packaging";
import { useKeyScope } from "@/lib/keyboard/KeyboardProvider";
import {
  validateNewPosItemFields,
  type ProvisionalScheduleValue,
} from "@/lib/provisional-ui";
import { clearPosSearchCache, type SearchResult } from "../_data/posData";

interface BillNewItemModalProps {
  isOpen: boolean;
  initialName: string;
  onItemCreated: (item: SearchResult) => void;
  onClose: () => void;
}

export function BillNewItemModal({
  isOpen,
  initialName,
  onItemCreated,
  onClose,
}: BillNewItemModalProps) {
  if (!isOpen) return null;
  return (
    <BillNewItemModalContent
      key={initialName}
      initialName={initialName}
      onItemCreated={onItemCreated}
      onClose={onClose}
    />
  );
}

function BillNewItemModalContent({
  initialName,
  onItemCreated,
  onClose,
}: {
  initialName: string;
  onItemCreated: (item: SearchResult) => void;
  onClose: () => void;
}) {
  useKeyScope("modal", true);

  const [name, setName] = useState(initialName);
  const [dosageForm, setDosageForm] = useState<DosageForm>("tablet");
  const [packSize, setPackSize] = useState("");
  const [unitsPerPack, setUnitsPerPack] = useState("10");
  const [salePriceRupees, setSalePriceRupees] = useState("");
  const [mrpRupees, setMrpRupees] = useState("");
  const [gstRateBp, setGstRateBp] = useState<number>(DEFAULT_GST_RATE_BP);
  const [schedule, setSchedule] = useState<ProvisionalScheduleValue>("none");
  const [purchasePriceRupees, setPurchasePriceRupees] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formDefaults = defaultsForDosageForm(dosageForm);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleFormChange = (nextForm: DosageForm) => {
    setDosageForm(nextForm);
    const nextDefaults = defaultsForDosageForm(nextForm);
    setUnitsPerPack(String(nextDefaults.defaultUnitsPerPack));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validated = validateNewPosItemFields({
      name,
      dosageForm,
      packSize,
      unitsPerPack,
      salePriceRupees,
      mrpRupees,
      gstRateBp,
      schedule,
      purchasePriceRupees,
    });

    if (!validated.ok) {
      setError(validated.error);
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const res = await createProvisionalPosItem(validated.data);
      const err = actionError(res);
      if (err) {
        setError(err);
        return;
      }
      if (!res?.data) {
        setError("Failed to create item.");
        return;
      }
      clearPosSearchCache();
      onItemCreated(res.data as unknown as SearchResult);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to add new item.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-ink-950/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-new-item-title"
    >
      <div className="card w-full max-w-md p-4 shadow-pop space-y-3">
        <div className="flex items-center justify-between border-b border-ink-100 pb-2">
          <div>
            <h3 id="bill-new-item-title" className="font-bold text-sm text-ink-900 flex items-center gap-1.5">
              <Pill className="w-4 h-4 text-brand-600" /> Bill a new item
            </h3>
            <p className="text-[11px] text-ink-500 mt-0.5">
              Bill immediately and complete HSN and master details later.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="btn btn-ghost btn-icon !h-6 !w-6"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 text-rose-700 text-xs p-2 rounded-lg flex items-start gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-2.5 text-xs">
          <div>
            <label htmlFor="prov-item-name" className="text-[11px] font-semibold text-ink-600">
              Item Name *
            </label>
            <input
              id="prov-item-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Dolo 650"
              className="input !py-1.5 text-xs mt-0.5"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="prov-item-form" className="text-[11px] font-semibold text-ink-600">
                Form *
              </label>
              <select
                id="prov-item-form"
                required
                value={dosageForm}
                onChange={(e) => handleFormChange(e.target.value as DosageForm)}
                className="select !py-1.5 text-xs mt-0.5"
              >
                {DOSAGE_FORM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {formDefaults.editableUnitsPerPack ? (
              <div>
                <label htmlFor="prov-item-upp" className="text-[11px] font-semibold text-ink-600">
                  {formDefaults.unitsPerPackLabel} *
                </label>
                <input
                  id="prov-item-upp"
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={unitsPerPack}
                  onChange={(e) => setUnitsPerPack(e.target.value)}
                  className="input !py-1.5 text-xs font-mono mt-0.5"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="prov-item-pack-size" className="text-[11px] font-semibold text-ink-600">
                  Pack size (optional)
                </label>
                <input
                  id="prov-item-pack-size"
                  type="text"
                  value={packSize}
                  onChange={(e) => setPackSize(e.target.value)}
                  placeholder={formDefaults.packSizePlaceholder}
                  className="input !py-1.5 text-xs mt-0.5"
                />
              </div>
            )}
          </div>

          {formDefaults.editableUnitsPerPack && (
            <div>
              <label htmlFor="prov-item-pack-size" className="text-[11px] font-semibold text-ink-600">
                Pack size (optional)
              </label>
              <input
                id="prov-item-pack-size"
                type="text"
                value={packSize}
                onChange={(e) => setPackSize(e.target.value)}
                placeholder={formDefaults.packSizePlaceholder}
                className="input !py-1.5 text-xs mt-0.5"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="prov-item-sale" className="text-[11px] font-semibold text-ink-600">
                Selling price per {formDefaults.packUnit} (₹) *
              </label>
              <input
                id="prov-item-sale"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={salePriceRupees}
                onChange={(e) => setSalePriceRupees(e.target.value)}
                placeholder="e.g. 32.50"
                className="input !py-1.5 text-xs font-mono mt-0.5"
              />
            </div>
            <div>
              <label htmlFor="prov-item-mrp" className="text-[11px] font-semibold text-ink-600">
                MRP per {formDefaults.packUnit} (₹)
              </label>
              <input
                id="prov-item-mrp"
                type="number"
                min="0.01"
                step="0.01"
                value={mrpRupees}
                onChange={(e) => setMrpRupees(e.target.value)}
                placeholder="Defaults to selling price"
                className="input !py-1.5 text-xs font-mono mt-0.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="prov-item-gst" className="text-[11px] font-semibold text-ink-600">
                GST Rate
              </label>
              <select
                id="prov-item-gst"
                value={gstRateBp}
                onChange={(e) => setGstRateBp(Number(e.target.value))}
                className="select !py-1.5 text-xs font-mono mt-0.5"
              >
                {GST_RATES_BP.map((bp) => (
                  <option key={bp} value={bp}>
                    {bp / 100}%
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="prov-item-schedule" className="text-[11px] font-semibold text-ink-600">
                Schedule
              </label>
              <select
                id="prov-item-schedule"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value as ProvisionalScheduleValue)}
                className="select !py-1.5 text-xs mt-0.5"
              >
                {SCHEDULE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="prov-item-purchase" className="text-[11px] font-semibold text-ink-600">
              Purchase cost per {formDefaults.packUnit} (₹, optional)
            </label>
            <input
              id="prov-item-purchase"
              type="number"
              min="0"
              step="0.01"
              value={purchasePriceRupees}
              onChange={(e) => setPurchasePriceRupees(e.target.value)}
              placeholder="Optional"
              className="input !py-1.5 text-xs font-mono mt-0.5"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-ink-100">
            <button type="button" onClick={onClose} className="btn btn-secondary btn-sm">
              Cancel
            </button>
            <button type="submit" disabled={isSaving} className="btn btn-primary btn-sm">
              {isSaving ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
              Add &amp; Bill Item
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
