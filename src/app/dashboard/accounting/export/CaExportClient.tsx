"use client";

import React, { useState } from "react";
import { Calculator, Download, FileSpreadsheet, RefreshCw, Calendar, CheckCircle2, AlertCircle, FileCode2, Mail } from "lucide-react";
import { getCaMonthEndPackAction, getTallyXmlExportAction, emailCaPackAction } from "@/app/actions/audit-packs";
import type { CaMonthEndPackResult } from "@/server/domain/reports/ca-pack";

export function CaExportClient() {
  const currentMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" })
    .format(new Date())
    .slice(0, 7); // "YYYY-MM"
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<CaMonthEndPackResult | null>(null);
  const [salesCsv, setSalesCsv] = useState<string | null>(null);
  const [purchasesCsv, setPurchasesCsv] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [caEmail, setCaEmail] = useState("");
  const [includeTallyInEmail, setIncludeTallyInEmail] = useState(true);
  const [emailingCa, setEmailingCa] = useState(false);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getCaMonthEndPackAction({ monthString: selectedMonth });
      if (!res.success || !res.data) {
        setError(res.error || "Failed to compile CA Month-End pack");
        return;
      }
      setData(res.data);
      setSalesCsv(res.salesCsv || null);
      setPurchasesCsv(res.purchasesCsv || null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error compiling CA pack");
    } finally {
      setLoading(false);
    }
  };

  const downloadFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const toRs = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;

  const trialBalanceDiff = data
    ? Math.abs(data.trialBalance.totalDebitPaise - data.trialBalance.totalCreditPaise)
    : 0;
  const isTrialBalanced = data
    ? data.trialBalance.totalDebitPaise === data.trialBalance.totalCreditPaise
    : false;

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold shadow-sm">
            <Calculator className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Chartered Accountant Month-End Pack
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              GSTR-1 JSON (GSTN Offline Tool), Inward ITC Register, Outward Sales, and Closing Stock Valuation.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 text-rose-700 dark:text-rose-300 flex items-center gap-3 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {emailNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/40 text-emerald-800 dark:text-emerald-300 flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <span>{emailNotice}</span>
        </div>
      )}

      {/* Control Bar */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
            Audit Calendar Month
          </label>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
          />
        </div>

        <button
          onClick={handleGenerate}
          disabled={loading}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-all disabled:opacity-50"
        >
          {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Calendar className="w-4 h-4" />}
          <span>{loading ? "Compiling Month-End Pack..." : "Compile CA Month-End Pack"}</span>
        </button>

        <button
          onClick={async () => {
            setError(null);
            const res = await getTallyXmlExportAction({ monthString: selectedMonth });
            if (!res.success) {
              setError(res.error || "Failed to export Tally XML");
              return;
            }
            if (res.mastersXml) {
              downloadFile(res.mastersXml, `Tally_Masters_${selectedMonth}.xml`, "application/xml");
            }
            if (res.dayBookXml) {
              downloadFile(res.dayBookXml, `Tally_DayBook_${selectedMonth}.xml`, "application/xml");
            }
          }}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm transition-all"
        >
          <FileCode2 className="w-4 h-4" />
          <span>Export Tally XML (Masters + Day Book)</span>
        </button>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!caEmail.trim()) return;
            setEmailingCa(true);
            setError(null);
            setEmailNotice(null);
            const res = await emailCaPackAction({
              email: caEmail.trim(),
              monthString: selectedMonth,
              includeTally: includeTallyInEmail,
            });
            setEmailingCa(false);
            if (!res.success) {
              setError(res.error || "Failed to email CA pack");
              return;
            }
            setEmailNotice(
              res.mode === "preview"
                ? `CA pack prepared for ${caEmail.trim()} (SMTP_HOST unset — preview logged).`
                : `CA Month-End Pack emailed to ${caEmail.trim()}.`,
            );
          }}
          className="flex flex-wrap items-center gap-2 ml-auto"
        >
          <input
            type="email"
            required
            value={caEmail}
            onChange={(e) => setCaEmail(e.target.value)}
            placeholder="ca@firm.in"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm w-48"
          />
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
            <input
              type="checkbox"
              checked={includeTallyInEmail}
              onChange={(e) => setIncludeTallyInEmail(e.target.checked)}
              className="checkbox"
            />
            Tally XML
          </label>
          <button
            type="submit"
            disabled={emailingCa}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-all disabled:opacity-50"
          >
            <Mail className="w-4 h-4" />
            <span>{emailingCa ? "Emailing..." : "Email to CA"}</span>
          </button>
        </form>

        {data && (
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                downloadFile(
                  JSON.stringify(data.gstr1JsonPayload, null, 2),
                  `GSTR1_${selectedMonth}_${data.tenant.gstin || "PORTAL"}.json`,
                  "application/json",
                )
              }
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100"
            >
              <Download className="w-3.5 h-3.5" />
              <span>GSTR-1 JSON</span>
            </button>

            {salesCsv && (
              <button
                onClick={() => downloadFile(salesCsv, `Sales_Register_${selectedMonth}.csv`, "text/csv;charset=utf-8;")}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Sales CSV</span>
              </button>
            )}

            {purchasesCsv && (
              <button
                onClick={() => downloadFile(purchasesCsv, `Purchase_ITC_Register_${selectedMonth}.csv`, "text/csv;charset=utf-8;")}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Purchase/ITC CSV</span>
              </button>
            )}
          </div>
        )}
      </div>

      {data && (
        <div className="space-y-6">
          {/* Key Totals */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Outward Sales Taxable</span>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                {toRs(data.gstr1Summary.totalB2bTaxablePaise + data.gstr1Summary.totalB2cTaxablePaise)}
              </p>
              <span className="text-[11px] text-slate-500 font-medium">B2B: {data.gstr1Summary.b2bCount} &bull; B2C: {data.gstr1Summary.b2cCount}</span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Output GST (GSTR-1)</span>
              <p className="text-xl font-bold text-indigo-600 dark:text-indigo-400 mt-1">
                {toRs(data.gstr1Summary.totalTaxPaise)}
              </p>
              <span className="text-[11px] text-slate-500 font-medium">{data.gstr1Summary.hsnCount} HSN Groups</span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Inward Purchases</span>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                {toRs(data.purchases.reduce((acc, p) => acc + p.totalPaise, 0))}
              </p>
              <span className="text-[11px] text-emerald-600 font-medium">{data.purchases.filter((p) => p.itcEligible).length} Eligible Invoices</span>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Closing Stock (Cost vs MRP)</span>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                {toRs(data.stockValuation.valuationAtCostPaise)}
              </p>
              <span className="text-[11px] text-slate-500 font-medium">MRP: {toRs(data.stockValuation.valuationAtMrpPaise)}</span>
            </div>
          </div>

          {/* Double-Entry Financial Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Trial Balance Summary</h3>
              <div className="flex justify-between text-xs py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Total Debits</span>
                <span className="font-mono font-bold">{toRs(data.trialBalance.totalDebitPaise)}</span>
              </div>
              <div className="flex justify-between text-xs py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Total Credits</span>
                <span className="font-mono font-bold">{toRs(data.trialBalance.totalCreditPaise)}</span>
              </div>
              {isTrialBalanced ? (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium pt-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Ledger in balance for period {data.month}
                </p>
              ) : (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 flex items-center gap-1 font-medium pt-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Out of balance by {toRs(trialBalanceDiff)} for period {data.month} — inspect journal vouchers
                </p>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Profit & Loss Snapshot</h3>
              <div className="flex justify-between text-xs py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Total Operating Revenue</span>
                <span className="font-mono font-bold">{toRs(data.profitAndLoss.revenuePaise)}</span>
              </div>
              <div className="flex justify-between text-xs py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Cost of Goods Sold (COGS)</span>
                <span className="font-mono font-bold">{toRs(data.profitAndLoss.cogsPaise)}</span>
              </div>
              <div className="flex justify-between text-xs py-2 font-bold text-slate-900 dark:text-white">
                <span>Net Margin</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">{toRs(data.profitAndLoss.netProfitPaise)}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
