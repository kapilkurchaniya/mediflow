"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Loader2, Pencil, X } from "lucide-react";
import { updateCustomer } from "@/app/actions/customers";
import { GST_STATE_CODES } from "@/lib/regulatory";

export interface EditableCustomer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  gstin: string | null;
  stateCode: string | null;
  drugLicenseNo: string | null;
  drugLicenseExpiry: string | null;
  creditLimit: number;
  defaultDiscountBp: number;
  notes: string | null;
  isActive: boolean;
}

const CREDIT_PRESETS = [0, 500, 2000, 5000];

export function EditCustomerButton({ customer }: { customer: EditableCustomer }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [email, setEmail] = useState(customer.email ?? "");
  const [creditLimitRs, setCreditLimitRs] = useState(
    customer.creditLimit > 0 ? String(customer.creditLimit / 100) : "0",
  );
  const [defaultDiscountPct, setDefaultDiscountPct] = useState(
    customer.defaultDiscountBp > 0 ? String(customer.defaultDiscountBp / 100) : "0",
  );
  const [gstin, setGstin] = useState(customer.gstin ?? "");
  const [stateCode, setStateCode] = useState(customer.stateCode ?? "");
  const [drugLicenseNo, setDrugLicenseNo] = useState(customer.drugLicenseNo ?? "");
  const [drugLicenseExpiry, setDrugLicenseExpiry] = useState(customer.drugLicenseExpiry ?? "");
  const [address, setAddress] = useState(customer.address ?? "");
  const [notes, setNotes] = useState(customer.notes ?? "");
  const [isActive, setIsActive] = useState(customer.isActive);

  const handleOpen = () => {
    setName(customer.name);
    setPhone(customer.phone ?? "");
    setEmail(customer.email ?? "");
    setCreditLimitRs(customer.creditLimit > 0 ? String(customer.creditLimit / 100) : "0");
    setDefaultDiscountPct(
      customer.defaultDiscountBp > 0 ? String(customer.defaultDiscountBp / 100) : "0",
    );
    setGstin(customer.gstin ?? "");
    setStateCode(customer.stateCode ?? "");
    setDrugLicenseNo(customer.drugLicenseNo ?? "");
    setDrugLicenseExpiry(customer.drugLicenseExpiry ?? "");
    setAddress(customer.address ?? "");
    setNotes(customer.notes ?? "");
    setIsActive(customer.isActive);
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
    fd.set("phone", phone);
    fd.set("email", email);
    fd.set("creditLimit", creditLimitRs);
    fd.set("defaultDiscountPct", defaultDiscountPct);
    fd.set("gstin", gstin);
    fd.set("stateCode", stateCode);
    fd.set("drugLicenseNo", drugLicenseNo);
    fd.set("drugLicenseExpiry", drugLicenseExpiry);
    fd.set("address", address);
    fd.set("notes", notes);
    if (isActive) fd.set("isActive", "on");

    startTransition(async () => {
      const res = await updateCustomer(customer.id, fd);
      if (res.error) {
        setError(res.error);
        return;
      }
      setIsOpen(false);
      router.refresh();
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-700 hover:text-brand-700 border border-ink-200 px-2 py-0.5 rounded hover:bg-brand-50"
        title="Edit customer profile & credit limit"
      >
        <Pencil className="h-3 w-3" />
        Edit
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-ink-950/40 backdrop-blur-xs flex justify-end"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsOpen(false);
            }}
          >
            <div className="bg-white w-full max-w-xl h-full flex flex-col shadow-2xl border-l border-ink-200 text-left">
              <div className="flex items-center justify-between gap-2 border-b border-ink-150 px-5 py-4 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-ink-900">Edit Customer</h3>
                  <p className="text-xs text-ink-500 mt-0.5 truncate max-w-xs">{customer.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                  {error && (
                    <div className="alert-error text-xs">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-400">
                      Contact Details
                    </h4>
                    <div>
                      <label className="label" htmlFor={`cust-name-${customer.id}`}>Full Name *</label>
                      <input
                        id={`cust-name-${customer.id}`}
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="input"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="label" htmlFor={`cust-phone-${customer.id}`}>Phone</label>
                        <input
                          id={`cust-phone-${customer.id}`}
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="input num"
                          placeholder="98765 43210"
                        />
                      </div>
                      <div>
                        <label className="label" htmlFor={`cust-email-${customer.id}`}>Email</label>
                        <input
                          id={`cust-email-${customer.id}`}
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="input"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-ink-150">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-400">
                      Udhaar / Credit &amp; Discount
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="label" htmlFor={`cust-limit-${customer.id}`}>
                          Credit Limit (₹)
                        </label>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 text-[13px]">
                            ₹
                          </span>
                          <input
                            id={`cust-limit-${customer.id}`}
                            type="number"
                            step="0.01"
                            min="0"
                            value={creditLimitRs}
                            onChange={(e) => setCreditLimitRs(e.target.value)}
                            className="input pl-7 num font-semibold"
                            placeholder="500"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {CREDIT_PRESETS.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setCreditLimitRs(String(amt))}
                              className="px-2 py-0.5 rounded border border-ink-200 text-[11px] font-mono text-ink-600 hover:bg-brand-50 hover:text-brand-700 hover:border-brand-300"
                            >
                              {amt === 0 ? "₹0 (Cash)" : `₹${amt}`}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="label" htmlFor={`cust-disc-${customer.id}`}>
                          Party Discount (%)
                        </label>
                        <input
                          id={`cust-disc-${customer.id}`}
                          type="number"
                          step="0.5"
                          min="0"
                          max="100"
                          value={defaultDiscountPct}
                          onChange={(e) => setDefaultDiscountPct(e.target.value)}
                          className="input num"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-ink-150">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-400">
                      B2B Compliance &amp; Address
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="label" htmlFor={`cust-gstin-${customer.id}`}>GSTIN</label>
                        <input
                          id={`cust-gstin-${customer.id}`}
                          maxLength={15}
                          value={gstin}
                          onChange={(e) => handleGstinChange(e.target.value)}
                          className="input font-mono uppercase"
                        />
                      </div>
                      <div>
                        <label className="label" htmlFor={`cust-state-${customer.id}`}>State / UT</label>
                        <select
                          id={`cust-state-${customer.id}`}
                          value={stateCode}
                          onChange={(e) => setStateCode(e.target.value)}
                          className="input"
                        >
                          <option value="">Select state / UT</option>
                          {Object.entries(GST_STATE_CODES).map(([code, label]) => (
                            <option key={code} value={code}>
                              {code} - {label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="label" htmlFor={`cust-dl-${customer.id}`}>Drug License No</label>
                        <input
                          id={`cust-dl-${customer.id}`}
                          value={drugLicenseNo}
                          onChange={(e) => setDrugLicenseNo(e.target.value.toUpperCase())}
                          className="input font-mono uppercase"
                        />
                      </div>
                      <div>
                        <label className="label" htmlFor={`cust-dl-exp-${customer.id}`}>DL Expiry</label>
                        <input
                          id={`cust-dl-exp-${customer.id}`}
                          type="date"
                          value={drugLicenseExpiry}
                          onChange={(e) => setDrugLicenseExpiry(e.target.value)}
                          className="input"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="label" htmlFor={`cust-addr-${customer.id}`}>Billing Address</label>
                      <textarea
                        id={`cust-addr-${customer.id}`}
                        rows={2}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="input"
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor={`cust-notes-${customer.id}`}>Notes</label>
                      <textarea
                        id={`cust-notes-${customer.id}`}
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="input"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs font-medium text-ink-700 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                        className="checkbox"
                      />
                      <span>Customer account is active</span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-ink-150 bg-ink-50/70 px-5 py-3.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="btn btn-ghost btn-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="btn btn-primary btn-sm"
                  >
                    {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    {isPending ? "Saving…" : "Save changes"}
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
