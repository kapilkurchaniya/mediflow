import { getBatches, getBatchesSummary } from "@/app/actions/stock";
import { getCategories, getTenantSaltSuggestions } from "@/app/actions/inventory";
import { getRacks } from "@/app/actions/racks";
import { MedicineCatalogFilterBar } from "../_components/MedicineCatalogFilterBar";
import { Plus, Boxes, IndianRupee, Layers, CalendarClock } from "lucide-react";
import Link from "next/link";
import clsx from "clsx";
import { PageHeader, StatCard, EmptyState, TableWrapper } from "@/app/components/ui";
import { Pagination } from "@/app/components/Pagination";
import { formatINR, formatNumber, daysUntil } from "@/lib/format";
import { ExpiryDateFilter } from "@/app/components/ExpiryDateFilter";
import { resolveExpiryDateRange } from "@/lib/date-range";
import { ExportButton } from "@/app/components/ExportButton";
import { requirePagePermission, can } from "@/server/rbac";
import { canViewCost } from "@/server/redact";
import { getCachedTenantStores } from "@/server/domain/stores/cached";
import { BackfillPtrBanner } from "./BackfillPtrBanner";
import { EditBatchButton } from "./EditBatchModal";
import { PrintBarcodeLabelButton } from "./_components/PrintBarcodeLabelButton";
import { BatchSupplierHistoryButton } from "./_components/BatchSupplierHistoryButton";
import { StockOcrButton } from "./_components/StockOcrButton";
import { BatchCsvImportButton } from "./_components/BatchCsvImportButton";
import { BatchesDropWrapper } from "./_components/BatchesDropWrapper";

export const metadata = { title: "Batches & stock" };

function ExpiryBadge({ date }: { date: string }) {
  const d = daysUntil(date);
  const label = new Date(date).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
  if (d < 0) return <span className="badge badge-danger">Expired · {label}</span>;
  if (d <= 30) return <span className="badge badge-danger badge-dot">{label} · {d}d</span>;
  if (d <= 90) return <span className="badge badge-warning badge-dot">{label} · {d}d</span>;
  return <span className="text-ink-600 num">{label}</span>;
}

export default async function BatchesPage({
  searchParams,
}: {
  searchParams: Promise<{
    nearExpiry?: string;
    range?: string;
    from?: string;
    to?: string;
    medicineId?: string;
    segment?: string;
    molecule?: string;
    categoryId?: string;
    rackId?: string;
    page?: string;
  }>;
}) {
  const ctx = await requirePagePermission("inventory.view");
  const canAdjust = can(ctx, "inventory.adjust");
  const allowCost = canViewCost(ctx);
  const { nearExpiry, range, from, to, medicineId, segment, molecule, categoryId, rackId, page: pageStr } = await searchParams;
  const isNearExpiry = nearExpiry === "true";
  const dateRange = resolveExpiryDateRange({ range, from, to });
  const page = Math.max(1, parseInt(pageStr || "1", 10));
  const PAGE_SIZE = 50;
  const offset = (page - 1) * PAGE_SIZE;

  const [batches, summary, categories, racks, tenantStores, extraSalts] = await Promise.all([
    getBatches({
      nearExpiryOnly: isNearExpiry,
      from: dateRange.from,
      to: dateRange.to,
      medicineId: medicineId || null,
      segment: segment || null,
      molecule: molecule || null,
      categoryId: categoryId || null,
      rackId: rackId || null,
      limit: PAGE_SIZE,
      offset,
    }),
    getBatchesSummary({
      nearExpiryOnly: isNearExpiry,
      from: dateRange.from,
      to: dateRange.to,
      medicineId: medicineId || null,
      segment: segment || null,
      molecule: molecule || null,
      categoryId: categoryId || null,
      rackId: rackId || null,
    }),
    getCategories(),
    getRacks(),
    getCachedTenantStores(ctx.tenantId),
    canAdjust ? getTenantSaltSuggestions() : Promise.resolve([]),
  ]);
  const activeStoreName = tenantStores.find((s) => s.id === ctx.storeId)?.name || "MediFlow Pharmacy";

  const getEffectivePtr = (b: (typeof batches)[0]["batch"], m: (typeof batches)[0]["medicine"]) => {
    const upp = Math.max(1, m.unitsPerPack || 1);
    if (b.purchaseRate > 0) return b.purchaseRate;
    if (m.purchasePrice > 0) return Math.round(m.purchasePrice / upp);
    if (b.mrp > 0) return Math.round((b.mrp * 0.8) / upp);
    if (m.mrp > 0) return Math.round((m.mrp * 0.8) / upp);
    return 0;
  };

  const { totalCount, totalUnits, totalValuation, zeroRateCount, expiringCount } = summary;

  return (
    <BatchesDropWrapper>
      <div className="page space-y-6">
        <PageHeader
          title="Batches & stock"
          description="Batch-level stock on hand, expiry exposure and valuation. Drag & drop a CSV, PDF, or bill photo anywhere to import."
          actions={
            <>
              <ExportButton
                endpoint="/api/export/batches"
                from={dateRange.from}
                to={dateRange.to}
              />
              <StockOcrButton />
              <BatchCsvImportButton />
              <Link href="/dashboard/inventory/batches/new" className="btn btn-primary">
                <Plus /> Opening stock
              </Link>
            </>
          }
        />

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard
          label="Active batches"
          value={formatNumber(totalCount)}
          icon={Layers}
          footnote={`${formatNumber(totalUnits)} units on hand`}
        />
        <StatCard
          label="Stock valuation"
          value={formatINR(totalValuation)}
          icon={IndianRupee}
          tone="brand"
          footnote={zeroRateCount > 0 ? "Includes estimated PTR (80% MRP)" : "At purchase rate (PTR)"}
        />
        <StatCard
          label="Expiring ≤ 90 days"
          value={formatNumber(expiringCount)}
          icon={CalendarClock}
          tone={expiringCount > 0 ? "danger" : "neutral"}
          footnote="Plan returns or discounts early"
        />
      </section>

      {/* Auto-sync PTR Banner if any batches have zero purchase rate */}
      {zeroRateCount > 0 && <BackfillPtrBanner zeroCount={zeroRateCount} />}

      {/* Expiry Date Filter Bar */}
      <div className="card px-4 py-3 bg-white/70 backdrop-blur-xs">
        <div className="mb-2 text-[12px] font-medium text-ink-500">Filter by expiry date:</div>
        <ExpiryDateFilter />
      </div>

      <div className="card overflow-hidden">
        <MedicineCatalogFilterBar
          basePath="/dashboard/inventory/batches"
          segment={segment || "all"}
          molecule={molecule || ""}
          categoryId={categoryId || ""}
          rackId={rackId || ""}
          categories={categories}
          racks={racks}
          preservedParams={{
            nearExpiry: isNearExpiry ? "true" : undefined,
            range: range || undefined,
            from: from || undefined,
            to: to || undefined,
            medicineId: medicineId || undefined,
          }}
        />
        <div className="flex items-center justify-between gap-3 border-b border-ink-150 px-4 py-3">
          <div className="inline-flex rounded-md border border-ink-200 bg-ink-50 p-0.5" role="tablist">
            <Link
              href="/dashboard/inventory/batches"
              role="tab"
              aria-selected={!isNearExpiry}
              className={clsx(
                "rounded px-3 py-1 text-[12.5px] font-medium transition-colors",
                !isNearExpiry ? "bg-white text-ink-900 shadow-xs" : "text-ink-500 hover:text-ink-800",
              )}
            >
              All batches
            </Link>
            <Link
              href="/dashboard/inventory/batches?nearExpiry=true"
              role="tab"
              aria-selected={isNearExpiry}
              className={clsx(
                "rounded px-3 py-1 text-[12.5px] font-medium transition-colors",
                isNearExpiry ? "bg-white text-ink-900 shadow-xs" : "text-ink-500 hover:text-ink-800",
              )}
            >
              Near expiry
            </Link>
          </div>
          <span className="text-[12.5px] text-ink-500 num">
            {medicineId && (
              <Link href="/dashboard/inventory/batches" className="mr-3 text-brand-700 hover:underline font-sans">
                Clear medicine filter &times;
              </Link>
            )}
            {formatNumber(totalCount)} rows
          </span>
        </div>

        {batches.length > 0 ? (
          <TableWrapper>
            <table className="data-table data-table-sticky min-w-[850px]">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Batch</th>
                  <th>Expiry</th>
                  <th className="text-right">PTR</th>
                  <th className="text-right">MRP</th>
                  <th className="text-right">Value</th>
                  <th className="text-right">On hand</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {batches.map(({ batch, medicine }) => {
                  const effectivePtr = getEffectivePtr(batch, medicine);
                  return (
                    <tr key={batch.id}>
                      <td>
                        <div className="cell-primary">{medicine.name}</div>
                        {medicine.genericName && (
                          <div className="cell-sub text-ink-500">{medicine.genericName}</div>
                        )}
                        <div className="cell-sub capitalize">
                          {medicine.unit}
                          {medicine.packSize ? ` · ${medicine.packSize}` : ""}
                        </div>
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[12.5px] text-ink-800">{batch.batchNo}</span>
                          {batch.status === "hold" && (
                            <span className="badge badge-danger !text-[10px] !px-1.5">Hold</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <ExpiryBadge date={batch.expiryDate} />
                      </td>
                      <td className="text-right num text-ink-600">
                        {allowCost ? (
                          <>
                            {formatINR(effectivePtr)}
                            {batch.purchaseRate === 0 && effectivePtr > 0 && (
                              <span
                                className="ml-1 text-[10.5px] font-medium text-amber-600 cursor-help"
                                title="Estimated PTR based on standard 80% MRP"
                              >
                                est.
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-ink-400">—</span>
                        )}
                      </td>
                      <td className="text-right num text-ink-900">{formatINR(batch.mrp)}</td>
                      <td className="text-right num text-ink-600 font-medium">
                        {allowCost ? formatINR(batch.qtyOnHand * effectivePtr) : <span className="text-ink-400">—</span>}
                      </td>
                      <td className="text-right">
                        <span
                          className={clsx(
                            "num text-[13px] font-semibold",
                            batch.qtyOnHand > 0 ? "text-ink-900" : "text-red-600",
                          )}
                        >
                          {medicine.unitsPerPack > 1
                            ? `${Math.floor(batch.qtyOnHand / medicine.unitsPerPack)} ${medicine.packUnit}s + ${batch.qtyOnHand % medicine.unitsPerPack} ${medicine.looseUnit}s`
                            : formatNumber(batch.qtyOnHand)}
                        </span>
                        {medicine.unitsPerPack > 1 && (
                          <div className="cell-sub font-mono">{formatNumber(batch.qtyOnHand)} {medicine.looseUnit}s</div>
                        )}
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1 justify-end">
                          <BatchSupplierHistoryButton medicineId={medicine.id} medicineName={medicine.name} />
                          <PrintBarcodeLabelButton
                            storeName={activeStoreName}
                            medicineName={medicine.name}
                            batchNo={batch.batchNo}
                            expiryDate={batch.expiryDate}
                            mrpPaise={batch.mrp ?? 0}
                            barcode={medicine.barcode ?? batch.batchNo}
                          />
                          {canAdjust && (
                            <EditBatchButton
                              canViewCost={allowCost}
                              extraSalts={extraSalts}
                              batch={{
                                id: batch.id,
                                batchNo: batch.batchNo,
                                expiryDate: batch.expiryDate,
                                purchaseRate: batch.purchaseRate,
                                mrp: batch.mrp,
                                saleRate: batch.saleRate,
                                qtyOnHand: batch.qtyOnHand,
                                status: batch.status,
                                medicineName: medicine.name,
                                genericName: medicine.genericName,
                                unitsPerPack: medicine.unitsPerPack,
                                packUnit: medicine.packUnit,
                                looseUnit: medicine.looseUnit,
                              }}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrapper>
        ) : (
          <EmptyState
            icon={Boxes}
            title={isNearExpiry ? "Nothing expiring soon" : "No stock recorded yet"}
            description={
              isNearExpiry
                ? "No batch with stock on hand expires within the next 90 days."
                : "Record opening stock, post a purchase GRN, or bulk-import your current stock list."
            }
            action={
              !isNearExpiry && (
                <div className="flex gap-2">
                  <BatchCsvImportButton size="sm" />
                  <Link href="/dashboard/inventory/batches/new" className="btn btn-primary btn-sm">
                    <Plus /> Opening stock
                  </Link>
                </div>
              )
            }
          />
        )}
      </div>
      {totalCount > PAGE_SIZE && (
        <Pagination
          currentPage={page}
          pageSize={PAGE_SIZE}
          totalCount={totalCount}
          basePath="/dashboard/inventory/batches"
          queryParams={{
            ...(isNearExpiry ? { nearExpiry: "true" } : {}),
            ...(range ? { range } : {}),
            ...(from ? { from } : {}),
            ...(to ? { to } : {}),
            ...(medicineId ? { medicineId } : {}),
            ...(segment ? { segment } : {}),
            ...(molecule ? { molecule } : {}),
            ...(categoryId ? { categoryId } : {}),
            ...(rackId ? { rackId } : {}),
          }}
          itemLabel="batches"
        />
      )}
    </div>
    </BatchesDropWrapper>
  );
}
