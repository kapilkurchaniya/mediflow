import { describe, expect, it } from "vitest";
import {
  CompleteProvisionalDoctorInputSchema,
  CompleteProvisionalMedicineInputSchema,
  CreateProvisionalPosItemInputSchema,
  QuickAddDoctorInputSchema,
  computeProvisionalExpiryDate,
  generateProvisionalBatchNo,
  isDoctorDetailsComplete,
  isValidIsoDate,
} from "@/server/domain/provisional/validation";

describe("Provisional masters pure helpers & validation", () => {
  describe("generateProvisionalBatchNo", () => {
    it("formats batchNo as NEW-<YYYYMMDD>-<4 uppercase chars>", () => {
      const dt = new Date(2026, 11, 9, 10, 30, 0); // 2026-12-09 local
      const batchNo = generateProvisionalBatchNo(dt);
      expect(batchNo).toMatch(/^NEW-20261209-[A-Z]{4}$/);
    });

    it("produces distinct suffixes across repeated calls", () => {
      const dt = new Date(2026, 0, 15);
      const samples = new Set(Array.from({ length: 20 }, () => generateProvisionalBatchNo(dt)));
      expect(samples.size).toBeGreaterThan(1);
    });
  });

  describe("computeProvisionalExpiryDate", () => {
    it("returns today + 1 year as YYYY-MM-DD", () => {
      expect(computeProvisionalExpiryDate(new Date(2026, 5, 15))).toBe("2027-06-15");
      expect(computeProvisionalExpiryDate(new Date(2028, 1, 29))).toBe("2029-02-28");
    });
  });

  describe("isValidIsoDate", () => {
    it("accepts valid YYYY-MM-DD dates and rejects invalid ones", () => {
      expect(isValidIsoDate("2027-06-15")).toBe(true);
      expect(isValidIsoDate("2028-02-29")).toBe(true);
      expect(isValidIsoDate("2027-02-29")).toBe(false);
      expect(isValidIsoDate("2026-02-30")).toBe(false);
      expect(isValidIsoDate("2026-13-01")).toBe(false);
      expect(isValidIsoDate("15-06-2027")).toBe(false);
      expect(isValidIsoDate("")).toBe(false);
    });
  });

  describe("isDoctorDetailsComplete", () => {
    it("requires name, regNo, qualification, and at least one of hospital or address", () => {
      expect(
        isDoctorDetailsComplete({
          name: "Dr. Rao",
          regNo: "MCI-101",
          qualification: "MBBS",
          hospital: "City Hospital",
          address: null,
        }),
      ).toBe(true);

      expect(
        isDoctorDetailsComplete({
          name: "Dr. Rao",
          regNo: "MCI-101",
          qualification: "MBBS",
          hospital: null,
          address: "12 MG Road",
        }),
      ).toBe(true);

      expect(
        isDoctorDetailsComplete({
          name: "Dr. Rao",
          regNo: "MCI-101",
          qualification: "  ",
          hospital: "City Hospital",
          address: null,
        }),
      ).toBe(false);

      expect(
        isDoctorDetailsComplete({
          name: "Dr. Rao",
          regNo: "MCI-101",
          qualification: "MBBS",
          hospital: "",
          address: "  ",
        }),
      ).toBe(false);
    });
  });

  describe("CreateProvisionalPosItemInputSchema", () => {
    it("applies defaults and accepts valid input", () => {
      const parsed = CreateProvisionalPosItemInputSchema.parse({
        name: "  New Relief Tab  ",
        dosageForm: "tablet",
        packSize: "10 tablets",
        packUnit: "strip",
        unitsPerPack: 10,
        salePricePaise: 5000,
      });
      expect(parsed).toMatchObject({
        name: "New Relief Tab",
        dosageForm: "tablet",
        packSize: "10 tablets",
        packUnit: "strip",
        unitsPerPack: 10,
        salePricePaise: 5000,
        gstRateBp: 500,
        schedule: "none",
      });
    });

    it("rejects invalid dosage form and enforces unitsPerPack = 1 for fixed forms", () => {
      expect(
        CreateProvisionalPosItemInputSchema.safeParse({
          name: "Unknown Form Item",
          dosageForm: "elixir",
          salePricePaise: 5000,
        }).success,
      ).toBe(false);

      expect(
        CreateProvisionalPosItemInputSchema.safeParse({
          name: "Cough Syrup",
          dosageForm: "syrup",
          unitsPerPack: 10,
          salePricePaise: 12000,
        }).success,
      ).toBe(false);

      expect(
        CreateProvisionalPosItemInputSchema.safeParse({
          name: "Cough Syrup",
          dosageForm: "syrup",
          unitsPerPack: 1,
          salePricePaise: 12000,
        }).success,
      ).toBe(true);

      expect(
        CreateProvisionalPosItemInputSchema.safeParse({
          name: "Skin Cream",
          dosageForm: "ointment",
          unitsPerPack: 2,
          salePricePaise: 8500,
        }).success,
      ).toBe(false);
    });

    it("rejects non-positive, non-integer, out-of-range, invalid GST, and sale > MRP", () => {
      expect(
        CreateProvisionalPosItemInputSchema.safeParse({
          name: "X",
          dosageForm: "tablet",
          salePricePaise: 0,
        }).success,
      ).toBe(false);
      expect(
        CreateProvisionalPosItemInputSchema.safeParse({
          name: "X",
          dosageForm: "tablet",
          salePricePaise: -100,
        }).success,
      ).toBe(false);
      expect(
        CreateProvisionalPosItemInputSchema.safeParse({
          name: "X",
          dosageForm: "tablet",
          salePricePaise: 125.5,
        }).success,
      ).toBe(false);
      expect(
        CreateProvisionalPosItemInputSchema.safeParse({
          name: "X",
          dosageForm: "tablet",
          salePricePaise: 5000,
          mrpPaise: 4500,
        }).success,
      ).toBe(false);
      expect(
        CreateProvisionalPosItemInputSchema.safeParse({
          name: "X",
          dosageForm: "tablet",
          salePricePaise: 5000,
          unitsPerPack: 1.5,
        }).success,
      ).toBe(false);
      expect(
        CreateProvisionalPosItemInputSchema.safeParse({
          name: "X",
          dosageForm: "tablet",
          salePricePaise: 5000,
          gstRateBp: 1000,
        }).success,
      ).toBe(false);
    });
  });

  describe("CompleteProvisionalMedicineInputSchema", () => {
    const validBase = {
      medicineId: "11111111-1111-4111-8111-111111111111",
      name: "Dolo 650",
      dosageForm: "tablet" as const,
      packSize: "15 tablets",
      hsn: "30049099",
      packUnit: "strip",
      unitsPerPack: 15,
      gstRateBp: 500,
      schedule: "none" as const,
      mrpPaise: 3500,
      salePricePaise: 3200,
    };

    it("validates HSN (4-8 digits), dosageForm, fixed unitsPerPack, and sale <= MRP", () => {
      expect(CompleteProvisionalMedicineInputSchema.safeParse(validBase).success).toBe(true);
      expect(
        CompleteProvisionalMedicineInputSchema.safeParse({ ...validBase, hsn: "3004" }).success,
      ).toBe(true);
      expect(
        CompleteProvisionalMedicineInputSchema.safeParse({ ...validBase, hsn: "123" }).success,
      ).toBe(false);
      expect(
        CompleteProvisionalMedicineInputSchema.safeParse({ ...validBase, hsn: "3004A" }).success,
      ).toBe(false);
      expect(
        CompleteProvisionalMedicineInputSchema.safeParse({
          ...validBase,
          dosageForm: "drops",
          packUnit: "bottle",
          unitsPerPack: 5,
        }).success,
      ).toBe(false);
      expect(
        CompleteProvisionalMedicineInputSchema.safeParse({
          ...validBase,
          dosageForm: "drops",
          packUnit: "bottle",
          unitsPerPack: 1,
        }).success,
      ).toBe(true);
      expect(
        CompleteProvisionalMedicineInputSchema.safeParse({
          ...validBase,
          salePricePaise: 4000,
          mrpPaise: 3500,
        }).success,
      ).toBe(false);
    });
  });

  describe("CompleteProvisionalDoctorInputSchema & QuickAddDoctorInputSchema", () => {
    it("enforces required qualification and at least one of hospital or address", () => {
      const base = {
        doctorId: "11111111-1111-4111-8111-111111111111",
        name: "Dr. Meera Nair",
        regNo: "KMC-4421",
        qualification: "MBBS, MD",
        hospital: "Apollo Clinic",
      };
      expect(CompleteProvisionalDoctorInputSchema.safeParse(base).success).toBe(true);
      expect(
        CompleteProvisionalDoctorInputSchema.safeParse({
          ...base,
          hospital: null,
          address: "10 Park Street",
        }).success,
      ).toBe(true);
      expect(
        CompleteProvisionalDoctorInputSchema.safeParse({ ...base, qualification: "  " }).success,
      ).toBe(false);
      expect(
        CompleteProvisionalDoctorInputSchema.safeParse({ ...base, hospital: " ", address: "" })
          .success,
      ).toBe(false);
      expect(
        QuickAddDoctorInputSchema.safeParse({ name: "Dr. A", regNo: "REG-1" }).success,
      ).toBe(true);
    });
  });
});
