import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { convertChallanToWholesaleInvoiceSummary } from "@/lib/wholesale/challan";
import { parseMargOpenBillsCsv } from "@/server/domain/import/marg-deep-migration";

describe("Wave 3 UX, Mobile & Completeness Fixes", () => {
  it("computes wholesale challan invoice totals with real batchId lines and e-Way Bill threshold", () => {
    const summary = convertChallanToWholesaleInvoiceSummary({
      challanNo: "CH-2026-009",
      challanDate: "2026-11-29",
      buyerName: "Apex Distributors",
      buyerGstin: "27AAACA1234F1Z5",
      lines: [
        {
          medicineId: "11111111-1111-4111-a111-111111111111",
          batchId: "22222222-2222-4222-a222-222222222222",
          medicineName: "Augmentin 625 Duo",
          batchNo: "AUG-01",
          qty: 400,
          freeQty: 20,
          ptrRatePaise: 15000,
          discountBp: 1000, // 10%
          gstRateBp: 1200, // 12%
        },
      ],
    });

    // Gross = 60,00,000p; 10% disc = 6,00,000p; Taxable = 54,00,000p (₹54,000); GST = 6,48,000p; Grand = 60,48,000p
    expect(summary.taxablePaise).toBe(5_400_000);
    expect(summary.gstPaise).toBe(648_000);
    expect(summary.grandTotalPaise).toBe(6_048_000);
    expect(summary.totalUnits).toBe(400);
    expect(summary.totalFreeUnits).toBe(20);
    expect(summary.requiresEwayBill).toBe(true);
  });

  it("parses Marg ERP open customer and supplier bills cleanly while ignoring non-positive rows", () => {
    const csv = [
      "Type,Party,BillNo,Date,Pending",
      "Customer,Ramesh Medical,INV-101,2026-11-01,2450.50",
      "Customer,Ramesh Medical,INV-102,2026-11-05,549.50",
      "Supplier,Cipla Distributors,BILL-77,2026-10-20,12000.00",
      "Customer,Settled Store,INV-099,2026-10-01,0.00",
    ].join("\n");

    const parsed = parseMargOpenBillsCsv(csv);
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toMatchObject({
      partyType: "customer",
      partyName: "Ramesh Medical",
      pendingAmountPaise: 245050,
    });
    expect(parsed[2]).toMatchObject({
      partyType: "supplier",
      partyName: "Cipla Distributors",
      pendingAmountPaise: 1200000,
    });
  });

  it("provides dedicated Schedule X compliance route so print back-links never 404", () => {
    const scheduleXPage = path.resolve(
      __dirname,
      "../../src/app/dashboard/compliance/schedule-x/page.tsx",
    );
    expect(fs.existsSync(scheduleXPage)).toBe(true);
  });
});
