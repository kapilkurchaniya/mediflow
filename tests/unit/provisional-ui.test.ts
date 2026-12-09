import { describe, expect, it } from "vitest";
import {
  PROVISIONAL_REMINDER_DISABLED_KEY,
  buildProvisionalReminderSessionKey,
  defaultLooseUnitForPack,
  formatOwedQtySummary,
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

  it("maps default loose unit by pack unit, validates dates, and formats owed quantities", () => {
    expect(defaultLooseUnitForPack("strip")).toBe("tablet");
    expect(defaultLooseUnitForPack("box")).toBe("sachet");
    expect(defaultLooseUnitForPack("bottle")).toBe("piece");
    expect(isValidExpiryIsoDate("2028-02-29")).toBe(true);
    expect(isValidExpiryIsoDate("2027-02-29")).toBe(false);
    expect(isValidExpiryIsoDate("2027-13-01")).toBe(false);
    expect(formatOwedQtySummary(13, 10, "strip", "tablet")).toBe("1 strip + 3 tablets (13 tablets)");
    expect(formatOwedQtySummary(20, 10, "strip", "tablet")).toBe("2 strips (20 tablets)");
    expect(formatOwedQtySummary(3, 1, "bottle", "piece")).toBe("3 bottles");
  });

  it("validates Bill a New Item form values with dosageForm and dynamic labels", () => {
    const okTablet = validateNewPosItemFields({
      name: "  Dolo 650  ",
      dosageForm: "tablet",
      packSize: "15 tablets",
      unitsPerPack: "15",
      salePriceRupees: "32.50",
      mrpRupees: "",
      gstRateBp: 500,
      schedule: "none",
      purchasePriceRupees: "21.00",
    });
    expect(okTablet).toEqual({
      ok: true,
      data: {
        name: "Dolo 650",
        dosageForm: "tablet",
        packSize: "15 tablets",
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

    const okSyrup = validateNewPosItemFields({
      name: "Benadryl",
      dosageForm: "syrup",
      packSize: "100 ml",
      unitsPerPack: "1",
      salePriceRupees: "120",
      mrpRupees: "125",
      gstRateBp: 500,
      schedule: "none",
      purchasePriceRupees: "",
    });
    expect(okSyrup).toEqual({
      ok: true,
      data: {
        name: "Benadryl",
        dosageForm: "syrup",
        packSize: "100 ml",
        packUnit: "bottle",
        looseUnit: "piece",
        unitsPerPack: 1,
        salePricePaise: 12000,
        mrpPaise: 12500,
        gstRateBp: 500,
        schedule: "none",
      },
    });

    const overMrp = validateNewPosItemFields({
      name: "Item",
      dosageForm: "tablet",
      packSize: "",
      unitsPerPack: "10",
      salePriceRupees: "50",
      mrpRupees: "40",
      gstRateBp: 500,
      schedule: "none",
      purchasePriceRupees: "",
    });
    expect(overMrp).toEqual({ ok: false, error: "Selling price cannot exceed MRP." });

    const zeroBottleSale = validateNewPosItemFields({
      name: "Item",
      dosageForm: "syrup",
      packSize: "",
      unitsPerPack: "1",
      salePriceRupees: "0",
      mrpRupees: "",
      gstRateBp: 500,
      schedule: "none",
      purchasePriceRupees: "",
    });
    expect(zeroBottleSale).toEqual({
      ok: false,
      error: "Selling price per bottle must be greater than ₹0.",
    });
  });

  it("validates medicine completion form fields without batch inputs", () => {
    const base = {
      name: "Dolo 650",
      dosageForm: "tablet" as const,
      packSize: "15 tablets",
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
      settlementChoice: "deduct_later" as const,
    };
    const res = validateMedicineCompletionFields(base);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.dosageForm).toBe("tablet");
      expect(res.data.packSize).toBe("15 tablets");
      expect(res.data.mrpPaise).toBe(3500);
      expect(res.data.salePricePaise).toBe(3200);
      expect(res.data.purchasePricePaise).toBe(2200);
      expect(res.data.settlementChoice).toBe("deduct_later");
    }

    expect(validateMedicineCompletionFields({ ...base, hsn: "123" })).toEqual({
      ok: false,
      error: "HSN code must be 4 to 8 digits.",
    });
    expect(
      validateMedicineCompletionFields({
        ...base,
        dosageForm: "syrup",
        packUnit: "bottle",
        looseUnit: "piece",
        unitsPerPack: "5",
      }).ok,
    ).toBe(false);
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
