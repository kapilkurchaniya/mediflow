import { describe, expect, it } from "vitest";
import {
  buildB2BInvoiceEmail,
  buildOwnerDailyDigestEmail,
  buildPaymentReminderEmail,
  buildPromiseOrderReadyEmail,
  buildRefillReminderEmail,
  buildSupplierClaimEmail,
} from "@/server/email/templates";

describe("wave 2 email templates", () => {
  it("builds Udhaar payment reminder email", () => {
    const mail = buildPaymentReminderEmail({
      customerName: "Suresh",
      storeName: "Care Pharmacy",
      storePhone: "9876543210",
      outstandingPaise: 245000,
      customMessage: "Kindly clear before month end.",
    });
    expect(mail.subject).toContain("2,450.00");
    expect(mail.html).toContain("Care Pharmacy");
    expect(mail.text).toContain("Kindly clear before month end.");
  });

  it("builds refill reminder email", () => {
    const mail = buildRefillReminderEmail({
      customerName: "Anita",
      storeName: "Care Pharmacy",
      reminderType: "refill",
      message: "Your Telma 40 strip refill is due tomorrow.",
    });
    expect(mail.subject).toContain("Care Pharmacy");
    expect(mail.html).toContain("REFILL Reminder");
    expect(mail.text).toContain("Telma 40");
  });

  it("builds promise order ready email", () => {
    const mail = buildPromiseOrderReadyEmail({
      customerName: "Vikram",
      storeName: "City Medicos",
      medicineName: "Augmentin 625 Duo",
      qtyRequested: 2,
    });
    expect(mail.subject).toContain("Augmentin 625 Duo");
    expect(mail.html).toContain("Ready for Pickup");
    expect(mail.text).toContain("Qty: 2");
  });

  it("builds supplier debit note and expiry claim emails", () => {
    const prMail = buildSupplierClaimEmail({
      kind: "purchase_return",
      supplierName: "Apex Pharma",
      storeName: "City Medicos",
      documentNo: "PR-102",
      totalPaise: 150000,
      itemCount: 4,
    });
    expect(prMail.subject).toContain("Purchase Return / Debit Note PR-102");
    expect(prMail.html).toContain("Apex Pharma");

    const expMail = buildSupplierClaimEmail({
      kind: "expiry_claim",
      supplierName: "Apex Pharma",
      storeName: "City Medicos",
      documentNo: "EXP-2026-01",
      totalPaise: 85000,
    });
    expect(expMail.subject).toContain("Expiry Return Claim EXP-2026-01");
    expect(expMail.html).toContain("EXP-2026-01");
  });

  it("builds B2B invoice & E-Invoice IRN email", () => {
    const mail = buildB2BInvoiceEmail({
      buyerName: "Metro Clinic",
      buyerGstin: "27AABCU9603R1ZM",
      storeName: "City Medicos",
      invoiceNo: "WSI-0011",
      invoiceDate: "2026-12-06",
      taxablePaise: 100000,
      gstPaise: 12000,
      totalPaise: 112000,
      irn: "IRN-HASH-123456",
      ackNo: "11223344",
    });
    expect(mail.subject).toContain("E-Invoice WSI-0011");
    expect(mail.html).toContain("IRN-HASH-123456");
    expect(mail.text).toContain("Ack No: 11223344");
  });

  it("builds daily owner store digest email", () => {
    const mail = buildOwnerDailyDigestEmail({
      pharmacyName: "City Medicos",
      storeName: "Main Store",
      dateLabel: "6 Dec 2026",
      alerts: [
        {
          title: "3 items out of stock",
          description: "Dolo 650, Pan 40, Azithral 500",
          severity: "critical",
        },
      ],
    });
    expect(mail.subject).toContain("1 alert");
    expect(mail.html).toContain("Dolo 650");
    expect(mail.text).toContain("[CRITICAL]");
  });
});
