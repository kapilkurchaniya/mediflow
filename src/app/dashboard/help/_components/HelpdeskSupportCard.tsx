import React from "react";
import Link from "next/link";
import {
  BookMarked,
  Keyboard,
  MailCheck,
  Printer,
  SlidersHorizontal,
  Scale,
  ArrowRight,
} from "lucide-react";

const SHORTCUTS = [
  { keys: "F2", label: "Open POS Billing" },
  { keys: "Ctrl + J", label: "Ask MediFlow AI" },
  { keys: "Ctrl + K", label: "Command Palette" },
  { keys: "F4 – F7", label: "Accounting Vouchers" },
];

const DIAGNOSTIC_LINKS = [
  {
    href: "/dashboard/settings/email",
    label: "Email & Delivery Logs",
    icon: MailCheck,
  },
  {
    href: "/dashboard/settings/printers",
    label: "Printers & Templates",
    icon: Printer,
  },
  {
    href: "/dashboard/reports/pilot-reconcile",
    label: "Daily ERP Reconcile",
    icon: Scale,
  },
  {
    href: "/dashboard/settings",
    label: "Tooltip Preferences",
    icon: SlidersHorizontal,
  },
];

export function HelpdeskSupportCard() {
  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* User Manual CTA */}
      <div className="rounded-xl border border-ink-150 bg-white p-4 shadow-2xs flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700">
            <BookMarked className="h-4 w-4" />
            Complete User Manual
          </div>
          <p className="text-xs text-ink-600 leading-relaxed">
            View all MediFlow chapters in one structured binder—ready to print or save as a PDF for counter staff training.
          </p>
        </div>
        <Link
          href="/dashboard/help/manual"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-xs font-semibold text-white hover:bg-primary-700 transition-colors"
        >
          Open Printable User Manual
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Counter Keyboard Shortcuts */}
      <div className="rounded-xl border border-ink-150 bg-white p-4 shadow-2xs space-y-2.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-800">
          <Keyboard className="h-4 w-4 text-primary-600" />
          Counter Keyboard Shortcuts
        </div>
        <div className="grid grid-cols-2 gap-2">
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              className="flex items-center justify-between gap-2 rounded-lg border border-ink-100 bg-ink-50/60 px-2.5 py-1.5"
            >
              <span className="text-[11px] text-ink-700 truncate">{s.label}</span>
              <kbd className="rounded border border-ink-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-800 shrink-0">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>

      {/* Helpdesk Quick Diagnostics */}
      <div className="rounded-xl border border-ink-150 bg-white p-4 shadow-2xs space-y-2.5">
        <div className="text-xs font-semibold text-ink-800">
          Helpdesk Quick Diagnostics
        </div>
        <div className="grid grid-cols-2 gap-2">
          {DIAGNOSTIC_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center gap-2 rounded-lg border border-ink-150 bg-white px-2.5 py-2 text-[11.5px] font-medium text-ink-700 hover:border-primary-200 hover:bg-primary-50/40 hover:text-primary-700 transition-colors"
              >
                <Icon className="h-3.5 w-3.5 text-primary-600 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
