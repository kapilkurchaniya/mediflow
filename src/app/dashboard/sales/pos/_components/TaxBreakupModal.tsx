"use client";

import { Percent, X } from "lucide-react";
import { formatINR } from "@/lib/format";
import type { DocTotals, SaleLineResult } from "@/lib/money";
import { summarizeGstByRate } from "../_state/taxBreakup";

interface TaxBreakupModalProps {
  isOpen: boolean;
  totals: DocTotals & { lines: SaleLineResult[] };
  /** GST rate (basis points) of each cart line, same order as `totals.lines`. */
  lineRatesBp: readonly number[];
  onClose: () => void;
}

/** Read-only GST breakup of the current bill (F10 in Marg Classic, Alt+T in both profiles). */
export function TaxBreakupModal({ isOpen, totals, lineRatesBp, onClose }: TaxBreakupModalProps) {
  if (!isOpen) return null;

  const rows = summarizeGstByRate(totals.lines, lineRatesBp);
  const showIgst = rows.some((r) => r.igst > 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tax breakup"
      className="fixed inset-0 bg-ink-950/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div className="card w-full max-w-lg p-5 shadow-pop space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-ink-100 pb-3">
          <div>
            <h3 className="font-bold text-base text-ink-900 flex items-center gap-2">
              <Percent className="w-5 h-5 text-brand-600" /> Tax breakup
            </h3>
            <p className="text-xs text-ink-500 mt-0.5">GST on the current bill, by rate. Nothing is saved.</p>
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-icon !h-7 !w-7" title="Close (Esc)">
            <X className="w-4 h-4" />
          </button>
        </div>

        {rows.length === 0 ? (
          <p className="text-sm text-ink-500 text-center py-6">The bill is empty.</p>
        ) : (
          <table className="w-full text-[13px] tabular-nums">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-ink-500">
                <th className="py-1.5 font-semibold">GST</th>
                <th className="py-1.5 font-semibold text-right">Taxable</th>
                {showIgst ? (
                  <th className="py-1.5 font-semibold text-right">IGST</th>
                ) : (
                  <>
                    <th className="py-1.5 font-semibold text-right">CGST</th>
                    <th className="py-1.5 font-semibold text-right">SGST</th>
                  </>
                )}
                <th className="py-1.5 font-semibold text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {rows.map((r) => (
                <tr key={r.gstRateBp}>
                  <td className="py-1.5 font-medium text-ink-800">
                    {r.gstRateBp / 100}% <span className="text-ink-400 text-[11px]">({r.lines} {r.lines === 1 ? "line" : "lines"})</span>
                  </td>
                  <td className="py-1.5 text-right">{formatINR(r.taxable)}</td>
                  {showIgst ? (
                    <td className="py-1.5 text-right">{formatINR(r.igst)}</td>
                  ) : (
                    <>
                      <td className="py-1.5 text-right">{formatINR(r.cgst)}</td>
                      <td className="py-1.5 text-right">{formatINR(r.sgst)}</td>
                    </>
                  )}
                  <td className="py-1.5 text-right font-medium">{formatINR(r.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-ink-200 font-semibold text-ink-900">
              <tr>
                <td className="py-2">Bill</td>
                <td className="py-2 text-right">{formatINR(totals.taxable)}</td>
                {showIgst ? (
                  <td className="py-2 text-right">{formatINR(totals.igst)}</td>
                ) : (
                  <>
                    <td className="py-2 text-right">{formatINR(totals.cgst)}</td>
                    <td className="py-2 text-right">{formatINR(totals.sgst)}</td>
                  </>
                )}
                <td className="py-2 text-right">{formatINR(totals.total)}</td>
              </tr>
            </tfoot>
          </table>
        )}

        <p className="text-[11px] text-ink-500">
          Press <span className="kbd">Esc</span> to go back to the bill.
        </p>
      </div>
    </div>
  );
}
