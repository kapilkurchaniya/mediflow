"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { addOpeningStock } from "@/app/actions/stock";
import { getMedicinesForPicker, getTenantSaltSuggestions } from "@/app/actions/inventory";
import { AlertCircle, Check, Info } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader, FormSection, Field } from "@/app/components/ui";
import { QuickCreateMedicineModal } from "@/app/components/QuickCreateMedicineModal";
import { CompositionPicker } from "@/app/components/CompositionPicker";
import { MedicineSupplierHistoryPanel } from "@/app/components/MedicineSupplierHistoryPanel";

interface RawMedicine {
  id?: string;
  genericName?: string | null;
  unit?: string | null;
  packSize?: string | null;
  unitsPerPack?: number;
  packUnit?: string | null;
  looseUnit?: string | null;
  purchasePrice?: number | null;
  mrp?: number;
  salePrice?: number | null;
}

export default function NewBatchPage() {
  const [medicines, setMedicines] = useState<{ id: string; name: string; raw: RawMedicine }[]>([]);
  const [selectedMedicineId, setSelectedMedicineId] = useState("");
  const [selectedMedicine, setSelectedMedicine] = useState<RawMedicine | null>(null);
  const [medSearch, setMedSearch] = useState("");
  const [isAddMedOpen, setIsAddMedOpen] = useState(false);
  const [packCount, setPackCount] = useState("");
  const [looseCount, setLooseCount] = useState("");
  const [openingGenericName, setOpeningGenericName] = useState("");
  const [extraSalts, setExtraSalts] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      getMedicinesForPicker().then((data) => {
        setMedicines(data.map((m) => ({ id: m.id, name: m.name, raw: m })));
      }),
      getTenantSaltSuggestions().then(setExtraSalts).catch(() => {}),
    ]).catch((err: unknown) => {
      setLoadError(err instanceof Error ? err.message : "Failed to load medicines list.");
    });
  }, []);

  const [state, formAction, isPending] = useActionState(async (prevState: { error?: string; success?: boolean } | null, formData: FormData) => {
    const res = await addOpeningStock(formData);
    if (res.success) {
      redirect("/dashboard/inventory/batches");
    }
    return res;
  }, null);

  const filteredMedicines = useMemo(() => {
    const q = medSearch.trim().toLowerCase();
    const matched = q
      ? medicines.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            (m.raw.genericName ?? "").toLowerCase().includes(q),
        )
      : medicines;
    const capped = matched.slice(0, 200);
    if (selectedMedicineId && !capped.some((m) => m.id === selectedMedicineId)) {
      const sel = medicines.find((m) => m.id === selectedMedicineId);
      if (sel) return [sel, ...capped];
    }
    return capped;
  }, [medicines, medSearch, selectedMedicineId]);

  const selectedMedicineName = useMemo(
    () => medicines.find((m) => m.id === selectedMedicineId)?.name,
    [medicines, selectedMedicineId],
  );

  const handleMedicineChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    setSelectedMedicineId(id);
    const found = medicines.find((m) => m.id === id);
    setSelectedMedicine(found ? found.raw : null);
    setOpeningGenericName(found ? found.raw.genericName ?? "" : "");
    setPackCount("");
    setLooseCount("");
  };

  return (
    <div className="page mx-auto max-w-5xl space-y-6">
      <PageHeader
        backHref="/dashboard/inventory/batches"
        title="Opening stock"
        description="Record stock already on your shelves into a batch."
      />

      <form action={formAction} className="card">
        <div className="card-body !p-6 lg:!p-8">
          {(state?.error || loadError) && (
            <div className="alert-error mb-6">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              {state?.error || loadError}
            </div>
          )}

          <FormSection title="Item" description="Choose the item from your item master.">
            <Field label="Item" required className="sm:col-span-2" htmlFor="medicineId">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] text-ink-500">Missing an item? Add it inline without losing batch fields.</span>
                <button
                  type="button"
                  onClick={() => setIsAddMedOpen(true)}
                  className="text-[11px] font-semibold text-brand-600 hover:text-brand-800 hover:underline"
                >
                  + New Medicine
                </button>
              </div>
              <input
                type="text"
                value={medSearch}
                onChange={(e) => setMedSearch(e.target.value)}
                placeholder="Filter item list by name or generic..."
                className="input input-sm mb-2 text-xs"
              />
              <select
                id="medicineId"
                name="medicineId"
                required
                value={selectedMedicineId}
                onChange={handleMedicineChange}
                className="input"
              >
                <option value="">Select an item…</option>
                {filteredMedicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
            {selectedMedicine && (
              <>
                <div className="sm:col-span-2 flex items-start gap-2.5 rounded-lg border border-sky-200/70 bg-sky-50 px-3.5 py-2.5 text-[12.5px] text-sky-800">
                  <Info className="h-4 w-4 mt-px shrink-0" />
                  <span>
                    {openingGenericName || "No composition"} · <span className="capitalize">{selectedMedicine.unit}</span>
                    {selectedMedicine.packSize ? ` · ${selectedMedicine.packSize}` : ""}. Prices below are pre-filled from the item master.
                  </span>
                </div>
                <Field label="Salt Composition (Optional)" className="sm:col-span-2" htmlFor="openingGenericName">
                  <CompositionPicker
                    id="openingGenericName"
                    name="genericName"
                    value={openingGenericName}
                    onChange={setOpeningGenericName}
                    medicineName={selectedMedicineName}
                    extraSalts={extraSalts}
                    helperText="Updates the item master composition across all batches."
                  />
                </Field>
              </>
            )}
            {selectedMedicineId && (
              <div className="sm:col-span-2">
                <MedicineSupplierHistoryPanel medicineId={selectedMedicineId} />
              </div>
            )}
          </FormSection>

          <FormSection title="Batch" description="As printed on the strip or carton.">
            <Field label="Batch number" required htmlFor="batchNo">
              <input id="batchNo" name="batchNo" required className="input font-mono uppercase" placeholder="BT-99382" />
            </Field>
            <Field label="Expiry date" required htmlFor="expiryDate">
              <input id="expiryDate" type="date" name="expiryDate" required className="input num" />
            </Field>
            {(selectedMedicine?.unitsPerPack ?? 1) > 1 ? (
              <>
                <input
                  type="hidden"
                  name="qty"
                  value={
                    (parseInt(packCount || "0", 10) || 0) * (selectedMedicine?.unitsPerPack ?? 1) +
                    (parseInt(looseCount || "0", 10) || 0)
                  }
                />
                <Field
                  label={`Quantity (${selectedMedicine?.packUnit || "strip"}s + ${selectedMedicine?.looseUnit || "tablet"}s)`}
                  required
                  htmlFor="packCount"
                  hint={`1 ${selectedMedicine?.packUnit || "strip"} = ${selectedMedicine?.unitsPerPack} ${selectedMedicine?.looseUnit || "tablet"}s`}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      id="packCount"
                      type="number"
                      min="0"
                      value={packCount}
                      onChange={(e) => setPackCount(e.target.value)}
                      className="input num"
                      placeholder={`${selectedMedicine?.packUnit || "Strips"}`}
                    />
                    <input
                      type="number"
                      min="0"
                      value={looseCount}
                      onChange={(e) => setLooseCount(e.target.value)}
                      className="input num"
                      placeholder={`Loose ${selectedMedicine?.looseUnit || "tabs"}`}
                    />
                  </div>
                </Field>
              </>
            ) : (
              <Field label="Quantity (units)" required htmlFor="qty">
                <input id="qty" type="number" name="qty" required min="1" className="input num" placeholder="100" />
              </Field>
            )}
          </FormSection>

          <FormSection title="Pricing (per unit)" description="Used for stock valuation and default billing rate.">
            <Field label="Purchase rate (PTR)" htmlFor="purchaseRate" hint="Defaults to 80% of MRP if left blank.">
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 text-[13px]">₹</span>
                <input
                  id="purchaseRate"
                  key={`purchase-${selectedMedicine?.id ?? "none"}`}
                  type="number"
                  name="purchaseRate"
                  step="0.01"
                  min="0"
                  defaultValue={
                    selectedMedicine
                      ? (() => {
                          const upp = Math.max(1, selectedMedicine.unitsPerPack || 1);
                          if (selectedMedicine.purchasePrice) {
                            return (selectedMedicine.purchasePrice / upp / 100).toFixed(2);
                          }
                          if (selectedMedicine.mrp) {
                            return ((selectedMedicine.mrp * 0.8) / upp / 100).toFixed(2);
                          }
                          return "";
                        })()
                      : ""
                  }
                  className="input pl-7 num"
                  placeholder="0.00"
                />
              </div>
            </Field>
            <Field label="MRP" htmlFor="mrp">
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 text-[13px]">₹</span>
                <input
                  id="mrp"
                  key={`mrp-${selectedMedicine?.id ?? "none"}`}
                  type="number"
                  name="mrp"
                  step="0.01"
                  min="0"
                  defaultValue={selectedMedicine ? (selectedMedicine.mrp || 0) / 100 : ""}
                  className="input pl-7 num"
                  placeholder="0.00"
                />
              </div>
            </Field>
            <Field label="Sale rate" htmlFor="saleRate" hint="Defaults to MRP if left blank.">
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 text-[13px]">₹</span>
                <input
                  id="saleRate"
                  key={`sale-${selectedMedicine?.id ?? "none"}`}
                  type="number"
                  name="saleRate"
                  step="0.01"
                  min="0"
                  defaultValue={selectedMedicine && selectedMedicine.salePrice ? selectedMedicine.salePrice / 100 : ""}
                  className="input pl-7 num"
                  placeholder="0.00"
                />
              </div>
            </Field>
          </FormSection>
        </div>

        <div className="flex items-center justify-end gap-2 rounded-b-xl border-t border-ink-150 bg-ink-50/60 px-6 py-3.5">
          <Link href="/dashboard/inventory/batches" className="btn btn-ghost">
            Cancel
          </Link>
          <button type="submit" disabled={isPending} className="btn btn-primary">
            <Check /> {isPending ? "Recording…" : "Record stock"}
          </button>
        </div>
      </form>

      <QuickCreateMedicineModal
        isOpen={isAddMedOpen}
        onClose={() => setIsAddMedOpen(false)}
        extraSalts={extraSalts}
        onCreated={async (med) => {
          try {
            const data = await getMedicinesForPicker();
            const mapped = data.map((m) => ({ id: m.id, name: m.name, raw: m }));
            setMedicines(mapped);
            setSelectedMedicineId(med.id);
            const found = mapped.find((m) => m.id === med.id);
            setSelectedMedicine(found ? found.raw : null);
            setOpeningGenericName(found ? found.raw.genericName ?? "" : "");
          } catch (err: unknown) {
            setLoadError(err instanceof Error ? err.message : "Created item, but failed to refresh medicines list.");
          }
        }}
      />
    </div>
  );
}
