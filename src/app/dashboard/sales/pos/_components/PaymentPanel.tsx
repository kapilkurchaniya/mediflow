"use client";

import { useEffect, useState } from "react";
import { CreditCard, Banknote, QrCode, Sparkles, X, Loader2, AlertCircle } from "lucide-react";
import { formatINR } from "@/lib/format";
import { buildUpiUri, generateQrSvg } from "@/lib/payments/upi-qr";
import type { SplitPayments, SelectedCustomer } from "../_state/types";

interface PaymentPanelProps {
  isOpen: boolean;
  totalPaise: number;
  splitPayments: SplitPayments;
  customer: SelectedCustomer | null;
  redeemPoints: number;
  isSubmitting: boolean;
  errorMsg?: string;
  isOffline?: boolean;
  storeName?: string;
  storeUpiVpa?: string;
  storeUpiPayeeName?: string;
  onUpdateSplit: (patch: Partial<SplitPayments>) => void;
  onUpdateRedeemPoints: (points: number) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export function PaymentPanel({
  isOpen,
  totalPaise,
  splitPayments,
  customer,
  redeemPoints,
  isSubmitting,
  errorMsg,
  isOffline = false,
  storeName,
  storeUpiVpa,
  storeUpiPayeeName,
  onUpdateSplit,
  onUpdateRedeemPoints,
  onSubmit,
  onClose,
}: PaymentPanelProps) {
  const [showUpiQr, setShowUpiQr] = useState(false);
  const [counterVpa, setCounterVpa] = useState(storeUpiVpa || "");
  const [prevStoreUpiVpa, setPrevStoreUpiVpa] = useState(storeUpiVpa);

  if (storeUpiVpa !== prevStoreUpiVpa) {
    setPrevStoreUpiVpa(storeUpiVpa);
    if (storeUpiVpa && !counterVpa) {
      setCounterVpa(storeUpiVpa);
    }
  }

  const toggleUpiQr = () => {
    setShowUpiQr((prev) => {
      const next = !prev;
      if (next && !counterVpa && typeof window !== "undefined") {
        const saved = window.localStorage.getItem("mediflow_upi_vpa") || "";
        if (saved) setCounterVpa(saved);
      }
      return next;
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    function onKey(e: KeyboardEvent) {
      const tag = (document.activeElement?.tagName ?? "").toUpperCase();
      if ((e.key.toLowerCase() === "u" && tag !== "INPUT" && tag !== "TEXTAREA") || (e.altKey && e.key.toLowerCase() === "u")) {
        e.preventDefault();
        setShowUpiQr((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  if (!isOpen) return null;

  const cashPaise = Math.round((parseFloat(splitPayments.cash) || 0) * 100);
  const upiPaise = Math.round((parseFloat(splitPayments.upi) || 0) * 100);
  const cardPaise = Math.round((parseFloat(splitPayments.card) || 0) * 100);

  const totalTendered = cashPaise + upiPaise + cardPaise;
  const changeDuePaise = Math.max(0, totalTendered - totalPaise);
  const remainingDuePaise = Math.max(0, totalPaise - totalTendered);

  // Loyalty calculations
  const maxRedeemablePoints = customer?.redeemablePoints ?? 0;
  const pointRatePaise = maxRedeemablePoints > 0 && customer?.redeemableValuePaise
    ? Math.round(customer.redeemableValuePaise / maxRedeemablePoints)
    : 100;
  const currentLoyaltyDiscountPaise = redeemPoints * pointRatePaise;

  const handleSetExact = (method: "cash" | "upi" | "card") => {
    const netRupees = (totalPaise / 100).toFixed(2);
    if (method === "cash") onUpdateSplit({ cash: netRupees, upi: "", card: "" });
    else if (method === "upi") onUpdateSplit({ cash: "", upi: netRupees, card: "" });
    else if (method === "card") onUpdateSplit({ cash: "", upi: "", card: netRupees });
  };

  const handleSetMaxLoyalty = () => {
    // Cannot redeem more points than bill total
    const maxPointsForBill = Math.floor(totalPaise / pointRatePaise);
    const pointsToUse = Math.min(maxRedeemablePoints, maxPointsForBill);
    onUpdateRedeemPoints(pointsToUse);
  };

  return (
    <div className="fixed inset-0 bg-ink-950/40 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-md p-5 shadow-pop space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-ink-100 pb-3">
          <div>
            <h3 className="font-bold text-base text-ink-900 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-brand-600" /> Payment & Settlement (F8)
            </h3>
            <p className="text-xs text-ink-500 mt-0.5">Split across multiple payment modes or settle on credit</p>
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
          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs p-2.5 rounded-xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Bill Total Banner */}
        <div className="bg-ink-50 rounded-xl p-3 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-semibold text-ink-600 block">Net Payable Amount</span>
            <span className="text-xl font-bold font-mono text-ink-900" data-testid="net-payable-amount">{formatINR(totalPaise)}</span>
          </div>
          {customer && (
            <button
              type="button"
              onClick={() => onUpdateSplit({ cash: "", upi: "", card: "" })}
              className="btn btn-secondary btn-sm !text-[11px] font-bold text-amber-800 border-amber-300 hover:bg-amber-50 shrink-0"
              title="Clear all paid amounts to put 100% of this bill on Customer Udhaar"
            >
              Full Udhaar (₹0 Now)
            </button>
          )}
        </div>

        {/* Loyalty Points Redemption (Task A2.7) */}
        {customer && maxRedeemablePoints > 0 && (
          <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" /> Loyalty Points
              </span>
              <span className="text-xs font-mono text-amber-800">
                Avail: <strong>{maxRedeemablePoints} pts</strong> ({formatINR(customer.redeemableValuePaise ?? 0)})
              </span>
            </div>
            {isOffline ? (
              <p className="text-[11px] text-amber-800 bg-amber-100/60 p-2 rounded border border-amber-200">
                Loyalty redemption is unavailable while offline. Points will still be earned upon server sync.
              </p>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max={maxRedeemablePoints}
                  value={redeemPoints === 0 ? "" : redeemPoints}
                  onChange={(e) => onUpdateRedeemPoints(Math.min(maxRedeemablePoints, parseInt(e.target.value, 10) || 0))}
                  placeholder="Pts to redeem"
                  className="input !py-1 text-xs font-mono font-bold flex-1"
                />
                <button
                  type="button"
                  onClick={handleSetMaxLoyalty}
                  className="btn btn-secondary btn-sm !text-[11px] font-bold text-amber-800 border-amber-300 hover:bg-amber-100"
                >
                  Redeem Max
                </button>
              </div>
            )}
            {!isOffline && currentLoyaltyDiscountPaise > 0 && (
              <div className="text-[11px] text-emerald-700 font-semibold flex justify-between">
                <span>Loyalty Discount Applied:</span>
                <span>-{formatINR(currentLoyaltyDiscountPaise)}</span>
              </div>
            )}
          </div>
        )}

        {/* Split Tender Inputs */}
        <div className="space-y-2.5">
          {/* Cash Input */}
          <div>
            <div className="flex justify-between items-center text-xs mb-1 font-semibold text-ink-700">
              <span className="flex items-center gap-1.5">
                <Banknote className="w-3.5 h-3.5 text-emerald-600" /> Cash (₹)
              </span>
              <button
                type="button"
                onClick={() => handleSetExact("cash")}
                className="text-brand-600 hover:text-brand-800 text-[11px] underline font-bold"
              >
                Exact Cash
              </button>
            </div>
            <input
              type="number"
              step="any"
              min="0"
              aria-label="Cash tender amount"
              value={splitPayments.cash}
              onChange={(e) => onUpdateSplit({ cash: e.target.value })}
              placeholder="0.00"
              className="input !py-1.5 font-mono text-sm font-bold"
              autoFocus
            />
          </div>

          {/* UPI Input */}
          <div>
            <div className="flex justify-between items-center text-xs mb-1 font-semibold text-ink-700">
              <span className="flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5 text-sky-600" /> UPI / QR (₹)
              </span>
              <button
                type="button"
                onClick={() => handleSetExact("upi")}
                className="text-brand-600 hover:text-brand-800 text-[11px] underline font-bold"
              >
                Exact UPI
              </button>
            </div>
            <input
              type="number"
              step="any"
              min="0"
              aria-label="UPI tender amount"
              value={splitPayments.upi}
              onChange={(e) => onUpdateSplit({ upi: e.target.value })}
              placeholder="0.00"
              className="input !py-1.5 font-mono text-sm font-bold"
            />
            <div className="mt-1.5 flex items-center justify-between">
              <button
                type="button"
                onClick={toggleUpiQr}
                className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 inline-flex items-center gap-1"
              >
                <QrCode className="w-3 h-3" /> {showUpiQr ? "Hide Counter QR" : "Show Dynamic UPI QR"}
              </button>
              {showUpiQr && counterVpa.includes("@") && (
                <span className="text-[10.5px] font-mono text-ink-500">
                  {formatINR(upiPaise > 0 ? upiPaise : totalPaise)}
                </span>
              )}
            </div>
            {showUpiQr && (
              <div className="mt-2 p-3 rounded-xl border border-sky-200 bg-sky-50/50 space-y-2">
                <input
                  type="text"
                  value={counterVpa}
                  onChange={(e) => {
                    setCounterVpa(e.target.value);
                    if (typeof window !== "undefined") {
                      window.localStorage.setItem("mediflow_upi_vpa", e.target.value);
                    }
                  }}
                  placeholder="Enter Store UPI VPA (e.g. pharmacy@okicici)"
                  className="input !py-1 text-xs font-mono"
                />
                {counterVpa.includes("@") && (upiPaise > 0 || totalPaise > 0) && (
                  <div className="flex flex-col items-center gap-1.5 pt-1">
                    <div
                      className="rounded-lg border border-sky-200 bg-white p-1.5 shadow-xs"
                      dangerouslySetInnerHTML={{
                        __html: generateQrSvg(
                          buildUpiUri({
                            vpa: counterVpa,
                            payeeName: storeUpiPayeeName || storeName || "MediFlow Pharmacy",
                            amountPaise: upiPaise > 0 ? upiPaise : totalPaise,
                            note: "Counter Sale",
                          }),
                          150,
                        ),
                      }}
                    />
                    <span className="text-[10px] font-mono text-sky-800">
                      Scan via GPay / PhonePe / Paytm · {formatINR(upiPaise > 0 ? upiPaise : totalPaise)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card Input */}
          <div>
            <div className="flex justify-between items-center text-xs mb-1 font-semibold text-ink-700">
              <span className="flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-indigo-600" /> Debit / Credit Card (₹)
              </span>
              <button
                type="button"
                onClick={() => handleSetExact("card")}
                className="text-brand-600 hover:text-brand-800 text-[11px] underline font-bold"
              >
                Exact Card
              </button>
            </div>
            <input
              type="number"
              step="any"
              min="0"
              aria-label="Card tender amount"
              value={splitPayments.card}
              onChange={(e) => onUpdateSplit({ card: e.target.value })}
              placeholder="0.00"
              className="input !py-1.5 font-mono text-sm font-bold"
            />
          </div>
        </div>

        {/* Change / Balance Due Indicator */}
        <div className="border-t border-ink-100 pt-3 space-y-1.5 text-xs font-semibold">
          <div className="flex justify-between text-ink-600">
            <span>Total Tendered:</span>
            <span className="font-mono font-bold text-ink-900">{formatINR(totalTendered)}</span>
          </div>

          {changeDuePaise > 0 && (
            <div className="flex justify-between text-emerald-700 bg-emerald-50 p-2 rounded-lg font-bold">
              <span>Change to Return (Cash):</span>
              <span className="font-mono">{formatINR(changeDuePaise)}</span>
            </div>
          )}

          {remainingDuePaise > 0 && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-amber-800 bg-amber-50 p-2 rounded-lg font-bold">
                <span>Customer Credit (Unpaid):</span>
                <span className="font-mono">{formatINR(remainingDuePaise)}</span>
              </div>
              {!customer ? (
                <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 p-2 rounded-lg font-medium">
                  Select a customer in POS first to put {formatINR(remainingDuePaise)} on Udhaar / credit.
                </div>
              ) : (customer.creditLimit ?? 0) <= 0 ? (
                <div className="text-[11px] text-amber-900 bg-amber-100/70 border border-amber-300 p-2 rounded-lg font-medium">
                  {customer.name} currently has ₹0 credit limit. Click <strong>Edit Limit</strong> on the customer card (press Esc) to set a credit limit before billing on Udhaar.
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex justify-end gap-2 pt-2 border-t border-ink-100">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary btn-sm"
          >
            Cancel (Esc)
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={isSubmitting || (remainingDuePaise > 0 && !customer)}
            className="btn btn-primary btn-sm px-4 font-bold"
          >
            {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
            Complete Sale (F10)
          </button>
        </div>
      </div>
    </div>
  );
}
