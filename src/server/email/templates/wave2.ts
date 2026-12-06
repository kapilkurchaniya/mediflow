import {
  escapeHtml,
  formatEmailINR,
  renderCallout,
  renderDataTable,
  renderEmailLayout,
  renderKeyValueCard,
} from "../layout";
import type { RenderedEmail } from "./index";

// ─── 1. Udhaar / Receivables Payment Reminder ────────────────────────────────

export function buildPaymentReminderEmail(input: {
  customerName: string;
  storeName: string;
  storePhone?: string | null;
  outstandingPaise: number;
  customMessage?: string | null;
}): RenderedEmail {
  const subject = `Payment Reminder from ${input.storeName} — ${formatEmailINR(input.outstandingPaise)} due`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Dear <strong>${escapeHtml(input.customerName)}</strong>,
    </p>
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      This is a friendly reminder regarding your pending account balance with <strong>${escapeHtml(input.storeName)}</strong>.
    </p>
    ${renderKeyValueCard([
      { label: "Pharmacy", value: input.storeName },
      { label: "Outstanding Balance", value: formatEmailINR(input.outstandingPaise), bold: true },
      ...(input.storePhone ? [{ label: "Store Contact", value: input.storePhone }] : []),
    ])}
    ${
      input.customMessage
        ? renderCallout("info", "Note from Store", input.customMessage)
        : renderCallout(
            "warning",
            "Kindly settle at your convenience",
            "Please pay via UPI, cash, or card at the counter and collect your payment receipt.",
          )
    }
  `;

  const html = renderEmailLayout({
    preheader: `Friendly reminder: ${formatEmailINR(input.outstandingPaise)} pending with ${input.storeName}.`,
    badge: "Payment Reminder",
    badgeTone: "warning",
    title: "Account Balance Reminder",
    subtitle: input.storeName,
    brandContext: input.storeName,
    bodyHtml,
  });

  const text = [
    `Dear ${input.customerName},`,
    `Pending balance with ${input.storeName}: ${formatEmailINR(input.outstandingPaise)}.`,
    input.customMessage ? `Note: ${input.customMessage}` : "",
    input.storePhone ? `Contact: ${input.storePhone}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}

// ─── 2. Refill / Follow-Up Reminder ──────────────────────────────────────────

export function buildRefillReminderEmail(input: {
  customerName: string;
  storeName: string;
  reminderType: string;
  message: string;
  storePhone?: string | null;
}): RenderedEmail {
  const subject = `Medicine Reminder from ${input.storeName}`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Hi <strong>${escapeHtml(input.customerName)}</strong>,
    </p>
    ${renderCallout("info", `${input.reminderType.toUpperCase()} Reminder`, input.message)}
    ${
      input.storePhone
        ? `<p style="margin:12px 0 0 0;font-size:13px;color:#4b5260;">Need a refill or home delivery? Call us at <strong>${escapeHtml(input.storePhone)}</strong>.</p>`
        : ""
    }
  `;

  const html = renderEmailLayout({
    preheader: input.message.slice(0, 110),
    badge: "Care Reminder",
    badgeTone: "brand",
    title: "Medicine Refill & Care Reminder",
    subtitle: input.storeName,
    brandContext: input.storeName,
    bodyHtml,
  });

  const text = [
    `Hi ${input.customerName},`,
    input.message,
    input.storePhone ? `Call ${input.storeName}: ${input.storePhone}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}

// ─── 3. Promise Order Ready / Fulfilled ──────────────────────────────────────

export function buildPromiseOrderReadyEmail(input: {
  customerName: string;
  storeName: string;
  medicineName: string;
  qtyRequested: number;
  storePhone?: string | null;
}): RenderedEmail {
  const subject = `Good news! ${input.medicineName} is available at ${input.storeName}`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Dear <strong>${escapeHtml(input.customerName)}</strong>,
    </p>
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      The medicine you requested at <strong>${escapeHtml(input.storeName)}</strong> is now ready.
    </p>
    ${renderKeyValueCard([
      { label: "Medicine", value: input.medicineName, bold: true },
      { label: "Requested Qty", value: String(input.qtyRequested) },
      { label: "Pickup Store", value: input.storeName },
      ...(input.storePhone ? [{ label: "Store Phone", value: input.storePhone }] : []),
    ])}
    ${renderCallout(
      "success",
      "Ready for Pickup",
      "Please visit the pharmacy counter or call us to arrange delivery.",
    )}
  `;

  const html = renderEmailLayout({
    preheader: `${input.medicineName} (Qty: ${input.qtyRequested}) is now available at ${input.storeName}.`,
    badge: "Back In Stock",
    badgeTone: "success",
    title: "Your Requested Medicine Is Ready",
    subtitle: input.storeName,
    brandContext: input.storeName,
    bodyHtml,
  });

  const text = [
    `Dear ${input.customerName},`,
    `${input.medicineName} (Qty: ${input.qtyRequested}) is now available at ${input.storeName}.`,
    input.storePhone ? `Call us: ${input.storePhone}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}

// ─── 4. Supplier Debit Note / Expiry Claim ───────────────────────────────────

export function buildSupplierClaimEmail(input: {
  kind: "purchase_return" | "expiry_claim";
  supplierName: string;
  storeName: string;
  storeGstin?: string | null;
  documentNo: string;
  totalPaise: number;
  itemCount?: number;
  notes?: string | null;
}): RenderedEmail {
  const isExpiry = input.kind === "expiry_claim";
  const docLabel = isExpiry ? "Expiry Return Claim" : "Purchase Return / Debit Note";
  const subject = `${docLabel} ${input.documentNo} from ${input.storeName}`;

  const rows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: "Document No.", value: input.documentNo, bold: true },
    { label: "Type", value: docLabel },
    { label: "Issuing Pharmacy", value: input.storeName },
    ...(input.storeGstin ? [{ label: "Pharmacy GSTIN", value: input.storeGstin }] : []),
    ...(input.itemCount !== undefined ? [{ label: "Line Items", value: String(input.itemCount) }] : []),
    { label: "Claim / Debit Amount", value: formatEmailINR(input.totalPaise), bold: true },
  ];

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Dear <strong>${escapeHtml(input.supplierName)}</strong>,
    </p>
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Please find our ${escapeHtml(docLabel.toLowerCase())} summary below for credit note adjustment.
    </p>
    ${renderKeyValueCard(rows)}
    ${input.notes ? renderCallout("info", "Remarks", input.notes) : ""}
  `;

  const html = renderEmailLayout({
    preheader: `${docLabel} ${input.documentNo} (${formatEmailINR(input.totalPaise)}) from ${input.storeName}.`,
    badge: isExpiry ? "Expiry Claim" : "Debit Note",
    badgeTone: "warning",
    title: `${docLabel} ${input.documentNo}`,
    subtitle: input.storeName,
    brandContext: input.storeName,
    bodyHtml,
  });

  const text = [
    `${docLabel} ${input.documentNo} from ${input.storeName}`,
    `Supplier: ${input.supplierName}`,
    `Total Amount: ${formatEmailINR(input.totalPaise)}`,
    input.notes ? `Notes: ${input.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}

// ─── 5. Wholesale B2B Invoice & E-Invoice IRN ────────────────────────────────

export function buildB2BInvoiceEmail(input: {
  buyerName: string;
  buyerGstin?: string | null;
  storeName: string;
  storeGstin?: string | null;
  invoiceNo: string;
  invoiceDate: string;
  taxablePaise: number;
  gstPaise: number;
  totalPaise: number;
  irn?: string | null;
  ackNo?: string | null;
}): RenderedEmail {
  const hasIrn = Boolean(input.irn);
  const subject = `${hasIrn ? "E-Invoice" : "B2B Tax Invoice"} ${input.invoiceNo} from ${input.storeName}`;

  const rows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: "Invoice Number", value: input.invoiceNo, bold: true },
    { label: "Date", value: input.invoiceDate },
    { label: "Supplier", value: input.storeName },
    ...(input.storeGstin ? [{ label: "Supplier GSTIN", value: input.storeGstin }] : []),
    ...(input.buyerGstin ? [{ label: "Buyer GSTIN", value: input.buyerGstin }] : []),
    { label: "Taxable Value", value: formatEmailINR(input.taxablePaise) },
    { label: "Total GST", value: formatEmailINR(input.gstPaise) },
    { label: "Invoice Total", value: formatEmailINR(input.totalPaise), bold: true },
    ...(input.ackNo ? [{ label: "IRP Ack No.", value: input.ackNo }] : []),
    ...(input.irn ? [{ label: "IRN", value: input.irn }] : []),
  ];

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Dear <strong>${escapeHtml(input.buyerName)}</strong>,
    </p>
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Your B2B tax invoice from <strong>${escapeHtml(input.storeName)}</strong> is ready.
    </p>
    ${renderKeyValueCard(rows)}
    ${
      hasIrn
        ? renderCallout("success", "NIC E-Invoice Registered", "IRN and Acknowledgement Number are attached above for ITC reconciliation.")
        : ""
    }
  `;

  const html = renderEmailLayout({
    preheader: `B2B Invoice ${input.invoiceNo} (${formatEmailINR(input.totalPaise)}) from ${input.storeName}.`,
    badge: hasIrn ? "E-Invoice IRN" : "B2B GST Invoice",
    badgeTone: "brand",
    title: `Tax Invoice ${input.invoiceNo}`,
    subtitle: input.storeName,
    brandContext: input.storeName,
    bodyHtml,
  });

  const text = [
    `B2B Invoice ${input.invoiceNo} from ${input.storeName}`,
    `Buyer: ${input.buyerName}${input.buyerGstin ? ` (${input.buyerGstin})` : ""}`,
    `Total: ${formatEmailINR(input.totalPaise)}`,
    input.irn ? `IRN: ${input.irn}` : "",
    input.ackNo ? `Ack No: ${input.ackNo}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}

// ─── 6. Daily Owner Store Alerts Digest ──────────────────────────────────────

export function buildOwnerDailyDigestEmail(input: {
  pharmacyName: string;
  storeName: string;
  dateLabel: string;
  alerts: Array<{
    title: string;
    description: string;
    severity: string;
  }>;
}): RenderedEmail {
  const subject = `Daily Store Digest · ${input.storeName} (${input.alerts.length} alert${input.alerts.length === 1 ? "" : "s"})`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Here is your daily operational summary for <strong>${escapeHtml(input.storeName)}</strong> (${escapeHtml(input.dateLabel)}):
    </p>
    ${
      input.alerts.length > 0
        ? renderDataTable(
            [
              { label: "Priority", align: "left" },
              { label: "Alert", align: "left" },
              { label: "Details", align: "left" },
            ],
            input.alerts.map((a) => [a.severity.toUpperCase(), a.title, a.description]),
          )
        : renderCallout(
            "success",
            "All Clear Today",
            "No low-stock, near-expiry, pending Udhaar, or sync conflict alerts were triggered.",
          )
    }
  `;

  const html = renderEmailLayout({
    preheader: `${input.alerts.length} store alert(s) for ${input.storeName} on ${input.dateLabel}.`,
    badge: "Daily Owner Digest",
    badgeTone: input.alerts.some((a) => a.severity === "critical") ? "danger" : "info",
    title: `Daily Store Summary · ${input.dateLabel}`,
    subtitle: `${input.pharmacyName} · ${input.storeName}`,
    brandContext: input.pharmacyName,
    bodyHtml,
  });

  const text = [
    `Daily Store Digest — ${input.storeName} (${input.dateLabel})`,
    "",
    ...(input.alerts.length > 0
      ? input.alerts.map((a) => `[${a.severity.toUpperCase()}] ${a.title}: ${a.description}`)
      : ["All clear today — no active operational alerts."]),
  ].join("\n");

  return { subject, html, text };
}
