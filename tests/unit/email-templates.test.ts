import { describe, expect, it } from "vitest";
import { escapeHtml, formatEmailINR } from "@/server/email/layout";
import {
  buildCaMonthEndPackEmail,
  buildCustomerReceiptEmail,
  buildLicenseExpiryAlertEmail,
  buildPasswordResetEmail,
  buildPurchaseOrderEmail,
  buildShiftZReportEmail,
  buildStaffInviteEmail,
  buildVerifyEmail,
  buildPasswordChangedAlertEmail,
  buildAccountLockoutAlertEmail,
  buildWelcomeEmail,
} from "@/server/email/templates";
import { generateGstInvoicePdf, generatePurchaseOrderPdf } from "@/server/email/pdf";

describe("email layout & templates", () => {
  it("escapes HTML special characters safely", () => {
    expect(escapeHtml(`<script>alert("xss")</script> & 'test'`)).toBe(
      "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;",
    );
  });

  it("formats paise as INR currency", () => {
    expect(formatEmailINR(123450)).toContain("1,234.50");
  });

  it("builds branded welcome email with escaped pharmacy name", () => {
    const mail = buildWelcomeEmail({
      ownerName: "Kapil <Owner>",
      pharmacyName: "Apollo & Care",
      onboardingUrl: "https://app.mediflow.in/onboarding",
    });
    expect(mail.subject).toContain("Welcome to MediFlow");
    expect(mail.html).toContain("Apollo &amp; Care");
    expect(mail.html).toContain("Launch Onboarding Wizard");
    expect(mail.text).toContain("https://app.mediflow.in/onboarding");
  });

  it("builds staff invite email with role, store scope, and link", () => {
    const mail = buildStaffInviteEmail({
      recipientEmail: "staff@example.com",
      pharmacyName: "CarePlus Pharmacy",
      inviterName: "Owner",
      roleName: "Pharmacist",
      storeScopeText: "All stores",
      inviteUrl: "https://app.mediflow.in/invite/abc",
      expiresAtText: "10 Dec 2026",
    });
    expect(mail.subject).toContain("CarePlus Pharmacy");
    expect(mail.html).toContain("Pharmacist");
    expect(mail.html).toContain("Accept Invitation");
    expect(mail.text).toContain("https://app.mediflow.in/invite/abc");
  });

  it("builds password reset email with expiry notice", () => {
    const mail = buildPasswordResetEmail({
      userName: "Kapil",
      resetUrl: "https://app.mediflow.in/reset-password/tok123",
      expiresMinutes: 30,
    });
    expect(mail.subject).toContain("Reset your MediFlow password");
    expect(mail.html).toContain("30 minutes");
    expect(mail.html).toContain("Reset Password");
    expect(mail.text).toContain("tok123");
  });

  it("builds customer GST receipt email", () => {
    const mail = buildCustomerReceiptEmail({
      customerName: "Ramesh",
      storeName: "City Medicos",
      storeGstin: "27AABCU9603R1ZM",
      invoiceNo: "INV-0042",
      invoiceDate: "6 Dec 2026",
      subtotalPaise: 10000,
      gstPaise: 500,
      totalPaise: 10500,
      paymentSummary: "UPI",
      receiptUrl: "https://app.mediflow.in/r/signed-tok",
    });
    expect(mail.subject).toContain("INV-0042");
    expect(mail.html).toContain("27AABCU9603R1ZM");
    expect(mail.html).toContain("View &amp; Download GST Bill");
    expect(mail.text).toContain("INV-0042");
  });

  it("builds supplier PO email with line item table", () => {
    const mail = buildPurchaseOrderEmail({
      supplierName: "MedDistributors",
      storeName: "City Medicos",
      poNumber: "PO-2026-09",
      items: [{ name: "Dolo 650", qty: 20, ratePaise: 2500, amountPaise: 50000 }],
      totalPaise: 50000,
    });
    expect(mail.subject).toContain("PO-2026-09");
    expect(mail.html).toContain("Dolo 650");
    expect(mail.text).toContain("Dolo 650");
  });

  it("builds CA month-end pack email", () => {
    const mail = buildCaMonthEndPackEmail({
      pharmacyName: "City Medicos",
      monthLabel: "2026-11",
      salesCount: 120,
      salesTotalPaise: 4500000,
      purchaseCount: 18,
      purchaseTotalPaise: 3000000,
      includesTally: true,
    });
    expect(mail.subject).toContain("2026-11");
    expect(mail.html).toContain("Tally Masters");
    expect(mail.text).toContain("120");
  });

  it("builds shift Z-report and license expiry alert emails", () => {
    const zMail = buildShiftZReportEmail({
      storeName: "Main Store",
      closedByName: "Cashier 1",
      openedAt: "09:00",
      closedAt: "21:00",
      openingCashPaise: 100000,
      expectedCashPaise: 500000,
      countedCashPaise: 495000,
      variancePaise: -5000,
      totalSalesPaise: 900000,
      salesCount: 42,
      tenderBreakdown: [{ mode: "Cash", amountPaise: 400000 }],
    });
    expect(zMail.html).toContain("Cash Variance Detected");
    expect(zMail.text).toContain("42");

    const licMail = buildLicenseExpiryAlertEmail({
      pharmacyName: "City Medicos",
      storeName: "Main Store",
      alerts: [
        {
          licenseType: "Form 20 Retail",
          identifier: "DL-12345",
          expiryDate: "2026-12-20",
          daysLeft: 14,
        },
      ],
    });
    expect(licMail.subject).toContain("1 license/registration expiry warning");
    expect(licMail.html).toContain("DL-12345");
    expect(licMail.text).toContain("14d left");
  });

  it("builds auth security emails (verify, password changed, lockout)", () => {
    const verify = buildVerifyEmail({
      userName: "Kapil",
      verifyUrl: "https://mediflowww.vercel.app/verify-email/abc",
      expiresHours: 24,
    });
    expect(verify.subject).toContain("Verify your email");
    expect(verify.html).toContain("Verify Email Address");

    const pwChanged = buildPasswordChangedAlertEmail({
      userName: "Kapil",
      changedAtText: "7 Dec 2026, 08:00 pm",
    });
    expect(pwChanged.subject).toContain("password was changed");
    expect(pwChanged.text).toContain("7 Dec 2026");

    const lockout = buildAccountLockoutAlertEmail({
      email: "kapil@example.com",
      lockedMinutes: 15,
      ipAddress: "1.2.3.4",
    });
    expect(lockout.subject).toContain("Temporary sign-in lock");
    expect(lockout.html).toContain("1.2.3.4");
  });

  it("generates valid PDF buffers for GST invoices and Purchase Orders", async () => {
    const invPdf = await generateGstInvoicePdf({
      storeName: "City Medicos",
      storeGstin: "27AABCU9603R1ZM",
      invoiceNo: "INV-001",
      invoiceDate: "7 Dec 2026",
      customerName: "Ramesh",
      items: [{ name: "Dolo 650", qty: 2, mrpPaise: 3000, totalPaise: 6000 }],
      subtotalPaise: 5714,
      gstPaise: 286,
      totalPaise: 6000,
      paymentSummary: "Paid",
    });
    expect(invPdf.subarray(0, 4).toString()).toBe("%PDF");

    const poPdf = await generatePurchaseOrderPdf({
      storeName: "City Medicos",
      poNumber: "PO-001",
      supplierName: "Apex Pharma",
      items: [{ name: "Dolo 650", qty: 10, ratePaise: 2000, amountPaise: 20000 }],
      totalPaise: 20000,
    });
    expect(poPdf.subarray(0, 4).toString()).toBe("%PDF");
  });
});
