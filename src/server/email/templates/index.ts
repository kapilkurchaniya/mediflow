import {
  escapeHtml,
  formatEmailINR,
  renderBulletList,
  renderCallout,
  renderDataTable,
  renderEmailLayout,
  renderKeyValueCard,
  renderPrimaryButton,
} from "../layout";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

// ─── 1. Welcome Mail (New User / Pharmacy Owner) ─────────────────────────────

export function buildWelcomeEmail(input: {
  ownerName: string;
  pharmacyName: string;
  onboardingUrl: string;
}): RenderedEmail {
  const subject = `Welcome to MediFlow, ${input.ownerName} — ${input.pharmacyName} is ready`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Hi <strong>${escapeHtml(input.ownerName)}</strong>,
    </p>
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Welcome to <strong>MediFlow</strong>! Your workspace for <strong>${escapeHtml(input.pharmacyName)}</strong> is set up and ready for billing, batch-level inventory, GST purchases, and double-entry accounting.
    </p>
    ${renderBulletList([
      {
        title: "Configure Store & GSTIN",
        detail: "Add your pharmacy address, state code, Drug License (Form 20/21), and thermal/A4 printer layout.",
      },
      {
        title: "Import Medicines & Opening Stock",
        detail: "Upload your CSV or Marg ERP export, or add opening batches with salt compositions and MRP.",
      },
      {
        title: "Start High-Speed POS Billing",
        detail: "Press F2 anytime for FEFO batch billing, barcode scanning, split tender, and WhatsApp/email receipts.",
      },
    ])}
    ${renderPrimaryButton("Launch Onboarding Wizard", input.onboardingUrl)}
    ${renderCallout(
      "info",
      "Need to invite your counter staff?",
      "You can add pharmacists, cashiers, and store managers with role-based permissions under Settings → Users & Roles.",
    )}
  `;

  const html = renderEmailLayout({
    preheader: `Your workspace for ${input.pharmacyName} is live. Complete 3 quick setup steps to start billing.`,
    badge: "Welcome to MediFlow",
    badgeTone: "brand",
    title: `Welcome aboard, ${input.ownerName}`,
    subtitle: `${input.pharmacyName} · Pharmacy Operating System`,
    brandContext: input.pharmacyName,
    bodyHtml,
  });

  const text = [
    `Welcome to MediFlow, ${input.ownerName}!`,
    "",
    `Your workspace for ${input.pharmacyName} is ready.`,
    "",
    "Quick-start steps:",
    "1. Configure Store, GSTIN & Drug License details",
    "2. Import medicines & opening stock batches",
    "3. Start high-speed POS billing (F2)",
    "",
    `Launch Onboarding Wizard: ${input.onboardingUrl}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 2. Staff Invitation ─────────────────────────────────────────────────────

export function buildStaffInviteEmail(input: {
  recipientEmail: string;
  pharmacyName: string;
  inviterName: string;
  roleName: string;
  storeScopeText: string;
  inviteUrl: string;
  expiresAtText: string;
}): RenderedEmail {
  const subject = `You're invited to join ${input.pharmacyName} on MediFlow`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      <strong>${escapeHtml(input.inviterName)}</strong> has invited you (<strong>${escapeHtml(input.recipientEmail)}</strong>) to join <strong>${escapeHtml(input.pharmacyName)}</strong> on MediFlow.
    </p>
    ${renderKeyValueCard([
      { label: "Pharmacy", value: input.pharmacyName, bold: true },
      { label: "Assigned Role", value: input.roleName },
      { label: "Store Access", value: input.storeScopeText },
      { label: "Link Expires", value: input.expiresAtText },
    ])}
    ${renderPrimaryButton("Accept Invitation", input.inviteUrl)}
    ${renderCallout(
      "warning",
      "Single-use invitation link",
      "This invitation link works once and expires automatically. If you didn't expect this invite, you can safely ignore this email.",
    )}
  `;

  const html = renderEmailLayout({
    preheader: `${input.inviterName} invited you to ${input.pharmacyName} as ${input.roleName}.`,
    badge: "Team Invitation",
    badgeTone: "info",
    title: `Join ${input.pharmacyName}`,
    subtitle: `Role: ${input.roleName}`,
    brandContext: input.pharmacyName,
    bodyHtml,
  });

  const text = [
    `${input.inviterName} invited you to join ${input.pharmacyName} on MediFlow.`,
    `Role: ${input.roleName}`,
    `Store Access: ${input.storeScopeText}`,
    `Expires: ${input.expiresAtText}`,
    "",
    `Accept Invitation: ${input.inviteUrl}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 3. Password Reset ───────────────────────────────────────────────────────

export function buildPasswordResetEmail(input: {
  userName: string;
  resetUrl: string;
  expiresMinutes: number;
}): RenderedEmail {
  const subject = "Reset your MediFlow password";
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Hi <strong>${escapeHtml(input.userName)}</strong>,
    </p>
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      We received a request to reset your MediFlow password. Click the button below to choose a new password.
    </p>
    ${renderPrimaryButton("Reset Password", input.resetUrl)}
    ${renderCallout(
      "warning",
      `Expires in ${input.expiresMinutes} minutes`,
      "For your security, this link can only be used once and will sign out all other active sessions once your password is updated. If you didn't request a reset, ignore this email — your account remains safe.",
    )}
  `;

  const html = renderEmailLayout({
    preheader: `Use this one-time link within ${input.expiresMinutes} minutes to reset your MediFlow password.`,
    badge: "Security",
    badgeTone: "warning",
    title: "Reset your password",
    subtitle: "One-time account recovery link",
    bodyHtml,
  });

  const text = [
    `Hi ${input.userName},`,
    "",
    "We received a request to reset your MediFlow password.",
    `Reset your password (valid for ${input.expiresMinutes} minutes): ${input.resetUrl}`,
    "",
    "If you didn't request this, you can safely ignore this email.",
  ].join("\n");

  return { subject, html, text };
}

// ─── 4. Customer Digital GST Invoice / Receipt ───────────────────────────────

export function buildCustomerReceiptEmail(input: {
  customerName: string;
  storeName: string;
  storeGstin?: string | null;
  invoiceNo: string;
  invoiceDate: string;
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
  paymentSummary: string;
  receiptUrl: string;
}): RenderedEmail {
  const subject = `Invoice ${input.invoiceNo} from ${input.storeName} — ${formatEmailINR(input.totalPaise)}`;
  const rows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: "Invoice Number", value: input.invoiceNo, bold: true },
    { label: "Date", value: input.invoiceDate },
    { label: "Subtotal", value: formatEmailINR(input.subtotalPaise) },
    { label: "GST", value: formatEmailINR(input.gstPaise) },
    { label: "Total Amount", value: formatEmailINR(input.totalPaise), bold: true },
    { label: "Payment", value: input.paymentSummary },
  ];
  if (input.storeGstin) {
    rows.splice(1, 0, { label: "Store GSTIN", value: input.storeGstin });
  }

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Dear <strong>${escapeHtml(input.customerName)}</strong>, thank you for visiting <strong>${escapeHtml(input.storeName)}</strong>. Here is your digital GST bill summary.
    </p>
    ${renderKeyValueCard(rows)}
    ${renderPrimaryButton("View & Download GST Bill", input.receiptUrl)}
    <p style="margin:0;font-size:12px;color:#6b7280;">
      This digital receipt link remains accessible for 90 days for insurance, reimbursement, or tax records.
    </p>
  `;

  const html = renderEmailLayout({
    preheader: `Thank you for shopping at ${input.storeName}. Invoice ${input.invoiceNo} total: ${formatEmailINR(input.totalPaise)}.`,
    badge: "Digital GST Receipt",
    badgeTone: "success",
    title: `Invoice ${input.invoiceNo}`,
    subtitle: input.storeName,
    brandContext: input.storeName,
    bodyHtml,
    footerNote: `Issued by ${input.storeName}${input.storeGstin ? ` (GSTIN: ${input.storeGstin})` : ""} via MediFlow.`,
  });

  const text = [
    `Dear ${input.customerName},`,
    `Thank you for visiting ${input.storeName}.`,
    "",
    `Invoice: ${input.invoiceNo}`,
    `Date: ${input.invoiceDate}`,
    `Total: ${formatEmailINR(input.totalPaise)} (${input.paymentSummary})`,
    "",
    `View & Download GST Bill: ${input.receiptUrl}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 5. Purchase Order to Supplier ───────────────────────────────────────────

export function buildPurchaseOrderEmail(input: {
  supplierName: string;
  storeName: string;
  storeGstin?: string | null;
  storeAddress?: string | null;
  poNumber: string;
  expectedDate?: string | null;
  notes?: string | null;
  items: Array<{
    name: string;
    qty: number;
    unitLabel?: string;
    ratePaise: number;
    amountPaise: number;
  }>;
  totalPaise: number;
}): RenderedEmail {
  const subject = `Purchase Order ${input.poNumber} from ${input.storeName}`;
  const metaRows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: "PO Number", value: input.poNumber, bold: true },
    { label: "Ordering Store", value: input.storeName },
  ];
  if (input.storeGstin) metaRows.push({ label: "Buyer GSTIN", value: input.storeGstin });
  if (input.expectedDate) metaRows.push({ label: "Expected Delivery", value: input.expectedDate });
  if (input.storeAddress) metaRows.push({ label: "Delivery Address", value: input.storeAddress });
  metaRows.push({ label: "Estimated Order Total", value: formatEmailINR(input.totalPaise), bold: true });

  const tableRows = input.items.slice(0, 40).map((it) => [
    it.name,
    `${it.qty}${it.unitLabel ? ` ${it.unitLabel}` : ""}`,
    formatEmailINR(it.ratePaise),
    formatEmailINR(it.amountPaise),
  ]);

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Dear <strong>${escapeHtml(input.supplierName)}</strong>, please find our purchase order details below.
    </p>
    ${renderKeyValueCard(metaRows)}
    ${
      tableRows.length > 0
        ? renderDataTable(
            [
              { label: "Medicine / Item", align: "left" },
              { label: "Qty", align: "right" },
              { label: "Rate", align: "right" },
              { label: "Amount", align: "right" },
            ],
            tableRows,
          )
        : ""
    }
    ${
      input.items.length > 40
        ? `<p style="margin:0 0 12px 0;font-size:12px;color:#6b7280;">Showing first 40 of ${input.items.length} line items.</p>`
        : ""
    }
    ${
      input.notes
        ? renderCallout("info", "Order Notes", input.notes)
        : ""
    }
  `;

  const html = renderEmailLayout({
    preheader: `Purchase Order ${input.poNumber} (${input.items.length} items, ${formatEmailINR(input.totalPaise)}) from ${input.storeName}.`,
    badge: "Purchase Order",
    badgeTone: "brand",
    title: `Purchase Order ${input.poNumber}`,
    subtitle: `From ${input.storeName}`,
    brandContext: input.storeName,
    bodyHtml,
    footerNote: `Issued by ${input.storeName} via MediFlow Purchasing.`,
  });

  const text = [
    `Purchase Order ${input.poNumber} from ${input.storeName}`,
    `Supplier: ${input.supplierName}`,
    input.expectedDate ? `Expected Delivery: ${input.expectedDate}` : "",
    `Estimated Total: ${formatEmailINR(input.totalPaise)}`,
    "",
    ...input.items.map(
      (it, idx) => `${idx + 1}. ${it.name} — Qty ${it.qty} @ ${formatEmailINR(it.ratePaise)} = ${formatEmailINR(it.amountPaise)}`,
    ),
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}

// ─── 6. CA Month-End & Tally XML Pack ────────────────────────────────────────

export function buildCaMonthEndPackEmail(input: {
  pharmacyName: string;
  monthLabel: string;
  salesCount: number;
  salesTotalPaise: number;
  purchaseCount: number;
  purchaseTotalPaise: number;
  includesTally: boolean;
}): RenderedEmail {
  const subject = `${input.pharmacyName} — CA Month-End Pack (${input.monthLabel})`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Please find attached the monthly GST &amp; accounting export pack for <strong>${escapeHtml(input.pharmacyName)}</strong> for <strong>${escapeHtml(input.monthLabel)}</strong>.
    </p>
    ${renderKeyValueCard([
      { label: "Period", value: input.monthLabel, bold: true },
      { label: "Sales Invoices", value: `${input.salesCount} (${formatEmailINR(input.salesTotalPaise)})` },
      { label: "Purchase GRNs", value: `${input.purchaseCount} (${formatEmailINR(input.purchaseTotalPaise)})` },
      {
        label: "Attached Files",
        value: input.includesTally
          ? "Sales CSV, Purchase CSV, Tally Masters & DayBook XML"
          : "Sales Register CSV & Purchase Register CSV",
      },
    ])}
    ${renderCallout(
      "info",
      "Ready for GST & Tally import",
      "All CSVs and Tally XML files are attached directly to this email for reconciliation and filing.",
    )}
  `;

  const html = renderEmailLayout({
    preheader: `Attached: Sales (${input.salesCount}), Purchases (${input.purchaseCount}) and Tally exports for ${input.monthLabel}.`,
    badge: "CA Audit Pack",
    badgeTone: "info",
    title: `Month-End Accounting Pack · ${input.monthLabel}`,
    subtitle: input.pharmacyName,
    brandContext: input.pharmacyName,
    bodyHtml,
  });

  const text = [
    `${input.pharmacyName} — CA Month-End Pack (${input.monthLabel})`,
    `Sales Invoices: ${input.salesCount} (${formatEmailINR(input.salesTotalPaise)})`,
    `Purchase GRNs: ${input.purchaseCount} (${formatEmailINR(input.purchaseTotalPaise)})`,
    `Includes Tally XML: ${input.includesTally ? "Yes" : "No"}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 7a. Cash Register Shift Z-Report ────────────────────────────────────────

export function buildShiftZReportEmail(input: {
  storeName: string;
  closedByName: string;
  openedAt: string;
  closedAt: string;
  openingCashPaise: number;
  expectedCashPaise: number;
  countedCashPaise: number;
  variancePaise: number;
  totalSalesPaise: number;
  salesCount: number;
  tenderBreakdown: Array<{ mode: string; amountPaise: number }>;
}): RenderedEmail {
  const varianceSign = input.variancePaise > 0 ? "+" : "";
  const varianceFormatted = `${varianceSign}${formatEmailINR(input.variancePaise)}`;
  const hasVariance = input.variancePaise !== 0;
  const subject = `Shift Z-Report · ${input.storeName} (${formatEmailINR(input.totalSalesPaise)} sales)`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Register shift closed by <strong>${escapeHtml(input.closedByName)}</strong> at <strong>${escapeHtml(input.storeName)}</strong>.
    </p>
    ${renderKeyValueCard([
      { label: "Shift Window", value: `${input.openedAt} → ${input.closedAt}` },
      { label: "Total Bills", value: String(input.salesCount) },
      { label: "Gross Sales", value: formatEmailINR(input.totalSalesPaise), bold: true },
      { label: "Opening Cash", value: formatEmailINR(input.openingCashPaise) },
      { label: "Expected Drawer Cash", value: formatEmailINR(input.expectedCashPaise) },
      { label: "Counted Cash", value: formatEmailINR(input.countedCashPaise), bold: true },
      { label: "Cash Variance", value: varianceFormatted, bold: true },
    ])}
    ${
      input.tenderBreakdown.length > 0
        ? renderDataTable(
            [
              { label: "Tender Mode", align: "left" },
              { label: "Amount", align: "right" },
            ],
            input.tenderBreakdown.map((t) => [t.mode, formatEmailINR(t.amountPaise)]),
          )
        : ""
    }
    ${renderCallout(
      hasVariance ? (input.variancePaise < 0 ? "danger" : "warning") : "success",
      hasVariance ? `Cash Variance Detected (${varianceFormatted})` : "Cash Drawer Balanced (₹0.00 Variance)",
      hasVariance
        ? "Counted drawer cash differed from expected cash. Review void/return logs and cash payouts in Accounting → Cash Register."
        : "Counted cash matched expected cash drawer balance.",
    )}
  `;

  const html = renderEmailLayout({
    preheader: `Shift closed by ${input.closedByName}: ${input.salesCount} bills, ${formatEmailINR(input.totalSalesPaise)} sales, variance ${varianceFormatted}.`,
    badge: "Shift Z-Report",
    badgeTone: hasVariance ? "warning" : "success",
    title: "Cash Register Shift Closed",
    subtitle: input.storeName,
    brandContext: input.storeName,
    bodyHtml,
  });

  const text = [
    `Shift Z-Report — ${input.storeName}`,
    `Closed by: ${input.closedByName}`,
    `Bills: ${input.salesCount} | Total Sales: ${formatEmailINR(input.totalSalesPaise)}`,
    `Expected Cash: ${formatEmailINR(input.expectedCashPaise)} | Counted: ${formatEmailINR(input.countedCashPaise)} | Variance: ${varianceFormatted}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── 7b. Drug License & Pharmacist Compliance Expiry Alert ───────────────────

export function buildLicenseExpiryAlertEmail(input: {
  pharmacyName: string;
  storeName: string;
  alerts: Array<{
    licenseType: string;
    identifier: string;
    expiryDate: string;
    daysLeft: number;
  }>;
}): RenderedEmail {
  const urgentCount = input.alerts.filter((a) => a.daysLeft <= 15).length;
  const subject = `Compliance Alert: ${input.alerts.length} license/registration expiry warning${input.alerts.length === 1 ? "" : "s"} (${input.storeName})`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      The following statutory licenses or pharmacist registrations for <strong>${escapeHtml(input.storeName)}</strong> (${escapeHtml(input.pharmacyName)}) are expired or expiring soon:
    </p>
    ${renderDataTable(
      [
        { label: "License / Registration", align: "left" },
        { label: "Number", align: "left" },
        { label: "Expiry Date", align: "right" },
        { label: "Status", align: "right" },
      ],
      input.alerts.map((a) => [
        a.licenseType,
        a.identifier || "—",
        a.expiryDate,
        a.daysLeft <= 0 ? `Expired (${Math.abs(a.daysLeft)}d ago)` : `${a.daysLeft}d left`,
      ]),
    )}
    ${renderCallout(
      urgentCount > 0 ? "danger" : "warning",
      "Action Required Under D&C Rules 1945",
      "Update renewed license numbers and validity dates in Settings → Stores & Licenses to stay compliant for Drug Inspector audits.",
    )}
  `;

  const html = renderEmailLayout({
    preheader: `${input.alerts.length} statutory license/registration alert(s) for ${input.storeName}.`,
    badge: "Compliance Alert",
    badgeTone: urgentCount > 0 ? "danger" : "warning",
    title: "License & Registration Expiry Alert",
    subtitle: `${input.pharmacyName} · ${input.storeName}`,
    brandContext: input.pharmacyName,
    bodyHtml,
  });

  const text = [
    `License & Registration Expiry Alert — ${input.storeName} (${input.pharmacyName})`,
    "",
    ...input.alerts.map(
      (a) => `- ${a.licenseType} (${a.identifier || "N/A"}): expires ${a.expiryDate} (${a.daysLeft <= 0 ? "EXPIRED" : `${a.daysLeft}d left`})`,
    ),
  ].join("\n");

  return { subject, html, text };
}

export {
  buildPaymentReminderEmail,
  buildRefillReminderEmail,
  buildPromiseOrderReadyEmail,
  buildSupplierClaimEmail,
  buildB2BInvoiceEmail,
  buildOwnerDailyDigestEmail,
} from "./wave2";

// ─── Auth Security Emails (Email Verify, Password Changed, Lockout) ──────────

export function buildVerifyEmail(input: {
  userName: string;
  verifyUrl: string;
  expiresHours: number;
}): RenderedEmail {
  const subject = "Verify your email address for MediFlow";
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Hi <strong>${escapeHtml(input.userName)}</strong>,
    </p>
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Please confirm your email address to secure your MediFlow pharmacy account.
    </p>
    ${renderPrimaryButton("Verify Email Address", input.verifyUrl)}
    ${renderCallout(
      "info",
      `Valid for ${input.expiresHours} hours`,
      "If you did not create a MediFlow account, you can safely ignore this email.",
    )}
  `;

  const html = renderEmailLayout({
    preheader: `Confirm your email address for MediFlow (valid for ${input.expiresHours} hours).`,
    badge: "Verify Email",
    badgeTone: "brand",
    title: "Confirm your email address",
    subtitle: "Account security verification",
    bodyHtml,
  });

  const text = [
    `Hi ${input.userName},`,
    "",
    `Please verify your email address for MediFlow (valid for ${input.expiresHours} hours):`,
    input.verifyUrl,
  ].join("\n");

  return { subject, html, text };
}

export function buildPasswordChangedAlertEmail(input: {
  userName: string;
  changedAtText: string;
}): RenderedEmail {
  const subject = "Security Alert: Your MediFlow password was changed";
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Hi <strong>${escapeHtml(input.userName)}</strong>,
    </p>
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Your MediFlow account password was updated on <strong>${escapeHtml(input.changedAtText)}</strong>.
    </p>
    ${renderCallout(
      "warning",
      "Didn't make this change?",
      "Reset your password immediately from the sign-in page and contact your pharmacy administrator.",
    )}
  `;

  const html = renderEmailLayout({
    preheader: `Your MediFlow password was updated on ${input.changedAtText}.`,
    badge: "Security Notice",
    badgeTone: "warning",
    title: "Password updated",
    subtitle: "Account security confirmation",
    bodyHtml,
  });

  const text = [
    `Hi ${input.userName},`,
    `Your MediFlow password was changed on ${input.changedAtText}.`,
    "If you did not make this change, reset your password immediately.",
  ].join("\n");

  return { subject, html, text };
}

export function buildAccountLockoutAlertEmail(input: {
  email: string;
  lockedMinutes: number;
  ipAddress?: string | null;
}): RenderedEmail {
  const subject = "Security Alert: Temporary sign-in lock on your MediFlow account";
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#22262f;">
      Multiple consecutive failed sign-in attempts were detected for <strong>${escapeHtml(input.email)}</strong>${
        input.ipAddress ? ` from IP <strong>${escapeHtml(input.ipAddress)}</strong>` : ""
      }.
    </p>
    ${renderCallout(
      "danger",
      `Account locked for ${input.lockedMinutes} minutes`,
      "To protect your pharmacy data, sign-in is temporarily paused. If this wasn't you, consider resetting your password once the cooldown ends.",
    )}
  `;

  const html = renderEmailLayout({
    preheader: `Sign-in temporarily locked for ${input.lockedMinutes} minutes due to repeated failed attempts.`,
    badge: "Security Alert",
    badgeTone: "danger",
    title: "Temporary sign-in lock",
    subtitle: input.email,
    bodyHtml,
  });

  const text = [
    `Security Alert for ${input.email}`,
    `Your MediFlow account was temporarily locked for ${input.lockedMinutes} minutes after repeated failed sign-in attempts.`,
    input.ipAddress ? `Source IP: ${input.ipAddress}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}
