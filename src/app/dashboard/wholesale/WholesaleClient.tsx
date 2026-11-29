"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Trash2, Truck, AlertTriangle, Save, CheckCircle2, Search, FileCheck2, Loader2 } from "lucide-react";
import { convertChallanToWholesaleInvoiceSummary, type WholesaleChallanLine } from "@/lib/wholesale/challan";
import {
  listWholesaleChallansAction,
  saveWholesaleChallanAction,
  searchWholesaleCatalogAction,
  convertWholesaleChallanToInvoiceAction,
} from "@/app/actions/phase-c";
import { formatINR } from "@/lib/format";

export interface WholesaleCustomerOption {
  id: string;
  name: string;
  gstin: string | null;
  phone: string | null;
}

type SavedChallanRow = Awaited<ReturnType<typeof listWholesaleChallansAction>>[number];
type CatalogMatch = Awaited<ReturnType<typeof searchWholesaleCatalogAction>>[number];

export function WholesaleClient({
  initialCustomers,
  initialChallans,
  canCreate = false,
}: {
  initialCustomers: WholesaleCustomerOption[];
  initialChallans: SavedChallanRow[];
  canCreate?: boolean;
}) {
  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [challanNo, setChallanNo] = useState(`CH-${istToday.slice(0, 4)}-001`);
  const [challanDate, setChallanDate] = useState(istToday);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerGstin, setBuyerGstin] = useState("");
  const [routeName, setRouteName] = useState("");
  const [salesmanName, setSalesmanName] = useState("");
  const [lrNo, setLrNo] = useState("");
  const [lines, setLines] = useState<WholesaleChallanLine[]>([]);

  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogResults, setCatalogResults] = useState<CatalogMatch[]>([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);

  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [savedChallans, setSavedChallans] = useState<SavedChallanRow[]>(initialChallans);

  // B2B buyers with GSTIN first, then other active customers
  const sortedCustomers = [...initialCustomers].sort((a, b) => {
    const aB2b = a.gstin ? 1 : 0;
    const bB2b = b.gstin ? 1 : 0;
    if (bB2b !== aB2b) return bB2b - aB2b;
    return a.name.localeCompare(b.name);
  });

  useEffect(() => {
    const q = catalogQuery.trim();
    if (q.length < 2) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingCatalog(true);
      try {
        const res = await searchWholesaleCatalogAction(q);
        if (!cancelled) setCatalogResults(res);
      } catch {
        if (!cancelled) setCatalogResults([]);
      } finally {
        if (!cancelled) setSearchingCatalog(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [catalogQuery]);

  const handleSelectCustomer = (customerId: string) => {
    setSelectedCustomerId(customerId);
    const match = initialCustomers.find((c) => c.id === customerId);
    if (match) {
      setBuyerName(match.name);
      setBuyerGstin(match.gstin || "");
    }
  };

  const handleAddCatalogMatch = (m: CatalogMatch) => {
    setLines((prev) => [
      ...prev,
      {
        medicineId: m.medicineId,
        batchId: m.batchId,
        medicineName: m.medicineName,
        batchNo: m.batchNo,
        qty: Math.min(10, m.qtyOnHand),
        freeQty: 0,
        ptrRatePaise: m.ptrRatePaise,
        discountBp: 0,
        gstRateBp: m.gstRateBp,
      },
    ]);
    setCatalogQuery("");
    setCatalogResults([]);
    setErrorMsg(null);
  };

  const summary = convertChallanToWholesaleInvoiceSummary({
    challanNo,
    challanDate,
    buyerName,
    buyerGstin,
    routeName,
    salesmanName,
    lrNo,
    lines,
  });

  const handleSaveChallan = async () => {
    setErrorMsg(null);
    setSavedMsg(null);
    if (!challanNo.trim() || !buyerName.trim()) {
      setErrorMsg("Challan number and Buyer / Retailer name are required.");
      return;
    }
    if (lines.length === 0) {
      setErrorMsg("Add at least one medicine line item to save a wholesale challan.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await saveWholesaleChallanAction({
        challanNo: challanNo.trim(),
        challanDate,
        buyerName: buyerName.trim(),
        buyerGstin: buyerGstin.trim().toUpperCase(),
        routeName: routeName.trim(),
        salesmanName: salesmanName.trim(),
        lrNo: lrNo.trim(),
        lines,
      });
      if (!res.success) {
        setErrorMsg(res.error || "Save failed");
        return;
      }
      setSavedMsg(`Saved Challan ${challanNo} (${buyerName}). You can now convert it to a GST Invoice below.`);
      setSavedChallans(await listWholesaleChallansAction());
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save challan");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConvertToInvoice = async (challanId: string) => {
    setErrorMsg(null);
    setSavedMsg(null);
    setConvertingId(challanId);
    try {
      const res = await convertWholesaleChallanToInvoiceAction(challanId);
      if (!res.success) {
        setErrorMsg(res.error || "Failed to convert challan to GST invoice");
        return;
      }
      setSavedMsg(
        `Converted to GST Invoice ${res.invoiceNo} and deducted batch inventory.`
      );
      setSavedChallans(await listWholesaleChallansAction());
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to convert challan");
    } finally {
      setConvertingId(null);
    }
  };

  return (
    <div className="page space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink-200 pb-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-brand-50 border border-brand-200 flex items-center justify-center text-brand-700">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-ink-900">B2B Wholesale Challan &amp; Dispatch</h1>
            <p className="text-xs text-ink-500">
              Pick active B2B customers and FEFO batches, dispatch challans, and convert directly into GST B2B invoices.
            </p>
          </div>
        </div>
        <Link href="/dashboard/gst/e-invoice" className="btn btn-secondary btn-sm">
          E-Invoice &amp; GSTR-1 Portal
        </Link>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{errorMsg}</div>
      )}

      {savedMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {savedMsg}
          </span>
          <Link href="/dashboard/gst/e-invoice" className="font-semibold underline shrink-0">
            Open E-Invoice
          </Link>
        </div>
      )}

      <div className="card p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="label">Challan No *</label>
            <input className="input font-mono" value={challanNo} onChange={(e) => setChallanNo(e.target.value)} />
          </div>
          <div>
            <label className="label">Date</label>
            <input type="date" className="input" value={challanDate} onChange={(e) => setChallanDate(e.target.value)} />
          </div>
          <div>
            <label className="label">Select Saved Buyer</label>
            <select
              className="select text-xs"
              value={selectedCustomerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
            >
              <option value="">-- Pick or enter manually --</option>
              {sortedCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.gstin ? `(${c.gstin})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Buyer / Retailer *</label>
            <input
              className="input"
              placeholder="e.g. City Medical Agencies"
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Buyer GSTIN</label>
            <input
              className="input font-mono uppercase"
              placeholder="15-char B2B GSTIN"
              maxLength={15}
              value={buyerGstin}
              onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())}
            />
          </div>
          <div>
            <label className="label">Route / Salesman &amp; LR</label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                className="input text-xs"
                placeholder="Route"
                value={routeName}
                onChange={(e) => setRouteName(e.target.value)}
              />
              <input
                className="input text-xs font-mono"
                placeholder="LR No"
                value={lrNo}
                onChange={(e) => setLrNo(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Add Medicine / Active Batch Search Bar */}
        <div className="relative">
          <label className="label">Search Catalog &amp; Active Batches to Add Line</label>
          <div className="relative">
            <Search className="w-4 h-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={catalogQuery}
              onChange={(e) => {
                const next = e.target.value;
                setCatalogQuery(next);
                if (next.trim().length < 2) setCatalogResults([]);
              }}
              placeholder="Search medicine or salt name (min 2 chars) to pick real batch & PTR..."
              className="input pl-9 text-xs"
            />
            {searchingCatalog && (
              <Loader2 className="w-4 h-4 animate-spin text-ink-400 absolute right-3 top-1/2 -translate-y-1/2" />
            )}
          </div>
          {catalogResults.length > 0 && (
            <div className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-ink-200 bg-white shadow-md divide-y divide-ink-100 z-20">
              {catalogResults.map((m) => (
                <button
                  key={`${m.medicineId}-${m.batchId}`}
                  type="button"
                  onClick={() => handleAddCatalogMatch(m)}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-brand-50/50 flex items-center justify-between gap-4"
                >
                  <div>
                    <span className="font-semibold text-ink-900">{m.medicineName}</span>
                    {m.genericName && <span className="text-ink-400 ml-1.5">({m.genericName})</span>}
                    <div className="text-[11px] font-mono text-ink-500">
                      Batch: {m.batchNo} · Exp: {m.expiryDate} · On Hand: {m.qtyOnHand}
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="font-semibold text-ink-900">PTR {formatINR(m.ptrRatePaise)}</div>
                    <div className="text-[10.5px] text-ink-500">GST {(m.gstRateBp / 100).toFixed(0)}%</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-x-auto border border-ink-200 rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-ink-50 text-xs uppercase text-ink-500">
              <tr>
                <th className="p-2.5 text-left">Medicine</th>
                <th className="p-2.5 text-left">Batch</th>
                <th className="p-2.5 text-right w-24">Qty</th>
                <th className="p-2.5 text-right w-20">Free</th>
                <th className="p-2.5 text-right w-28">PTR (₹)</th>
                <th className="p-2.5 text-right w-24">Disc %</th>
                <th className="p-2.5 text-right w-24">GST %</th>
                <th className="p-2.5 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-xs text-ink-400">
                    Search above to pick an active medicine batch, or click &ldquo;Add Custom Line&rdquo;.
                  </td>
                </tr>
              ) : (
                lines.map((l, idx) => (
                  <tr key={`${l.medicineId}-${l.batchId || idx}`}>
                    <td className="p-2">
                      <input
                        className="input"
                        value={l.medicineName}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx].medicineName = e.target.value;
                          setLines(next);
                        }}
                      />
                    </td>
                    <td className="p-2">
                      <input
                        className="input font-mono"
                        value={l.batchNo}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx].batchNo = e.target.value;
                          setLines(next);
                        }}
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        className="input text-right font-mono"
                        value={l.qty}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx].qty = parseInt(e.target.value, 10) || 0;
                          setLines(next);
                        }}
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        className="input text-right font-mono"
                        value={l.freeQty}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx].freeQty = parseInt(e.target.value, 10) || 0;
                          setLines(next);
                        }}
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="0.01"
                        className="input text-right font-mono"
                        value={(l.ptrRatePaise / 100).toFixed(2)}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx].ptrRatePaise = Math.round((parseFloat(e.target.value) || 0) * 100);
                          setLines(next);
                        }}
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="0.5"
                        className="input text-right font-mono"
                        value={(l.discountBp / 100).toString()}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx].discountBp = Math.round((parseFloat(e.target.value) || 0) * 100);
                          setLines(next);
                        }}
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        className="input text-right font-mono"
                        value={(l.gstRateBp / 100).toString()}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx].gstRateBp = Math.round((parseFloat(e.target.value) || 0) * 100);
                          setLines(next);
                        }}
                      />
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                        className="text-rose-500 hover:text-rose-700"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                setLines([
                  ...lines,
                  {
                    medicineId: `custom-${lines.length + 1}`,
                    medicineName: "",
                    batchNo: "",
                    qty: 10,
                    freeQty: 0,
                    ptrRatePaise: 10000,
                    discountBp: 0,
                    gstRateBp: 1200,
                  },
                ])
              }
              className="btn btn-sm btn-ghost"
            >
              <Plus className="w-4 h-4" /> Add Custom Line
            </button>
            <input
              type="text"
              className="input input-sm text-xs w-40"
              placeholder="Salesman name (optional)"
              value={salesmanName}
              onChange={(e) => setSalesmanName(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-5 text-sm font-mono">
            <span>Taxable: <strong>{formatINR(summary.taxablePaise)}</strong></span>
            <span>GST: <strong>{formatINR(summary.gstPaise)}</strong></span>
            <span className="text-base">Grand Total: <strong>{formatINR(summary.grandTotalPaise)}</strong></span>
            {canCreate && (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveChallan}
                className="btn btn-primary btn-sm"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Challan
              </button>
            )}
          </div>
        </div>

        {summary.requiresEwayBill && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Consignment exceeds ₹50,000 — GST e-Way Bill generation is mandatory before dispatch.</span>
          </div>
        )}
      </div>

      {savedChallans.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-5 py-3 border-b border-ink-150 bg-ink-50/50 text-sm font-semibold">
            Saved Wholesale Challans ({savedChallans.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-ink-50 uppercase text-ink-500">
                <tr>
                  <th className="p-2.5 text-left">Challan No</th>
                  <th className="p-2.5 text-left">Date</th>
                  <th className="p-2.5 text-left">Buyer &amp; GSTIN</th>
                  <th className="p-2.5 text-left">Route / Salesman</th>
                  <th className="p-2.5 text-center">Status</th>
                  <th className="p-2.5 text-right">Total</th>
                  {canCreate && <th className="p-2.5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {savedChallans.map((c) => (
                  <tr key={c.id}>
                    <td className="p-2.5 font-mono font-semibold">{c.challanNo}</td>
                    <td className="p-2.5 font-mono">{c.challanDate}</td>
                    <td className="p-2.5">
                      <div className="font-medium text-ink-900">{c.buyerName}</div>
                      {c.buyerGstin && <div className="font-mono text-[10.5px] text-ink-500">{c.buyerGstin}</div>}
                    </td>
                    <td className="p-2.5 text-ink-500">{[c.routeName, c.salesmanName].filter(Boolean).join(" / ") || "—"}</td>
                    <td className="p-2.5 text-center">
                      <span
                        className={`badge text-[10.5px] uppercase ${
                          c.status === "invoiced"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="p-2.5 text-right font-mono font-semibold">{formatINR(c.grandTotal)}</td>
                    {canCreate && (
                      <td className="p-2.5 text-right">
                        {c.status === "open" ? (
                          <button
                            type="button"
                            disabled={convertingId === c.id}
                            onClick={() => handleConvertToInvoice(c.id)}
                            className="btn btn-secondary !py-1 !px-2.5 text-[11px] inline-flex items-center gap-1"
                          >
                            {convertingId === c.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <FileCheck2 className="w-3 h-3" />
                            )}
                            Convert to GST Invoice
                          </button>
                        ) : (
                          <Link
                            href="/dashboard/gst/e-invoice"
                            className="text-primary hover:underline font-medium"
                          >
                            View in GST
                          </Link>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
