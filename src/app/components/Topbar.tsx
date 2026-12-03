"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  ChevronRight,
  HelpCircle,
  Plus,
  Search,
  Menu,
  WifiOff,
  ArrowLeftRight,
} from "lucide-react";
import { LogoMark } from "./ui";
import { useShell } from "./ShellContext";
import { NotificationsPopover } from "./NotificationsPopover";

const LABELS: Record<string, string> = {
  dashboard: "Overview",
  inventory: "Item master",
  batches: "Batches & stock",
  quarantine: "Quarantine",
  conflicts: "Offline sync conflicts",
  stocktake: "Stocktake",
  transfers: "Stock transfers",
  import: "Bulk import",
  "marg-migration": "Marg migration",
  purchases: "Purchases",
  orders: "Purchase orders",
  central: "Central purchasing",
  reorder: "Reorder suggestions",
  returns: "Returns",
  "expiry-returns": "Expiry returns",
  sales: "Sales",
  pos: "New bill",
  register: "Cash register",
  "promise-orders": "Promise orders",
  wholesale: "Wholesale",
  gst: "GST",
  "e-invoice": "E-Invoice",
  "e-way-bill": "E-Way Bill",
  gstr2b: "GSTR-2B",
  "ims-and-tax": "IMS & Tax",
  reconciliation: "Reconciliation",
  inward: "Inward GST",
  outward: "Outward GST",
  rates: "GST rates",
  accounting: "Accounting",
  "day-book": "Day book",
  ledger: "Ledger",
  "trial-balance": "Trial balance",
  "profit-loss": "Profit & Loss",
  "balance-sheet": "Balance sheet",
  "cash-flow": "Cash flow",
  "bank-reconciliation": "Bank reconciliation",
  expenses: "Expenses",
  pdc: "PDC cheques",
  periods: "Accounting periods",
  "opening-balances": "Opening balances",
  "year-end": "Year-end closing",
  receivables: "Receivables",
  outstanding: "Outstanding",
  receipts: "Receipts",
  export: "Export",
  suppliers: "Suppliers",
  pay: "Pay supplier",
  customers: "Customers",
  credit: "Credit accounts",
  groups: "Family groups",
  loyalty: "Loyalty",
  privacy: "Privacy & consent",
  compliance: "Compliance",
  doctors: "Doctors",
  licenses: "Licenses",
  narcotics: "Narcotics",
  prescriptions: "Prescriptions",
  "schedule-h": "Schedule H",
  "schedule-h1": "Schedule H1",
  "schedule-x": "Schedule X",
  reports: "Reports",
  "business-analysis": "Business analysis",
  chain: "Chain reports",
  commissions: "Commissions",
  expiry: "Expiry report",
  "expiry-redistribution": "Expiry redistribution",
  "owner-pulse": "Owner pulse",
  "patient-doctor": "Patient & doctor",
  "pilot-reconcile": "Pilot reconciliation",
  "tb-register": "TB register",
  reminders: "Refill reminders",
  whatsapp: "WhatsApp",
  templates: "Templates",
  help: "Help Center",
  settings: "Settings",
  "api-keys": "API keys",
  audit: "Audit log",
  "control-room": "Control room",
  devices: "POS devices",
  "medical-reps": "Medical reps",
  printers: "Printers",
  profile: "Pharmacy profile",
  racks: "Racks & shelves",
  roles: "Roles & permissions",
  schemes: "Trade schemes",
  sms: "SMS settings",
  stores: "Stores",
  users: "Users",
  new: "New",
  return: "Return",
  print: "Print",
};

function formatBreadcrumbSegment(segment: string): string {
  if (LABELS[segment]) return LABELS[segment];
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(segment)) return "Details";
  return segment
    .split("-")
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

export function Topbar() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    toggleMobile,
    setCommandOpen,
    setShortcutsOpen,
    isOnline,
    currentStore,
  } = useShell();

  const isWarehouse = currentStore?.kind === "warehouse";
  const isPosTerminal = pathname === "/dashboard/sales/pos";

  // Global F2 shortcut for new POS bill (disabled when already on POS so POS Clear/New Bill handles F2)
  useEffect(() => {
    if (isPosTerminal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        if (!isWarehouse) {
          router.push("/dashboard/sales/pos");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, isWarehouse, isPosTerminal]);

  const segments = pathname.split("/").filter(Boolean);
  const crumbs = segments.map((seg, i) => ({
    href: "/" + segments.slice(0, i + 1).join("/"),
    label: formatBreadcrumbSegment(seg),
  }));

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 sm:gap-4 border-b border-ink-200/50 bg-white/60 px-3 sm:px-6 backdrop-blur-2xl print:hidden select-none">
      {/* Mobile Hamburger Menu Toggle */}
      <button
        type="button"
        onClick={toggleMobile}
        className="btn btn-ghost btn-icon lg:hidden text-ink-700"
        aria-label="Open mobile menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Brand logo mark on small screens */}
      <Link href="/dashboard" className="lg:hidden flex items-center" aria-label="Home">
        <LogoMark />
      </Link>

      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="flex items-center gap-1 text-[13px]">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (
              <li key={c.href} className="flex items-center gap-1 min-w-0">
                {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-300" />}
                {last ? (
                  <span className="truncate font-medium text-ink-900">{c.label}</span>
                ) : (
                  <Link
                    href={c.href}
                    className="truncate text-ink-500 transition-colors hover:text-ink-900"
                  >
                    {c.label}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Offline Status Sentinel Pill (POS has its own PosStatusChip) */}
      {!isOnline && !isPosTerminal && (
        <div
          role="alert"
          data-tooltip-title="Offline Billing Mode Active"
          data-tooltip="Network connection lost. You can continue billing in POS using cached stock and reserved invoice numbers; bills sync automatically when back online."
          data-tooltip-placement="bottom"
          className="flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-1 text-[11.5px] font-medium text-red-700 border border-red-200"
        >
          <WifiOff className="h-3.5 w-3.5 animate-pulse text-red-600" />
          <span className="hidden sm:inline">Offline Mode</span>
        </div>
      )}

      {/* Quick Search Trigger (Cmd+K) */}
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          className="flex h-8 w-9 sm:w-56 md:w-64 items-center justify-center sm:justify-start gap-2 rounded-md border border-ink-200 bg-ink-50/70 px-2 sm:px-2.5 text-[13px] text-ink-400 transition-colors hover:border-ink-300 hover:bg-white"
          data-tooltip-title="Command Palette"
          data-tooltip="Instantly search or jump to any screen, report, or action across MediFlow."
          data-tooltip-shortcut="⌘K"
          data-tooltip-placement="bottom"
          aria-label="Search or type a command"
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-ink-500" />
          <span className="hidden sm:inline flex-1 text-left truncate">
            Search or jump to…
          </span>
          <span className="kbd hidden sm:inline-flex text-[10px]">⌘K</span>
        </button>
      </div>

      {/* Action Controls */}
      <div className="flex items-center gap-1">
        {/* Help & Shortcuts Button */}
        <button
          type="button"
          onClick={() => setShortcutsOpen(true)}
          className="btn btn-ghost btn-icon text-ink-500 hover:text-ink-900"
          aria-label="Keyboard Shortcuts"
          data-tooltip-title="Keyboard Shortcuts Cheat Sheet"
          data-tooltip="View all POS counter and global ERP hotkeys for fast keyboard-only operation."
          data-tooltip-shortcut="?"
          data-tooltip-placement="bottom"
        >
          <HelpCircle className="h-4 w-4" />
        </button>

        {/* Notifications Popover */}
        <NotificationsPopover />

        {/* New POS Bill Action (hidden when already on POS counter) */}
        {!isPosTerminal && (isWarehouse ? (
          <Link
            href="/dashboard/inventory/transfers/new"
            className="btn btn-primary btn-sm ml-1 shrink-0"
            data-tooltip-title="Create Stock Transfer"
            data-tooltip="Dispatch medicine batches from this warehouse to a retail branch with a challan."
            data-tooltip-placement="bottom"
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span className="hidden sm:inline">Transfer stock</span>
          </Link>
        ) : (
          <Link
            href="/dashboard/sales/pos"
            className="btn btn-primary btn-sm ml-1 shrink-0"
            data-tooltip-title="New POS Counter Bill"
            data-tooltip="Open the high-speed retail billing terminal to scan items and print receipts."
            data-tooltip-shortcut="F2"
            data-tooltip-placement="bottom"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New bill</span>
            <span className="kbd hidden md:inline-flex !border-white/20 !bg-white/10 !text-white/80 !shadow-none text-[10px]">
              F2
            </span>
          </Link>
        ))}
      </div>
    </header>
  );
}
