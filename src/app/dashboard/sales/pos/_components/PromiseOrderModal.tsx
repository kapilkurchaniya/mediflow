"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BookmarkCheck, X, Loader2, Search } from "lucide-react";
import type { PosDataSource, SearchResult } from "../_data/posData";

interface PromiseOrderModalProps {
  isOpen: boolean;
  medicine: { id: string; name: string } | null;
  defaultCustomerId?: string | null;
  defaultCustomerName?: string;
  defaultCustomerPhone?: string;
  dataSource: PosDataSource;
  onSuccess: (message: string) => void;
  onClose: () => void;
}

export function PromiseOrderModal({
  isOpen,
  medicine,
  defaultCustomerId = null,
  defaultCustomerName = "",
  defaultCustomerPhone = "",
  dataSource,
  onSuccess,
  onClose,
}: PromiseOrderModalProps) {
  const [selectedMedicine, setSelectedMedicine] = useState<{ id: string; name: string } | null>(
    medicine?.id ? medicine : null,
  );
  const [medQuery, setMedQuery] = useState("");
  const [medResults, setMedResults] = useState<SearchResult[]>([]);
  const [searchingMed, setSearchingMed] = useState(false);

  const [customerName, setCustomerName] = useState(defaultCustomerName);
  const [customerPhone, setCustomerPhone] = useState(defaultCustomerPhone);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!isOpen || selectedMedicine?.id || medQuery.trim().length < 2) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingMed(true);
      try {
        const items = await dataSource.searchItems(medQuery.trim());
        if (!cancelled) {
          setMedResults(items.slice(0, 8));
        }
      } catch {
        if (!cancelled) setMedResults([]);
      } finally {
        if (!cancelled) setSearchingMed(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, medQuery, selectedMedicine?.id, dataSource]);

  if (!isOpen || !medicine) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedMedicine?.id) {
      setErrorMsg("Please search and select a medicine");
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setErrorMsg("Customer name and phone number are required");
      return;
    }
    setIsSaving(true);
    setErrorMsg("");

    try {
      const res = await dataSource.createPromiseOrder({
        customerId: defaultCustomerId || null,
        medicineId: selectedMedicine.id,
        medicineName: selectedMedicine.name,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        qtyRequested: quantity,
        notes: notes.trim() || undefined,
      });
      if (res?.error) {
        setErrorMsg(res.error);
        return;
      }
      onSuccess(`Promise order recorded for ${customerName}`);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save promise order");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-ink-950/40 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-sm p-5 shadow-pop space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-ink-100 pb-3">
          <div>
            <h3 className="font-bold text-base text-ink-900 flex items-center gap-2">
              <BookmarkCheck className="w-5 h-5 text-amber-600" /> Promise Order (F9)
            </h3>
            <p className="text-xs text-ink-500 mt-0.5">Record customer demand for out-of-stock item</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-icon !h-7 !w-7"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs p-2 rounded-lg">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-[11px] font-semibold text-ink-600">Medicine *</label>
            {selectedMedicine?.id ? (
              <div className="input !py-1.5 text-xs bg-ink-50 font-bold text-ink-900 mt-0.5 flex items-center justify-between gap-2">
                <span className="truncate">{selectedMedicine.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMedicine(null);
                    setMedQuery("");
                    setMedResults([]);
                  }}
                  className="text-[11px] font-semibold text-brand-600 hover:underline shrink-0"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="mt-0.5 relative">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-ink-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={medQuery}
                    onChange={(e) => {
                      const next = e.target.value;
                      setMedQuery(next);
                      if (next.trim().length < 2) setMedResults([]);
                    }}
                    placeholder="Type medicine name (min 2 chars)..."
                    className="input !py-1.5 !pl-8 text-xs"
                    autoFocus={!medicine.id}
                  />
                  {searchingMed && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-ink-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                  )}
                </div>
                {medResults.length > 0 && (
                  <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-ink-200 bg-white shadow-sm divide-y divide-ink-100">
                    {medResults.map((r) => (
                      <button
                        key={r.medicine.id}
                        type="button"
                        onClick={() => {
                          setSelectedMedicine({ id: r.medicine.id, name: r.medicine.name });
                          setMedResults([]);
                          setErrorMsg("");
                        }}
                        className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-ink-50 flex flex-col"
                      >
                        <span className="font-semibold text-ink-900">{r.medicine.name}</span>
                        {r.medicine.genericName && (
                          <span className="text-[10px] text-ink-500">{r.medicine.genericName}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold text-ink-600">Patient Name *</label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Name"
                className="input !py-1 text-xs mt-0.5"
                autoFocus={Boolean(selectedMedicine?.id)}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-ink-600">Mobile Phone *</label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="10 digits"
                className="input !py-1 text-xs mt-0.5 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold text-ink-600">Quantity Needed</label>
              <input
                type="number"
                min="1"
                required
                value={quantity}
                onChange={(e) => setQuantity(parseInt(e.target.value, 10) || 1)}
                className="input !py-1 text-xs mt-0.5 font-bold font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-ink-600">Notes / Priority</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Urgent, by tomorrow"
                className="input !py-1 text-xs mt-0.5"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-ink-100">
            <button type="button" onClick={onClose} className="btn btn-secondary btn-sm">
              Cancel (Esc)
            </button>
            <button type="submit" disabled={isSaving} className="btn btn-primary btn-sm px-3 font-bold">
              {isSaving ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
              Save Promise Order
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
