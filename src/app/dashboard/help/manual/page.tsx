import React from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, CheckCircle2, HelpCircle, Lightbulb } from "lucide-react";
import {
  getAllHelpArticles,
  type HelpArticle,
  type HelpCategory,
} from "@/server/domain/help/catalog";
import { PrintManualButton } from "./PrintManualButton";

export const metadata = {
  title: "Complete User Manual | MediFlow",
  description:
    "Printable MediFlow pharmacy operations user manual covering POS billing, inventory, GST, accounting, compliance, email/SMTP, and offline continuity.",
};

const CATEGORY_ORDER: Array<{ id: HelpCategory; title: string; subtitle: string }> = [
  {
    id: "billing",
    title: "Module 1 — Counter Billing, Returns & Loyalty",
    subtitle: "Fast retail POS checkout, split tender, credit notes, customer udhaar & discounts.",
  },
  {
    id: "inventory",
    title: "Module 2 — Inventory, Batches, Transfers & Stocktake",
    subtitle: "AI Stock OCR, CSV imports, FEFO batch control, branch transfers & quarantine.",
  },
  {
    id: "purchasing",
    title: "Module 3 — Purchasing, Cash Register & Accounting",
    subtitle: "Reorder suggestions, GRN invoice OCR, shifts, vouchers, PDC & financial statements.",
  },
  {
    id: "compliance",
    title: "Module 4 — GST Filings & Drugs & Cosmetics Compliance",
    subtitle: "GSTR-1/2B, IMS, TDS, Tally export, and Schedule H / H1 / X statutory registers.",
  },
  {
    id: "ai-tools",
    title: "Module 5 — AI Assistant, Printers, Email & Channels",
    subtitle: "Ask MediFlow AI (Ctrl+J), custom HTML templates, SMTP/PDF emails, WhatsApp & RBAC.",
  },
  {
    id: "offline",
    title: "Module 6 — Offline Continuity & Sync",
    subtitle: "IndexedDB counter queue, invoice number reservation, and conflict resolution.",
  },
];

export default function UserManualPage() {
  const articles = getAllHelpArticles();

  const grouped = CATEGORY_ORDER.map((cat) => ({
    ...cat,
    chapters: articles.filter((a) => a.category === cat.id),
  })).filter((g) => g.chapters.length > 0);

  let chapterNumber = 0;
  const numberedMap = new Map<string, number>();
  for (const group of grouped) {
    for (const ch of group.chapters) {
      chapterNumber += 1;
      numberedMap.set(ch.slug, chapterNumber);
    }
  }

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/dashboard/help"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-600 hover:text-primary-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Helpdesk
        </Link>
        <PrintManualButton />
      </div>

      {/* Cover Header */}
      <section className="rounded-2xl border border-ink-150 bg-white p-6 sm:p-8 shadow-2xs space-y-3">
        <div className="inline-flex items-center gap-2 rounded-full bg-primary-50 border border-primary-200 px-3 py-1 text-xs font-semibold text-primary-700">
          <BookOpen className="h-3.5 w-3.5" />
          MediFlow Complete User Manual · {articles.length} Chapters
        </div>
        <h2 className="text-2xl font-bold text-ink-900 tracking-tight">
          Pharmacy Counter &amp; Back-Office Operations Manual
        </h2>
        <p className="text-sm text-ink-600 leading-relaxed max-w-3xl">
          Comprehensive reference guide for pharmacists, cashiers, purchase managers, and pharmacy owners. Includes step-by-step SOPs, keyboard shortcuts, GST &amp; Drugs Act workflows, and FAQs.
        </p>
      </section>

      {/* Table of Contents */}
      <section className="rounded-xl border border-ink-150 bg-white p-5 sm:p-6 shadow-2xs space-y-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-ink-700">
          Table of Contents
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {grouped.map((group) => (
            <div key={group.id} className="space-y-2">
              <div className="text-xs font-bold text-ink-900">{group.title}</div>
              <ul className="space-y-1.5">
                {group.chapters.map((ch: HelpArticle) => {
                  const num = numberedMap.get(ch.slug) ?? 0;
                  return (
                    <li key={ch.slug}>
                      <a
                        href={`#chapter-${ch.slug}`}
                        className="flex items-baseline justify-between gap-2 text-xs text-ink-600 hover:text-primary-700"
                      >
                        <span>
                          <span className="font-mono font-semibold text-ink-500 mr-1.5">
                            {String(num).padStart(2, "0")}.
                          </span>
                          {ch.title}
                        </span>
                        <span className="text-[11px] text-ink-400 shrink-0">
                          {ch.readMinutes}m
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Modules & Chapters */}
      <div className="space-y-10">
        {grouped.map((group) => (
          <section key={group.id} className="space-y-5">
            <div className="border-b border-ink-200 pb-2.5">
              <h3 className="text-lg font-bold text-ink-900">{group.title}</h3>
              <p className="text-xs text-ink-500 mt-0.5">{group.subtitle}</p>
            </div>

            <div className="space-y-6">
              {group.chapters.map((ch) => {
                const num = numberedMap.get(ch.slug) ?? 0;
                return (
                  <article
                    key={ch.slug}
                    id={`chapter-${ch.slug}`}
                    className="rounded-xl border border-ink-150 bg-white p-5 sm:p-6 shadow-2xs space-y-4 break-inside-avoid"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-primary-700">
                          Chapter {String(num).padStart(2, "0")} · {ch.targetRole}
                        </span>
                        <h4 className="text-base font-bold text-ink-900 mt-0.5">
                          {ch.title}
                        </h4>
                      </div>
                      <Link
                        href={`/dashboard/help/${ch.slug}`}
                        className="text-xs font-semibold text-primary-600 hover:text-primary-700 print:hidden"
                      >
                        Open SOP View →
                      </Link>
                    </div>

                    <p className="text-xs text-ink-600 leading-relaxed">{ch.summary}</p>

                    <div className="space-y-2.5">
                      {ch.steps.map((step, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-ink-100 bg-ink-50/40 p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center gap-2 text-xs font-semibold text-ink-900">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            {step.title}
                          </div>
                          <p className="text-xs text-ink-700 leading-relaxed pl-5.5">
                            {step.content}
                          </p>
                          {step.tip && (
                            <div className="ml-5.5 flex items-start gap-1.5 rounded bg-amber-50/80 border border-amber-200/70 px-2.5 py-1.5 text-[11px] text-amber-900">
                              <Lightbulb className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                              <span>{step.tip}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {ch.faqs && ch.faqs.length > 0 && (
                      <div className="border-t border-ink-100 pt-3 space-y-2">
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                          <HelpCircle className="h-3.5 w-3.5" />
                          Common Questions
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {ch.faqs.map((faq, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-ink-100 bg-white p-3 text-xs space-y-1"
                            >
                              <div className="font-semibold text-ink-900">{faq.q}</div>
                              <div className="text-ink-600 leading-relaxed">{faq.a}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
