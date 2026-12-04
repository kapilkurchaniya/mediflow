import type { TaxSplit } from "@/lib/money";

export interface GstRateRow {
  gstRateBp: number;
  lines: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

/**
 * Group computed bill lines by GST rate for the F10 "tax detail" view (Marg's F10 in the bill).
 * `lines[i]` must be the computed result for `rates[i]` (same order as computeSaleTotals input).
 */
export function summarizeGstByRate(
  lines: ReadonlyArray<TaxSplit & { total: number }>,
  rates: readonly number[],
): GstRateRow[] {
  const byRate = new Map<number, GstRateRow>();
  lines.forEach((l, i) => {
    const rate = rates[i] ?? 0;
    const row = byRate.get(rate) ?? { gstRateBp: rate, lines: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
    row.lines += 1;
    row.taxable += l.taxable;
    row.cgst += l.cgst;
    row.sgst += l.sgst;
    row.igst += l.igst;
    row.total += l.total;
    byRate.set(rate, row);
  });
  return [...byRate.values()].sort((a, b) => a.gstRateBp - b.gstRateBp);
}
