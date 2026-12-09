"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Check, AlertCircle } from "lucide-react";
import { completeProvisionalMedicine } from "@/app/actions/provisional-masters";
import { actionError } from "@/lib/action-result";
import { fromPaise } from "@/lib/money";
import { GST_RATES_BP, DEFAULT_GST_RATE_BP } from "@/lib/regulatory";
import { SCHEDULE_OPTIONS } from "@/lib/schedule";
import {
  PACK_UNIT_OPTIONS,
  defaultLooseUnitForPack,
  validateMedicineCompletionFields,
  type ProvisionalScheduleValue,
} from "@/lib/provisional-ui";

export interface ProvisionalMedicineCompletionItem {
  id: string;
  name: string;
  genericName?: string | null;
  composition?: string | null;
  strength?: string | null;
  manufacturerId?: string | null;
  hsn?: string | null;
  barcode?: string | null;
  packUnit?: string | null;
  looseUnit?: string | null;
  unitsPerPack?: number | null;
  gstRateBp?: number | null;
  schedule?: string | null;
  rxRequired?: boolean | null;
  mrp?: number | null;
  salePrice?: number | null;
  purchasePrice?: number | null;
  reorderLevel?: number | null;
  soldQty?: number;
  batch?: {
    id: string;
    batchNo: string;
    expiryDate: string;
  } | null;
}

interface CompleteMedicineFormProps {
  initialData: ProvisionalMedicineCompletionItem;
  manufacturers?: Array<{ id: string; name: string }>;
  onSuccess: (medicineId: string) => void;
  onCancel?: () => void;
}

function normalizeScheduleValue(raw?: string | null): ProvisionalScheduleValue {
  if (raw === "G" || raw === "H" || raw === "H1" || raw === "X" || raw === "narcotic") return raw;
  return "none";
}

function formatPaiseInput(paise?: number | null): string {
  if (paise === null || paise === undefined || paise <= 0) return "";
  return String(fromPaise(paise));
}

export function CompleteMedicineForm({
  initialData,
  manufacturers,
  onSuccess,
  onCancel,
}: CompleteMedicineFormProps) {
  const idPrefix = `med-complete-${initialData.id}`;
  const initPack = initialData.packUnit?.trim().toLowerCase() || "strip";
  const initSched = normalizeScheduleValue(initialData.schedule);
  const initBatchNo = initialData.batch?.batchNo ?? "";
  const prefillBatchNo = initBatchNo.startsWith("NEW-") ? "" : initBatchNo;

  const [name, setName] = useState(initialData.name);
  const [genericName, setGenericName] = useState(initialData.genericName ?? "");
  const [composition, setComposition] = useState(initialData.composition ?? "");
  const [strength, setStrength] = useState(initialData.strength ?? "");
  const [manufacturerId, setManufacturerId] = useState(initialData.manufacturerId ?? "");
  const [hsn, setHsn] = useState(initialData.hsn ?? "");
  const [barcode, setBarcode] = useState(initialData.barcode ?? "");
  const [packUnit, setPackUnit] = useState(initPack);
  const [looseUnit, setLooseUnit] = useState(
    initialData.looseUnit?.trim().toLowerCase() || defaultLooseUnitForPack(initPack),
  );
  const [unitsPerPack, setUnitsPerPack] = useState(String(initialData.unitsPerPack ?? 1));
  const [gstRateBp, setGstRateBp] = useState<number>(initialData.gstRateBp ?? DEFAULT_GST_RATE_BP);
  const [schedule, setSchedule] = useState<ProvisionalScheduleValue>(initSched);
  const [rxRequired, setRxRequired] = useState(
    initSched !== "none" ? true : Boolean(initialData.rxRequired),
  );
  const [mrpRupees, setMrpRupees] = useState(
    formatPaiseInput(initialData.mrp ?? initialData.salePrice),
  );
  const [salePriceRupees, setSalePriceRupees] = useState(formatPaiseInput(initialData.salePrice));
  const [purchasePriceRupees, setPurchasePriceRupees] = useState(
    formatPaiseInput(initialData.purchasePrice),
  );
  const [reorderLevel, setReorderLevel] = useState(String(initialData.reorderLevel ?? 10));
  const [batchNo, setBatchNo] = useState(prefillBatchNo);
  const [expiryDate, setExpiryDate] = useState(initialData.batch?.expiryDate ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validated = validateMedicineCompletionFields({
      name,
      genericName,
      composition,
      strength,
      manufacturerId,
      hsn,
      barcode,
      packUnit,
      looseUnit,
      unitsPerPack,
      gstRateBp,
      schedule,
      rxRequired,
      mrpRupees,
      salePriceRupees,
      purchasePriceRupees,
      reorderLevel,
      batchNo,
      expiryDate,
    });

    if (!validated.ok) {
      setError(validated.error);
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const res = await completeProvisionalMedicine({
        medicineId: initialData.id,
        batchId: initialData.batch?.id ?? null,
        ...validated.data,
      });
      const err = actionError(res);
      if (err) {
        setError(err);
        return;
      }
      onSuccess(initialData.id);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to complete medicine details.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 text-xs">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="sm:col-span-2">
          <label htmlFor={`${idPrefix}-name`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Medicine Name *
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="input !py-1.5 text-xs"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-generic`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Generic / Salt Name
          </label>
          <input
            id={`${idPrefix}-generic`}
            type="text"
            value={genericName}
            onChange={(e) => setGenericName(e.target.value)}
            placeholder="e.g. Paracetamol"
            className="input !py-1.5 text-xs"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-strength`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Strength
          </label>
          <input
            id={`${idPrefix}-strength`}
            type="text"
            value={strength}
            onChange={(e) => setStrength(e.target.value)}
            placeholder="e.g. 650 mg"
            className="input !py-1.5 text-xs"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor={`${idPrefix}-comp`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Composition
          </label>
          <input
            id={`${idPrefix}-comp`}
            type="text"
            value={composition}
            onChange={(e) => setComposition(e.target.value)}
            placeholder="Optional composition details"
            className="input !py-1.5 text-xs"
          />
        </div>

        {manufacturers && manufacturers.length > 0 && (
          <div className="sm:col-span-2">
            <label htmlFor={`${idPrefix}-mfg`} className="block text-[11px] font-semibold text-ink-700 mb-1">
              Manufacturer
            </label>
            <select
              id={`${idPrefix}-mfg`}
              value={manufacturerId}
              onChange={(e) => setManufacturerId(e.target.value)}
              className="select !py-1.5 text-xs"
            >
              <option value="">— Optional —</option>
              {manufacturers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor={`${idPrefix}-hsn`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            HSN Code (4–8 digits) *
          </label>
          <input
            id={`${idPrefix}-hsn`}
            type="text"
            required
            inputMode="numeric"
            pattern="\d{4,8}"
            value={hsn}
            onChange={(e) => setHsn(e.target.value)}
            placeholder="30049099"
            className="input !py-1.5 text-xs font-mono"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-barcode`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Barcode
          </label>
          <input
            id={`${idPrefix}-barcode`}
            type="text"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            placeholder="Optional EAN/GTIN"
            className="input !py-1.5 text-xs font-mono"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-pack-unit`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Pack Unit *
          </label>
          <select
            id={`${idPrefix}-pack-unit`}
            value={packUnit}
            onChange={(e) => {
              const next = e.target.value;
              setPackUnit(next);
              setLooseUnit(defaultLooseUnitForPack(next));
            }}
            className="select !py-1.5 text-xs"
          >
            {PACK_UNIT_OPTIONS.map((u) => (
              <option key={u} value={u}>
                {u.charAt(0).toUpperCase() + u.slice(1)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-upp`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Units / Pack *
          </label>
          <input
            id={`${idPrefix}-upp`}
            type="number"
            min={1}
            step={1}
            required
            value={unitsPerPack}
            onChange={(e) => setUnitsPerPack(e.target.value)}
            className="input !py-1.5 text-xs font-mono"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-gst`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            GST Rate *
          </label>
          <select
            id={`${idPrefix}-gst`}
            value={gstRateBp}
            onChange={(e) => setGstRateBp(Number(e.target.value))}
            className="select !py-1.5 text-xs font-mono"
          >
            {GST_RATES_BP.map((bp) => (
              <option key={bp} value={bp}>
                {bp / 100}%
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-schedule`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Drug Schedule *
          </label>
          <select
            id={`${idPrefix}-schedule`}
            value={schedule}
            onChange={(e) => {
              const next = e.target.value as ProvisionalScheduleValue;
              setSchedule(next);
              if (next !== "none") setRxRequired(true);
            }}
            className="select !py-1.5 text-xs"
          >
            {SCHEDULE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2 flex items-center gap-2">
          <input
            id={`${idPrefix}-rx`}
            type="checkbox"
            checked={schedule !== "none" ? true : rxRequired}
            disabled={schedule !== "none"}
            onChange={(e) => setRxRequired(e.target.checked)}
            className="checkbox"
          />
          <label htmlFor={`${idPrefix}-rx`} className="text-[11px] font-medium text-ink-700">
            Prescription (Rx) required
          </label>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-mrp`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            MRP per Pack (₹) *
          </label>
          <input
            id={`${idPrefix}-mrp`}
            type="number"
            min="0.01"
            step="0.01"
            required
            value={mrpRupees}
            onChange={(e) => setMrpRupees(e.target.value)}
            className="input !py-1.5 text-xs font-mono"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-sale`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Selling Price / Pack (₹) *
          </label>
          <input
            id={`${idPrefix}-sale`}
            type="number"
            min="0.01"
            step="0.01"
            required
            value={salePriceRupees}
            onChange={(e) => setSalePriceRupees(e.target.value)}
            className="input !py-1.5 text-xs font-mono"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-purchase`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Purchase Price / Pack (₹)
          </label>
          <input
            id={`${idPrefix}-purchase`}
            type="number"
            min="0"
            step="0.01"
            value={purchasePriceRupees}
            onChange={(e) => setPurchasePriceRupees(e.target.value)}
            placeholder="Optional"
            className="input !py-1.5 text-xs font-mono"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-reorder`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Reorder Level
          </label>
          <input
            id={`${idPrefix}-reorder`}
            type="number"
            min="0"
            step="1"
            value={reorderLevel}
            onChange={(e) => setReorderLevel(e.target.value)}
            className="input !py-1.5 text-xs font-mono"
          />
        </div>

        <div className="sm:col-span-2 pt-2 border-t border-ink-150">
          <div className="text-[11px] font-bold text-ink-800 mb-2">
            Provisional Batch Details
            {initialData.batch?.batchNo && (
              <span className="ml-1.5 font-mono font-normal text-ink-500">
                (Current: {initialData.batch.batchNo})
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor={`${idPrefix}-batch-no`} className="block text-[11px] font-semibold text-ink-700 mb-1">
                Real Batch Number *
              </label>
              <input
                id={`${idPrefix}-batch-no`}
                type="text"
                required
                value={batchNo}
                onChange={(e) => setBatchNo(e.target.value)}
                placeholder="e.g. DL650A"
                className="input !py-1.5 text-xs font-mono uppercase"
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-expiry`} className="block text-[11px] font-semibold text-ink-700 mb-1">
                Expiry Date *
              </label>
              <input
                id={`${idPrefix}-expiry`}
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="input !py-1.5 text-xs font-mono"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-ink-100">
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn btn-secondary btn-sm">
            Cancel
          </button>
        )}
        <button type="submit" disabled={isSaving} className="btn btn-primary btn-sm inline-flex items-center gap-1.5">
          {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          {isSaving ? "Saving…" : "Save & Mark Complete"}
        </button>
      </div>
    </form>
  );
}
