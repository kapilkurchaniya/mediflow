import {
  IndianRupee,
  PackageOpen,
  CalendarClock,
  ReceiptText,
  ScanLine,
  FileInput,
  Upload,
  UserPlus,
  ArrowUpRight,
  ChevronRight,
  ArrowLeftRight,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { format } from "date-fns";
import { getDashboardStats } from "@/app/actions/dashboard";
import { PageHeader, StatCard, EmptyState, Avatar } from "@/app/components/ui";
import { formatINR, formatNumber } from "@/lib/format";
import { DateRangeFilter } from "@/app/components/DateRangeFilter";
import { resolveDateRange } from "@/lib/date-range";
import { requirePagePermission } from "@/server/rbac";
import { getAllStoreLicenseAlerts } from "@/server/domain/compliance/license-tracker";

export const metadata = { title: "Overview" };

function greeting() {
  const istHour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hour12: false,
    }).format(new Date()),
  );
  if (istHour < 12) return "Good morning";
  if (istHour < 17) return "Good afternoon";
  return "Good evening";
}

const QUICK_ACTIONS = [
  { href: "/dashboard/sales/pos", label: "New bill", desc: "Open the POS counter", icon: ScanLine, kbd: "F2" },
  { href: "/dashboard/purchases/new", label: "Record purchase", desc: "Post a supplier GRN", icon: FileInput },
  { href: "/dashboard/import?tab=quick", label: "Import stock", desc: "Upload a CSV / Excel export", icon: Upload },
  { href: "/dashboard/customers/new", label: "Add customer", desc: "Create a credit account", icon: UserPlus },
];

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const ctx = await requirePagePermission("dashboard.view");
  const { range, from, to } = await searchParams;
  const dateRange = resolveDateRange({ range, from, to });
  const { getCachedTenantStores } = await import("@/server/domain/stores/cached");
  const [stats, tenantStores, licenseAlerts] = await Promise.all([
    getDashboardStats(dateRange),
    getCachedTenantStores(ctx.tenantId).catch(() => []),
    getAllStoreLicenseAlerts(ctx.tenantId).catch(() => []),
  ]);
  const firstName = ctx.user.name?.split(" ")[0] ?? "there";
  const avgBill = stats.todayCount > 0 ? Math.round(stats.todaySales / stats.todayCount) : 0;
  const attention = stats.lowStockCount + stats.expiringSoonCount;
  const isFiltered = Boolean((range && range !== "today") || from || to);
  const revenueLabel = range === "today" || !isFiltered ? "Today’s revenue" : "Period revenue";
  const currentStoreRow = tenantStores.find((s) => s.id === ctx.storeId);
  const isWarehouse = currentStoreRow?.kind === "warehouse";

  const quickActions = isWarehouse
    ? [
        { href: "/dashboard/inventory/transfers/new", label: "Transfer stock", desc: "Dispatch to retail branch", icon: ArrowLeftRight },
        { href: "/dashboard/purchases/new", label: "Record purchase", desc: "Post a supplier GRN", icon: FileInput },
        { href: "/dashboard/import?tab=quick", label: "Import stock", desc: "Upload a CSV / Excel export", icon: Upload },
        { href: "/dashboard/inventory/batches", label: "Stock batches", desc: "View warehouse lot balances", icon: PackageOpen },
      ]
    : QUICK_ACTIONS;

  const criticalOrUrgentAlerts = licenseAlerts.filter(
    (a) => a.urgency === "critical" || a.urgency === "urgent"
  );

  const eyebrowDate = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  return (
    <div className="page space-y-6">
      <PageHeader
        eyebrow={eyebrowDate}
        title={`${greeting()}, ${firstName}`}
        description={isWarehouse ? "Here’s what’s happening at your warehouse." : "Here’s what’s happening at your store."}
        actions={
          isWarehouse ? (
            <>
              <Link href="/dashboard/purchases/new" className="btn btn-secondary">
                <FileInput /> Record purchase
              </Link>
              <Link href="/dashboard/inventory/transfers/new" className="btn btn-primary">
                <ArrowLeftRight /> Transfer stock
              </Link>
            </>
          ) : (
            <>
              <Link href="/dashboard/purchases/new" className="btn btn-secondary">
                <FileInput /> Record purchase
              </Link>
              <Link href="/dashboard/sales/pos" className="btn btn-primary">
                <ScanLine /> New bill
              </Link>
            </>
          )
        }
      />

      {/* Statutory Regulatory License Alert Banner */}
      {criticalOrUrgentAlerts.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50/90 p-4 text-rose-900 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-rose-900">
                Statutory Regulatory Alert (Drugs & Cosmetics Rules 1945)
              </p>
              <p className="text-xs text-rose-700">
                {criticalOrUrgentAlerts.length} license{criticalOrUrgentAlerts.length > 1 ? "s" : ""} or registered pharmacist credential{criticalOrUrgentAlerts.length > 1 ? "s" : ""} have expired or are expiring within 30 days.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/compliance/licenses"
            className="btn btn-sm bg-rose-600 text-white hover:bg-rose-700 border-transparent shrink-0"
          >
            Review Renewals <ChevronRight className="h-3.5 w-3.5 ml-1" />
          </Link>
        </div>
      )}

      {/* Date Filter Bar */}
      <div className="card px-4 py-3 bg-white/70 backdrop-blur-xs">
        {/* F2 stays "new bill" on the home screen (Marg habit), so this filter does not claim it. */}
        <DateRangeFilter dateRangeKey={false} />
      </div>

      {/* KPIs */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Key metrics">
        <StatCard
          label={revenueLabel}
          value={formatINR(stats.todaySales)}
          icon={IndianRupee}
          tone="brand"
          footnote={
            <span className="inline-flex items-center gap-1">
              <span className="font-medium text-ink-700 num">{formatNumber(stats.todayCount)}</span> {isFiltered ? "invoices in period" : "invoices raised"}
            </span>
          }
        />
        <StatCard
          label="Average bill value"
          value={formatINR(avgBill)}
          icon={ReceiptText}
          tone="info"
          footnote="Across all payment modes"
        />
        <StatCard
          label="Low-stock items"
          value={formatNumber(stats.lowStockCount)}
          icon={PackageOpen}
          tone={stats.lowStockCount > 0 ? "warning" : "neutral"}
          href="/dashboard/purchases/reorder"
          footnote={
            <span className="inline-flex items-center gap-1 group-hover:text-ink-700">
              View smart reorder suggestions <ArrowUpRight className="h-3 w-3" />
            </span>
          }
        />
        <StatCard
          label="Expiring ≤ 90 days"
          value={formatNumber(stats.expiringSoonCount)}
          icon={CalendarClock}
          tone={stats.expiringSoonCount > 0 ? "danger" : "neutral"}
          href="/dashboard/inventory/batches?nearExpiry=true"
          footnote={
            <span className="inline-flex items-center gap-1 group-hover:text-ink-700">
              Batches with stock on hand <ArrowUpRight className="h-3 w-3" />
            </span>
          }
        />
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Recent sales */}
        <div className="card xl:col-span-2 overflow-hidden">
          <div className="card-header">
            <div>
              <h2 className="card-title">Recent invoices</h2>
              <p className="text-[12.5px] text-ink-500">Latest 5 bills from this store</p>
            </div>
            <Link href="/dashboard/sales" className="btn btn-ghost btn-sm">
              View all <ChevronRight />
            </Link>
          </div>

          {stats.recentSales.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Customer</th>
                    <th>Time</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentSales.map((sale) => {
                    const name = sale.customerName || "Walk-in customer";
                    return (
                      <tr key={sale.id}>
                        <td>
                          <span className="font-mono text-[12.5px] font-medium text-ink-900">{sale.invoiceNo}</span>
                        </td>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <Avatar name={name} size="sm" />
                            <span className="text-ink-800">{name}</span>
                          </div>
                        </td>
                        <td className="text-ink-500 num">{format(new Date(sale.createdAt), "d MMM, hh:mm a")}</td>
                        <td className="text-right font-medium text-ink-900 num">{formatINR(sale.totalAmount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={ReceiptText}
              title="No invoices yet"
              description="Bills you raise from the POS counter will appear here in real time."
              action={
                <Link href="/dashboard/sales/pos" className="btn btn-primary btn-sm">
                  <ScanLine /> Raise first bill
                </Link>
              }
            />
          )}
        </div>

        <div className="space-y-6">
          {/* Attention */}
          <div className="card overflow-hidden">
            <div className="card-header">
              <h2 className="card-title">Needs attention</h2>
              {attention > 0 ? (
                <span className="badge badge-warning num">{attention} open</span>
              ) : (
                <span className="badge badge-success badge-dot">All clear</span>
              )}
            </div>
            <ul className="divide-y divide-ink-100">
              <li>
                <Link
                  href="/dashboard/purchases/reorder"
                  className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-ink-50/70"
                >
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <span className="flex-1 text-[13px] text-ink-700">Items below reorder level</span>
                  <span className="text-[13px] font-semibold text-ink-900 num">{stats.lowStockCount}</span>
                  <ChevronRight className="h-4 w-4 text-ink-300" />
                </Link>
              </li>
              <li>
                <Link
                  href="/dashboard/inventory/batches?nearExpiry=true"
                  className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-ink-50/70"
                >
                  <span className="h-2 w-2 rounded-full bg-red-500" />
                  <span className="flex-1 text-[13px] text-ink-700">Batches expiring in 90 days</span>
                  <span className="text-[13px] font-semibold text-ink-900 num">{stats.expiringSoonCount}</span>
                  <ChevronRight className="h-4 w-4 text-ink-300" />
                </Link>
              </li>
            </ul>
          </div>

          {/* Quick actions */}
          <div className="card overflow-hidden">
            <div className="card-header">
              <h2 className="card-title">Quick actions</h2>
            </div>
            <ul className="p-2">
              {quickActions.map(({ href, label, desc, icon: Icon, kbd }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-ink-50"
                  >
                    <span className="grid h-8 w-8 place-items-center rounded-md border border-ink-150 bg-white text-ink-500 shadow-xs transition-colors group-hover:border-brand-200 group-hover:text-brand-600">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium text-ink-900">{label}</span>
                      <span className="block text-[12px] text-ink-500">{desc}</span>
                    </span>
                    {kbd ? (
                      <span className="kbd">{kbd}</span>
                    ) : (
                      <ChevronRight className="h-4 w-4 text-ink-300 transition-transform group-hover:translate-x-0.5" />
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
