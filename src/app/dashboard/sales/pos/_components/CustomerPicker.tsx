"use client";

import { useState, useEffect, type FormEvent } from "react";
import { User, Plus, X, Sparkles, CreditCard, Phone, Loader2, Pencil } from "lucide-react";
import { formatINR } from "@/lib/format";
import type { CustomerRow, PosDataSource } from "../_data/posData";
import Link from "next/link";
import { getCustomerPendingDueAction } from "@/app/actions/customer-credit";
import { updateCustomerCreditLimitAction } from "@/app/actions/customers";
import { DEFAULT_CUSTOMER_CREDIT_LIMIT_RUPEES } from "@/lib/customers/credit-defaults";
import type { SelectedCustomer } from "../_state/types";

interface CustomerPickerProps {
  customer: SelectedCustomer | null;
  dataSource: PosDataSource;
  onSelectCustomer: (customer: SelectedCustomer | null) => void;
  onCustomerRedeemableLoaded?: (points: number, valuePaise: number) => void;
}

export function CustomerPicker({
  customer,
  dataSource,
  onSelectCustomer,
  onCustomerRedeemableLoaded,
}: CustomerPickerProps) {
  const [customersList, setCustomersList] = useState<CustomerRow[]>([]);
  const [query, setQuery] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newCreditLimit, setNewCreditLimit] = useState(String(DEFAULT_CUSTOMER_CREDIT_LIMIT_RUPEES));
  const [consentReminders, setConsentReminders] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [editingLimit, setEditingLimit] = useState(false);
  const [limitDraftRs, setLimitDraftRs] = useState("");
  const [limitSaving, setLimitSaving] = useState(false);
  const [limitError, setLimitError] = useState<string | null>(null);

  // Load customer list when dropdown opens or query changes
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const list = await dataSource.getCustomers(query);
        if (active) setCustomersList(list);
      } catch (err) {
        console.error("Error loading customers:", err);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [dataSource, query]);

  // When customer changes, load live redeemable points
  useEffect(() => {
    let active = true;
    if (!customer?.id) return;

    async function loadLoyalty() {
      try {
        const res = await dataSource.getCustomerRedeemablePoints(customer!.id);
        if (active && onCustomerRedeemableLoaded) {
          onCustomerRedeemableLoaded(res.points, res.valuePaise);
        }
      } catch (err) {
        console.error("Error loading loyalty points:", err);
      }
    }
    loadLoyalty();
    return () => {
      active = false;
    };
  }, [customer?.id, dataSource, onCustomerRedeemableLoaded]);

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setErrorMsg("Customer name is required");
      return;
    }
    setIsSaving(true);
    setErrorMsg("");
    try {
      const parsedLimit =
        newCreditLimit.trim() === ""
          ? DEFAULT_CUSTOMER_CREDIT_LIMIT_RUPEES
          : Number(newCreditLimit.trim());
      if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
        setErrorMsg("Enter a valid credit limit (₹0 or above)");
        return;
      }
      const res = await dataSource.createQuickCustomer(
        newName.trim(),
        newPhone.trim() || undefined,
        consentReminders,
        parsedLimit,
      );
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      if (res.customer) {
        onSelectCustomer({
          id: res.customer.id,
          name: res.customer.name,
          phone: res.customer.phone,
          loyaltyPoints: res.customer.loyaltyPoints ?? 0,
          creditLimit: res.customer.creditLimit,
        });
        setIsQuickAddOpen(false);
        setNewName("");
        setNewPhone("");
        setNewCreditLimit(String(DEFAULT_CUSTOMER_CREDIT_LIMIT_RUPEES));
        setConsentReminders(true);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const [pendingDue, setPendingDue] = useState<{
    customerId: string;
    pendingDuePaise: number;
    openBills: number;
  } | null>(null);

  useEffect(() => {
    if (!customer?.id) return;
    let cancelled = false;
    const customerId = customer.id;
    getCustomerPendingDueAction(customerId)
      .then((res) => {
        if (!cancelled) {
          setPendingDue({
            customerId,
            pendingDuePaise: res.pendingDuePaise,
            openBills: res.openBills,
          });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          console.warn("[CustomerPicker] Failed to fetch pending due:", err);
          setPendingDue(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [customer?.id]);

  const activePendingDue =
    customer && pendingDue?.customerId === customer.id ? pendingDue : null;

  return (
    <div className="card p-3 shadow-xs">
      <div className="flex items-center justify-between mb-2">
        <label className="text-xs font-bold text-ink-700 flex items-center gap-1.5">
          <User className="w-3.5 h-3.5 text-brand-600" />
          <span>Customer & Loyalty</span>
        </label>
        <button
          type="button"
          onClick={() => setIsQuickAddOpen(true)}
          className="text-xs text-brand-600 hover:text-brand-800 font-semibold inline-flex items-center gap-0.5"
        >
          <Plus className="w-3 h-3" /> New (Alt+N)
        </button>
      </div>

      {customer ? (
        <div className="bg-brand-50/60 border border-brand-200 rounded-xl p-2.5 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-bold text-ink-900 text-xs flex items-center gap-1.5">
                <span>{customer.name}</span>
                {customer.phone && (
                  <span className="text-ink-500 font-mono text-[11px]">({customer.phone})</span>
                )}
              </div>
              <div className="flex items-center flex-wrap gap-2 mt-1">
                {customer.redeemablePoints !== undefined && customer.redeemablePoints > 0 ? (
                  <span className="badge badge-brand !text-[10px] flex items-center gap-0.5 font-bold">
                    <Sparkles className="w-2.5 h-2.5 text-amber-500" />
                    {customer.redeemablePoints} Pts ({formatINR(customer.redeemableValuePaise ?? 0)})
                  </span>
                ) : (
                  <span className="text-[10.5px] text-ink-400">0 reward points</span>
                )}
                <span className="text-[10.5px] text-ink-600 font-mono">
                  Limit: {formatINR(customer.creditLimit ?? 0)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLimitDraftRs(
                      customer.creditLimit && customer.creditLimit > 0
                        ? String(customer.creditLimit / 100)
                        : "500",
                    );
                    setLimitError(null);
                    setEditingLimit((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-brand-700 hover:text-brand-900 underline"
                  title="Edit customer credit limit"
                >
                  <Pencil className="w-2.5 h-2.5" /> Edit Limit
                </button>
                {activePendingDue && activePendingDue.pendingDuePaise > 0 && (
                  <Link
                    href="/dashboard/customers/credit"
                    className="badge !bg-amber-50 !text-amber-800 !border !border-amber-300 !text-[10px] font-bold hover:!bg-amber-100"
                    title={`${activePendingDue.openBills} open credit bill(s) — click to open Udhaar Khata`}
                  >
                    Udhaar: {formatINR(activePendingDue.pendingDuePaise)}
                  </Link>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingLimit(false);
                onSelectCustomer(null);
              }}
              className="btn btn-ghost btn-icon !h-6 !w-6 text-ink-400 hover:text-ink-700 shrink-0"
              title="Remove customer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {editingLimit && (
            <div className="pt-1.5 border-t border-brand-200/70 space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-ink-600">Limit (₹):</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={limitDraftRs}
                  onChange={(e) => setLimitDraftRs(e.target.value)}
                  className="input !py-0.5 !px-2 text-xs font-mono w-24"
                  aria-label="Customer credit limit in rupees"
                />
                <button
                  type="button"
                  disabled={limitSaving}
                  onClick={async () => {
                    const parsed = Number(limitDraftRs);
                    if (!Number.isFinite(parsed) || parsed < 0) {
                      setLimitError("Enter ₹0 or higher");
                      return;
                    }
                    setLimitSaving(true);
                    setLimitError(null);
                    try {
                      const res = await updateCustomerCreditLimitAction(customer.id, parsed);
                      if (res.error) {
                        setLimitError(res.error);
                        return;
                      }
                      const nextLimit = res.creditLimit ?? Math.round(parsed * 100);
                      onSelectCustomer({ ...customer, creditLimit: nextLimit });
                      setCustomersList((prev) =>
                        prev.map((row) =>
                          row.id === customer.id ? { ...row, creditLimit: nextLimit } : row,
                        ),
                      );
                      setEditingLimit(false);
                    } finally {
                      setLimitSaving(false);
                    }
                  }}
                  className="btn btn-primary btn-xs"
                >
                  {limitSaving ? "Saving…" : "Save"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingLimit(false);
                    setLimitError(null);
                  }}
                  className="btn btn-ghost btn-xs"
                >
                  Cancel
                </button>
              </div>
              {limitError && <p className="text-[10.5px] text-rose-700 font-medium">{limitError}</p>}
            </div>
          )}
        </div>
      ) : (
        <div className="relative">
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsDropdownOpen(true);
            }}
            onFocus={() => setIsDropdownOpen(true)}
            placeholder="Search customer by name or mobile..."
            className="input !py-1.5 !px-2.5 text-xs"
          />
          {isDropdownOpen && customersList.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 z-30 card shadow-pop max-h-48 overflow-y-auto">
              {customersList.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectCustomer(c);
                    setIsDropdownOpen(false);
                    setQuery("");
                  }}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-brand-50 border-b border-ink-100 last:border-b-0 flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold text-ink-900">{c.name}</div>
                    <div className="text-[11px] text-ink-500 font-mono">{c.phone || "No phone"}</div>
                  </div>
                  {c.loyaltyPoints !== undefined && c.loyaltyPoints > 0 && (
                    <span className="badge badge-brand !text-[10px] font-mono">
                      {c.loyaltyPoints} pts
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quick Add Modal */}
      {isQuickAddOpen && (
        <div className="fixed inset-0 bg-ink-950/40 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="card w-full max-w-sm p-4 shadow-pop space-y-3">
            <div className="flex items-center justify-between border-b border-ink-100 pb-2">
              <h3 className="font-bold text-sm text-ink-900 flex items-center gap-1.5">
                <User className="w-4 h-4 text-brand-600" /> Quick Add Customer
              </h3>
              <button
                type="button"
                onClick={() => setIsQuickAddOpen(false)}
                className="btn btn-ghost btn-icon !h-6 !w-6"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {errorMsg && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs p-2 rounded-lg">
                {errorMsg}
              </div>
            )}
            <form onSubmit={handleQuickAdd} className="space-y-2.5">
              <div>
                <label className="text-[11px] font-semibold text-ink-600">Full Name *</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Ramesh Patel"
                  className="input !py-1.5 text-xs"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-ink-600">Mobile Phone</label>
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="input !py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-ink-600">
                    Credit / Udhaar Limit (₹)
                  </label>
                  <div className="flex items-center gap-1">
                    {[0, 500, 2000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setNewCreditLimit(String(amt))}
                        className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-ink-200 text-ink-600 hover:bg-brand-50"
                      >
                        ₹{amt}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={newCreditLimit}
                  onChange={(e) => setNewCreditLimit(e.target.value)}
                  placeholder="500"
                  className="input !py-1.5 text-xs font-mono mt-0.5"
                />
              </div>
              <div className="pt-1">
                <label className="flex items-start gap-2 cursor-pointer text-[11px] text-ink-600">
                  <input
                    type="checkbox"
                    checked={consentReminders}
                    onChange={(e) => setConsentReminders(e.target.checked)}
                    className="checkbox mt-0.5"
                  />
                  <span>
                    Patient consents to refill alerts &amp; WhatsApp updates (DPDP Opt-in)
                  </span>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsQuickAddOpen(false)}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="btn btn-primary btn-sm"
                >
                  {isSaving ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
