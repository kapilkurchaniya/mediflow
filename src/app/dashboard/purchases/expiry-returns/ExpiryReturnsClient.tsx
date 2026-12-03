"use client";

import { useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/app/components/ui";
import { formatINR } from "@/lib/format";
import {
  AlertTriangle,
  RotateCcw,
  Search,
  Filter,
  Truck,
  ArrowRight,
  Clock,
  CheckCircle2,
} from "lucide-react";
import type { ExpiryReturnCandidate } from "@/server/domain/purchasing/purchase-returns";

interface ExpiryReturnsClientProps {
  candidates: ExpiryReturnCandidate[];
}

export function ExpiryReturnsClient({ candidates }: ExpiryReturnsClientProps) {
  const [search, setSearch] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "expired" | "near_expiry">("all");

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  const suppliers = Array.from(
    new Map(
      candidates
        .filter((c) => c.supplierId && c.supplierName)
        .map((c) => [c.supplierId!, c.supplierName!])
    ).entries()
  );

  const filtered = candidates.filter((c) => {
    const isExpired = c.expiryDate <= today;
    if (statusFilter === "expired" && !isExpired) return false;
    if (statusFilter === "near_expiry" && isExpired) return false;

    if (selectedSupplier !== "all" && c.supplierId !== selectedSupplier) {
      return false;
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      const match =
        c.medicineName.toLowerCase().includes(q) ||
        c.batchNo.toLowerCase().includes(q) ||
        (c.supplierName && c.supplierName.toLowerCase().includes(q)) ||
        (c.purchaseNo && c.purchaseNo.toLowerCase().includes(q));
      if (!match) return false;
    }

    return true;
  });

  const totalReclaimValue = filtered.reduce(
    (acc, c) => acc + c.qtyOnHand * c.purchaseRate,
    0
  );
  const totalUnits = filtered.reduce((acc, c) => acc + c.qtyOnHand, 0);

  // Count distinct linked suppliers in the filtered list so KPI matches the supplier filter
  const linkedSupplierIds = new Set(
    filtered.map((c) => c.supplierId).filter((id): id is string => Boolean(id)),
  );
  const unlinkedCount = filtered.filter((c) => !c.supplierId).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expiry Returns & Stock Recovery"
        description="Identify near-expiry and expired stock to generate vendor debit notes before cutoff deadlines"
        actions={
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/purchases/returns"
              className="btn btn-secondary inline-flex items-center gap-1.5 text-xs"
            >
              <RotateCcw className="h-4 w-4" />
              View Debit Notes
            </Link>
            <Link
              href="/dashboard/purchases/returns/new"
              className="btn btn-primary inline-flex items-center gap-1.5 text-xs"
            >
              New Debit Note
            </Link>
          </div>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-4">
          <span className="text-xs font-medium text-ink-500 uppercase tracking-wider">
            Eligible Batches
          </span>
          <p className="mt-2 text-2xl font-bold num text-ink-900">{filtered.length}</p>
          <span className="text-xs text-ink-500 mt-1 block">
            {totalUnits} units across inventory
          </span>
        </div>

        <div className="card p-4">
          <span className="text-xs font-medium text-ink-500 uppercase tracking-wider">
            Estimated Reclaim Value
          </span>
          <p className="mt-2 text-2xl font-bold num text-amber-700">
            {formatINR(totalReclaimValue)}
          </p>
          <span className="text-xs text-ink-500 mt-1 block">
            Based on purchase cost rate
          </span>
        </div>

        <div className="card p-4">
          <span className="text-xs font-medium text-ink-500 uppercase tracking-wider">
            Vendors With Expired Stock
          </span>
          <p className="mt-2 text-2xl font-bold num text-blue-700">
            {linkedSupplierIds.size}
          </p>
          <span className="text-xs text-ink-500 mt-1 block">
            {unlinkedCount > 0
              ? `Eligible for supplier return (${unlinkedCount} direct / unlinked)`
              : "Eligible for supplier return"}
          </span>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-400" />
          <input
            type="text"
            placeholder="Search by medicine, batch number, or supplier..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input pl-9 w-full text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Filter className="h-4 w-4 text-ink-400 shrink-0" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | "expired" | "near_expiry")}
            aria-label="Filter by expiry status"
            className="input text-xs w-auto min-w-[200px]"
          >
            <option value="all">All (Expired &amp; Next 60d)</option>
            <option value="expired">Expired Only</option>
            <option value="near_expiry">Near Expiry Only</option>
          </select>

          <select
            value={selectedSupplier}
            onChange={(e) => setSelectedSupplier(e.target.value)}
            aria-label="Filter by supplier"
            className="input text-xs w-auto min-w-[180px]"
          >
            <option value="all">All Suppliers ({suppliers.length})</option>
            {suppliers.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Batches Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-ink-50 border-b border-ink-150 text-xs font-medium text-ink-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Medicine &amp; Batch</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Expiry Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">In Stock</th>
                <th className="px-4 py-3 text-right">Purchase Rate</th>
                <th className="px-4 py-3 text-right">Reclaim Value</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-150">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-ink-500">
                    <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600 mb-2" />
                    <p className="font-medium text-ink-900">No expired or near-expiry batches found</p>
                    <p className="text-xs mt-1">All inventory batches are well within expiry limits.</p>
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const isExpired = item.expiryDate <= today;
                  const value = item.qtyOnHand * item.purchaseRate;

                  return (
                    <tr key={item.batchId} className="hover:bg-ink-50/60">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-ink-900 block">
                          {item.medicineName}
                        </span>
                        <span className="text-xs font-mono text-ink-500">
                          Batch: {item.batchNo}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="font-medium text-ink-800 flex items-center gap-1 flex-wrap">
                          <Truck className="h-3 w-3 text-ink-400 shrink-0" />
                          {item.supplierName || "Direct / Local"}
                          {item.isPendingSupplier && (
                            <span className="badge badge-warning text-[10px]">
                              Unregistered
                            </span>
                          )}
                        </span>
                        {item.purchaseNo && (
                          <span className="text-[11px] text-ink-500 block num">
                            GRN: {item.purchaseNo}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs num font-semibold text-ink-800 whitespace-nowrap">
                        {item.expiryDate}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {isExpired ? (
                          <span className="badge badge-danger font-semibold text-[11px]">
                            Expired
                          </span>
                        ) : (
                          <span className="badge badge-warning font-semibold text-[11px]">
                            Near Expiry
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold num text-ink-900">
                        {item.qtyOnHand}
                      </td>
                      <td className="px-4 py-3 text-right num text-xs text-ink-700">
                        {formatINR(item.purchaseRate)}
                      </td>
                      <td className="px-4 py-3 text-right num font-semibold text-amber-700">
                        {formatINR(value)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {item.purchaseId ? (
                          <Link
                            href={`/dashboard/purchases/returns/new?purchaseId=${item.purchaseId}`}
                            className="btn btn-secondary !py-1 !px-2.5 text-xs inline-flex items-center gap-1"
                          >
                            Return
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        ) : (
                          <Link
                            href="/dashboard/purchases/returns/new"
                            className="btn btn-secondary !py-1 !px-2.5 text-xs inline-flex items-center gap-1"
                          >
                            Return
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
