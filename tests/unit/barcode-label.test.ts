import { describe, expect, it } from "vitest";
import {
  encodeCode128B,
  generateCode128Svg,
  generateLabelPrintHtml,
  generateTsplLabel,
  generateZplLabel,
} from "@/lib/barcode/label-printer";

describe("Barcode Label Printer", () => {
  const sample = {
    storeName: "Main Pharmacy",
    medicineName: "Dolo 650 Tablet",
    batchNo: "B1234",
    expiryDate: "2027-08-31",
    mrpPaise: 3250,
    barcode: "890123456789",
    copies: 3,
  };

  it("encodes Code-128B bars with start, data, checksum, and stop patterns", () => {
    const widths = encodeCode128B("ABC123");
    // Start (6) + 6 chars (36) + checksum (6) + stop (7) = 55 modules
    expect(widths).toHaveLength(55);
    expect(widths.every((w) => w >= 1 && w <= 4)).toBe(true);
  });

  it("generates a valid SVG barcode", () => {
    const svg = generateCode128Svg("890123456789");
    expect(svg).toContain("<svg");
    expect(svg).toContain("<rect ");
    expect(svg).toContain('aria-label="Barcode 890123456789"');
  });

  it("generates printable HTML with requested sticker copies", () => {
    const html = generateLabelPrintHtml(sample);
    const matches = html.match(/class="sticker"/g) ?? [];
    expect(matches).toHaveLength(3);
    expect(html).toContain("Dolo 650 Tablet");
    expect(html).toContain("MRP ₹32.50");
    expect(html).toContain("window.print()");
  });

  it("generates TSPL (.prn) and ZPL (.zpl) with copies", () => {
    const tspl = generateTsplLabel(sample);
    expect(tspl).toContain("SIZE 50 mm, 25 mm");
    expect(tspl).toContain("PRINT 1,3");

    const zpl = generateZplLabel(sample);
    expect(zpl).toContain("^XA");
    expect(zpl).toContain("^PQ3");
    expect(zpl).toContain("^XZ");
  });
});
