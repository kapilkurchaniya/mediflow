"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Loader2, Pencil, X } from "lucide-react";
import { updateSupplier } from "@/app/actions/suppliers";
import { GST_STATE_CODES } from "@/lib/regulatory";

export interface EditableSupplier {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  stateCode: string | null;
  drugLicenseNo: string | null;
  address: string | null;
  creditDays: number;
  leadTimeDays: number;
  isActive: boolean;
}

export function EditSupplierButton({ supplier }: { supplier: EditableSupplier }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(supplier.name);
  const [contactPerson, setContactPerson] = useState(supplier.contactPerson ?? "");
  const [phone, setPhone] = useState(supplier.phone ?? "");
  const [email, setEmail] = useState(supplier.email ?? "");
  const [gstin, setGstin] = useState(supplier.gstin ?? "");
  const [stateCode, setStateCode] = useState(supplier.stateCode ?? "");
  const [drugLicenseNo, setDrugLicenseNo] = useState(supplier.drugLicenseNo ?? "");
  const [address, setAddress] = useState(supplier.address ?? "");
  const [creditDays, setCreditDays] = useState(String(supplier.creditDays ?? 30));
  const [leadTimeDays, setLeadTimeDays] = useState(String(supplier.leadTimeDays ?? 2));
  const [isActive, setIsActive] = useState(supplier.isActive);

  const handleOpen = () => {
    setName(supplier.name);
    setContactPerson(supplier.contactPerson ?? "");
    setPhone(supplier.phone ?? "");
    setEmail(supplier.email ?? "");
    setGstin(supplier.gstin ?? "");
    setStateCode(supplier.stateCode ?? "");
    setDrugLicenseNo(supplier.drugLicenseNo ?? "");
    setAddress(supplier.address ?? "");
    setCreditDays(String(supplier.creditDays ?? 30));
    setLeadTimeDays(String(supplier.leadTimeDays ?? 2));
    setIsActive(supplier.isActive);
    setError(null);
    setIsOpen(true);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const handleGstinChange = (val: string) => {
    const clean = val.toUpperCase();
    setGstin(clean);
    if (clean.length >= 2) {
      const code = clean.slice(0, 2);
      if (GST_STATE_CODES[code]) setStateCode(code);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.set("name", name);
    fd.set("contactPerson", contactPerson);
    fd.set("phone", phone);
    fd.set("email", email);
    fd.set("gstin", gstin);
    fd.set("stateCode", stateCode);
    fd.set("drugLicenseNo", drugLicenseNo);
    fd.set("address", address);
    fd.set("creditDays", creditDays);
    fd.set("leadTimeDays", leadTimeDays);
    if (isActive) fd.set("isActive", "on");

    startTransition(async () => {
      const res = await updateSupplier(supplier.id, fd);
      if (res.error) {
        setError(res.error);
        return;
      }
      setIsOpen(false);
      router.refresh();
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isPending) setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isPending]);

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="btn btn-secondary inline-flex items-center gap-1.5 text-xs"
      >
        <Pencil className="h-3.5 w-3.5" />
        Edit Supplier
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isPending) setIsOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="card w-full max-w-xl p-6 shadow-xl space-y-4 my-auto"
            >
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <h2 className="text-base font-bold text-ink-900">Edit Supplier</h2>
                  <p className="text-xs text-ink-500">
                    Update distributor GSTIN, drug license, contact, and credit terms.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="btn btn-ghost btn-icon h-7 w-7"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label">Distributor / Supplier Name *</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="input text-xs"
                    />
                  </div>
                  <div>
                    <label className="label">Contact Person</label>
                    <input
                      type="text"
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                      placeholder="Representative name"
                      className="input text-xs"
                    />
                  </div>
                  <div>
                    <label className="label">Phone</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="input text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="label">Email</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="input text-xs"
                    />
                  </div>
                  <div>
                    <label className="label">GSTIN</label>
                    <input
                      type="text"
                      value={gstin}
                      onChange={(e) => handleGstinChange(e.target.value)}
                      maxLength={15}
                      placeholder="15-char GSTIN"
                      className="input text-xs font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="label">State Code</label>
                    <select
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
                      className="select text-xs"
                    >
                      <option value="">Auto from GSTIN</option>
                      {Object.entries(GST_STATE_CODES).map(([code, stateName]) => (
                        <option key={code} value={code}>
                          {code} — {stateName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label">Drug License No.</label>
                    <input
                      type="text"
                      value={drugLicenseNo}
                      onChange={(e) => setDrugLicenseNo(e.target.value)}
                      placeholder="Form 20B / 21B No."
                      className="input text-xs font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="label">Credit Days</label>
                      <input
                        type="number"
                        min={0}
                        max={365}
                        value={creditDays}
                        onChange={(e) => setCreditDays(e.target.value)}
                        className="input text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="label">Lead Time (Days)</label>
                      <input
                        type="number"
                        min={0}
                        max={90}
                        value={leadTimeDays}
                        onChange={(e) => setLeadTimeDays(e.target.value)}
                        className="input text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="label">Address</label>
                  <textarea
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="input text-xs"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-ink-900 select-none cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-ink-150"
                  />
                  <span>Active Supplier Account</span>
                </label>

                <div className="flex items-center justify-end gap-2 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="btn btn-secondary text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="btn btn-primary text-xs inline-flex items-center gap-1.5"
                  >
                    {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
