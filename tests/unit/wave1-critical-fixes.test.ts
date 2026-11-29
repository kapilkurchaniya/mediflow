import { describe, expect, it } from "vitest";
import { buildGstr1JsonPayload, computeStatutoryGstSetoff, type Gstr1Summary } from "@/server/domain/gst";
import { mapHeldItemsToCartLines } from "@/app/dashboard/sales/pos/_data/posData";

describe("computeStatutoryGstSetoff (Sec 49(5) / Rule 88A)", () => {
  it("cross-utilizes excess IGST ITC against CGST then SGST", () => {
    const res = computeStatutoryGstSetoff(
      { cgst: 600, sgst: 600, igst: 200 },
      { cgst: 100, sgst: 100, igst: 1000 },
    );

    // 1000 IGST clears 200 IGST -> 800 remaining: 600 goes to CGST (0 left), 200 goes to SGST (400 left -> 100 SGST ITC -> 300 net SGST; 100 CGST ITC cf)
    expect(res.netPayable).toEqual({ cgst: 0, sgst: 300, igst: 0 });
    expect(res.carriedForward).toEqual({ cgst: 100, sgst: 0, igst: 0 });
  });

  it("never offsets CGST ITC against SGST liability or vice versa", () => {
    const res = computeStatutoryGstSetoff(
      { cgst: 100, sgst: 500, igst: 0 },
      { cgst: 400, sgst: 100, igst: 0 },
    );

    expect(res.netPayable).toEqual({ cgst: 0, sgst: 400, igst: 0 });
    expect(res.carriedForward).toEqual({ cgst: 300, sgst: 0, igst: 0 });
  });
});

describe("buildGstr1JsonPayload grouping and inferred tax rate", () => {
  it("groups multiple B2B invoices by buyer GSTIN and derives actual GST rate%", () => {
    const summary: Gstr1Summary = {
      period: { month: 11, year: 2026, fromDate: "2026-11-01", toDate: "2026-11-30" },
      b2b: [
        {
          id: "1",
          docNo: "INV-1",
          docDate: "2026-11-05",
          partyName: "City Clinic",
          partyGstin: "27GSPTE0985F1Z5",
          placeOfSupply: "27-Maharashtra",
          taxableAmount: 10000,
          cgst: 900,
          sgst: 900,
          igst: 0,
          total: 11800,
          irn: null,
          status: "active",
        },
        {
          id: "2",
          docNo: "INV-2",
          docDate: "2026-11-06",
          partyName: "City Clinic",
          partyGstin: "27GSPTE0985F1Z5",
          placeOfSupply: "27-Maharashtra",
          taxableAmount: 10000,
          cgst: 250,
          sgst: 250,
          igst: 0,
          total: 10500,
          irn: null,
          status: "active",
        },
      ],
      b2cl: [],
      b2cs: [],
      cdnr: [],
      hsnSummary: [],
      docSummary: { totalIssued: 2, cancelled: 0, netIssued: 2, fromDocNo: "INV-1", toDocNo: "INV-2" },
      totals: {
        taxable: 20000,
        cgst: 1150,
        sgst: 1150,
        igst: 0,
        cess: 0,
        totalTax: 2300,
        grossTotal: 22300,
        b2bCount: 2,
        b2cCount: 0,
      },
    };

    const json = buildGstr1JsonPayload(summary, "27AAPCS1234F1ZD");
    expect(json.b2b).toHaveLength(1);
    expect(json.b2b[0].ctin).toBe("27GSPTE0985F1Z5");
    expect(json.b2b[0].inv).toHaveLength(2);
    expect(json.b2b[0].inv[0].itms[0].itm_det.rt).toBe(18);
    expect(json.b2b[0].inv[1].itms[0].itm_det.rt).toBe(5);
  });
});

describe("mapHeldItemsToCartLines", () => {
  it("hydrates live availableQtyOnHand, compliance metadata, and falls back zero saleRate to mrp", () => {
    const lines = mapHeldItemsToCartLines([
      {
        medicineId: "med-1",
        medicineName: "Augmentin 625",
        batchId: "batch-1",
        batchNo: "B1",
        expiryDate: "2027-06-30",
        packQty: 1,
        looseQty: 0,
        unitsPerPack: 10,
        packUnit: "strip",
        looseUnit: "tablet",
        rate: 0,
        mrp: 20000,
        discountBp: 500,
        gstRateBp: 1200,
        availableQtyOnHand: 35,
        isAvailable: true,
        isExpired: false,
        isStockShortage: false,
        priceChanged: false,
        currentRate: 0,
        rxRequired: true,
        schedule: "H1",
      },
    ]);

    expect(lines[0].qtyOnHand).toBe(35);
    expect(lines[0].totalAvailableStock).toBe(35);
    expect(lines[0].saleRate).toBe(20000);
    expect(lines[0].rxRequired).toBe(true);
    expect(lines[0].schedule).toBe("H1");
  });
});
