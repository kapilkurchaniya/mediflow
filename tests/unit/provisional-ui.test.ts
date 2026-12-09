import { describe, expect, it } from "vitest";
import {
  PROVISIONAL_REMINDER_DISABLED_KEY,
  buildProvisionalReminderSessionKey,
  defaultLooseUnitForPack,
  formatPendingSummaryText,
  isValidExpiryIsoDate,
  parseRupeesInputToPaise,
  shouldSkipProvisionalReminder,
  validateDoctorCompletionFields,
  validateMedicineCompletionFields,
  validateNewPosItemFields,
} from "@/lib/provisional-ui";

describe("Provisional UI pure client helpers", () => {
  it("converts rupee inputs to integer paise cleanly", () => {
    expect(parseRupeesInputToPaise("")).toBeNull();
    expect(parseRupeesInputToPaise("   ")).toBeNull();
    expect(parseRupeesInputToPaise("32.50")).toBe(3250);
    expect(parseRupeesInputToPaise("0")).toBe(0);
    expect(Number.isNaN(parseRupeesInputToPaise("-5"))).toBe(true);
    expect(Number.isNaN(parseRupeesInputToPaise("abc"))).toBe(true);
  });

  it("maps default loose unit by pack unit and validates expiry dates", () => {
    expect(defaultLooseUnitForPack("strip")).toBe("tablet");
    expect(defaultLooseUnitForPack("bottle")).toBe("unit");
    expect(isValidExpiryIsoDate("2028-02-29")).toBe(true);
    expect(isValidExpiryIsoDate("2027-02-29")).toBe(false);
    expect(isValidExpiryIsoDate("2027-13-01")).toBe(false);
  });

  it("validates Bill a New Item form values and converts rupees to paise", () => {
    const ok = validateNewPosItemFields({
      name: "  Dolo 650  ",
      packUnit: "strip",
      unitsPerPack: "15",
      salePriceRupees: "32.50",
      mrpRupees: "",
      gstRateBp: 500,
      schedule: "none",
      purchasePriceRupees: "21.00",
    });
    expect(ok).toEqual({
      ok: true,
      data: {
        name: "Dolo 650",
        packUnit: "strip",
        looseUnit: "tablet",
        unitsPerPack: 15,
        salePricePaise: 3250,
        mrpPaise: 3250,
        purchasePricePaise: 2100,
        gstRateBp: 500,
        schedule: "none",
      },
    });

    const overMrp = validateNewPosItemFields({
      name: "Item",
      packUnit: "strip",
      unitsPerPack: "1",
      salePriceRupees: "50",
      mrpRupees: "40",
      gstRateBp: 500,
      schedule: "none",
      purchasePriceRupees: "",
    });
    expect(overMrp).toEqual({ ok: false, error: "Selling price cannot exceed MRP." });

    const zeroSale = validateNewPosItemFields({
      name: "Item",
      packUnit: "strip",
      unitsPerPack: "1",
      salePriceRupees: "0",
      mrpRupees: "",
      gstRateBp: 500,
      schedule: "none",
      purchasePriceRupees: "",
    });
    expect(zeroSale.ok).toBe(false);
  });

  it("validates medicine completion form fields", () => {
    const base = {
      name: "Dolo 650",
      genericName: "Paracetamol",
      composition: "",
      strength: "650mg",
      manufacturerId: "",
      hsn: "30049099",
      barcode: "",
      packUnit: "strip",
      looseUnit: "tablet",
      unitsPerPack: "15",
      gstRateBp: 500,
      schedule: "none" as const,
      rxRequired: false,
      mrpRupees: "35",
      salePriceRupees: "32",
      purchasePriceRupees: "22",
      reorderLevel: "10",
      batchNo: "dl650a",
      expiryDate: "2028-10-31",
    };
    const res = validateMedicineCompletionFields(base);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.batchNo).toBe("DL650A");
      expect(res.data.mrpPaise).toBe(3500);
      expect(res.data.salePricePaise).toBe(3200);
      expect(res.data.purchasePricePaise).toBe(2200);
    }

    expect(validateMedicineCompletionFields({ ...base, hsn: "123" })).toEqual({
      ok: false,
      error: "HSN code must be 4 to 8 digits.",
    });
    expect(validateMedicineCompletionFields({ ...base, batchNo: "  " }).ok).toBe(false);
  });

  it("validates doctor completion form fields", () => {
    expect(
      validateDoctorCompletionFields({
        name: "Dr. Rao",
        regNo: "MCI-1",
        qualification: "MBBS",
        specialization: "",
        hospital: "City Care",
        phone: "",
        address: "",
      }).ok,
    ).toBe(true);

    expect(
      validateDoctorCompletionFields({
        name: "Dr. Rao",
        regNo: "MCI-1",
        qualification: "",
        specialization: "",
        hospital: "City Care",
        phone: "",
        address: "",
      }),
    ).toEqual({ ok: false, error: "Qualification is required." });

    expect(
      validateDoctorCompletionFields({
        name: "Dr. Rao",
        regNo: "MCI-1",
        qualification: "MBBS",
        specialization: "",
        hospital: "",
        phone: "",
        address: "",
      }),
    ).toEqual({ ok: false, error: "At least one of hospital or address is required." });
  });

  it("formats pending summary text, sessionStorage key, and reminder skip logic", () => {
    expect(formatPendingSummaryText(2, 1)).toBe(
      "2 items and 1 doctor were added during billing and still need details",
    );
    expect(formatPendingSummaryText(1, 0)).toBe(
      "1 item was added during billing and still needs details",
    );
    expect(formatPendingSummaryText(0, 2)).toBe(
      "2 doctors were added during billing and still need details",
    );
    expect(buildProvisionalReminderSessionKey("t1", "u1")).toBe(
      "mediflow:provisional-reminder-shown:t1:u1",
    );

    const store = new Map<string, string>();
    const fakeStorage = { getItem: (k: string) => store.get(k) ?? null };
    expect(shouldSkipProvisionalReminder(fakeStorage, "t1", "u1")).toBe(false);

    store.set(buildProvisionalReminderSessionKey("t1", "u1"), "1");
    expect(shouldSkipProvisionalReminder(fakeStorage, "t1", "u1")).toBe(true);
    expect(shouldSkipProvisionalReminder(fakeStorage, "t2", "u1")).toBe(false);

    store.clear();
    store.set(PROVISIONAL_REMINDER_DISABLED_KEY, "1");
    expect(shouldSkipProvisionalReminder(fakeStorage, "t2", "u1")).toBe(true);
  });
});
