import { addYears, format } from "date-fns";
import { z } from "zod";
import { DOSAGE_FORMS, defaultsForDosageForm } from "@/lib/packaging";
import { DEFAULT_GST_RATE_BP, isValidGstRateBp } from "@/lib/regulatory";

export const PROVISIONAL_SCHEDULES = ["none", "G", "H", "H1", "X", "narcotic"] as const;
export type ProvisionalSchedule = (typeof PROVISIONAL_SCHEDULES)[number];

const UPPERCASE_ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Generates a provisional batch number: `NEW-<YYYYMMDD>-<4 random uppercase chars>`. */
export function generateProvisionalBatchNo(now: Date = new Date()): string {
  const datePart = format(now, "yyyyMMdd");
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += UPPERCASE_ALPHA[bytes[i] % UPPERCASE_ALPHA.length];
  }
  return `NEW-${datePart}-${suffix}`;
}

/** Computes default provisional batch expiry date (today + 1 year, formatted YYYY-MM-DD). */
export function computeProvisionalExpiryDate(now: Date = new Date()): string {
  return format(addYears(now, 1), "yyyy-MM-dd");
}

/** Validates a strict calendar ISO date (`YYYY-MM-DD`). */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Checks whether a doctor record has all required fields to clear `needs_completion`. */
export function isDoctorDetailsComplete(doc: {
  name?: string | null;
  regNo?: string | null;
  qualification?: string | null;
  hospital?: string | null;
  address?: string | null;
}): boolean {
  const hasName = Boolean(doc.name?.trim());
  const hasRegNo = Boolean(doc.regNo?.trim());
  const hasQualification = Boolean(doc.qualification?.trim());
  const hasLocation = Boolean(doc.hospital?.trim() || doc.address?.trim());
  return hasName && hasRegNo && hasQualification && hasLocation;
}

export const CreateProvisionalPosItemInputSchema = z
  .object({
    name: z.string().trim().min(1, "Medicine name is required").max(200, "Medicine name is too long"),
    dosageForm: z.enum(DOSAGE_FORMS, { message: "Select a valid dosage form." }),
    packSize: z.string().trim().max(100, "Pack size is too long").optional().nullable(),
    packUnit: z.string().trim().min(1, "Pack unit is required").max(30).optional(),
    looseUnit: z.string().trim().min(1).max(30).optional(),
    unitsPerPack: z
      .number()
      .int("Units per pack must be a whole number")
      .min(1, "Units per pack must be at least 1")
      .max(10_000, "Units per pack is out of range")
      .optional(),
    salePricePaise: z
      .number()
      .int("Selling price must be a whole number of paise")
      .positive("Selling price must be greater than zero")
      .max(100_000_000, "Selling price is out of range"),
    mrpPaise: z
      .number()
      .int("MRP must be a whole number of paise")
      .positive("MRP must be greater than zero")
      .max(100_000_000, "MRP is out of range")
      .optional()
      .nullable(),
    purchasePricePaise: z
      .number()
      .int("Purchase price must be a whole number of paise")
      .min(0, "Purchase price cannot be negative")
      .max(100_000_000, "Purchase price is out of range")
      .optional()
      .nullable(),
    gstRateBp: z
      .number()
      .int("GST rate must be an integer")
      .refine(isValidGstRateBp, "Choose a valid GST rate (0%, 5%, 12%, 18% or 28%).")
      .default(DEFAULT_GST_RATE_BP),
    schedule: z.enum(PROVISIONAL_SCHEDULES).default("none"),
  })
  .superRefine((val, ctx) => {
    const formDefaults = defaultsForDosageForm(val.dosageForm);
    if (!formDefaults.editableUnitsPerPack && val.unitsPerPack !== undefined && val.unitsPerPack !== 1) {
      ctx.addIssue({
        code: "custom",
        path: ["unitsPerPack"],
        message: `${formDefaults.label} must use 1 unit per ${formDefaults.packUnit}.`,
      });
    }
    const effectiveMrp = val.mrpPaise ?? val.salePricePaise;
    if (val.salePricePaise > effectiveMrp) {
      ctx.addIssue({
        code: "custom",
        path: ["salePricePaise"],
        message: "Selling price cannot exceed MRP.",
      });
    }
  });

export type CreateProvisionalPosItemInput = z.input<typeof CreateProvisionalPosItemInputSchema>;
export type ParsedProvisionalPosItemInput = z.output<typeof CreateProvisionalPosItemInputSchema>;

export const QuickAddDoctorInputSchema = z.object({
  name: z.string().trim().min(1, "Doctor name is required").max(200),
  regNo: z.string().trim().min(1, "Medical Council Registration Number is required").max(100),
  hospital: z.string().trim().max(200).optional().nullable(),
});

export type QuickAddDoctorInput = z.input<typeof QuickAddDoctorInputSchema>;

export const PROVISIONAL_SETTLEMENT_CHOICES = ["deduct_later", "write_off"] as const;
export type ProvisionalSettlementChoice = (typeof PROVISIONAL_SETTLEMENT_CHOICES)[number];

export const CompleteProvisionalMedicineInputSchema = z
  .object({
    medicineId: z.string().uuid("Invalid medicine ID"),
    name: z.string().trim().min(1, "Medicine name is required").max(200),
    dosageForm: z.enum(DOSAGE_FORMS, { message: "Select a valid dosage form." }),
    packSize: z.string().trim().max(100, "Pack size is too long").optional().nullable(),
    genericName: z.string().trim().max(200).optional().nullable(),
    composition: z.string().trim().max(500).optional().nullable(),
    strength: z.string().trim().max(100).optional().nullable(),
    manufacturerId: z.string().uuid("Invalid manufacturer ID").optional().nullable(),
    hsn: z.string().trim().regex(/^\d{4,8}$/, "HSN code must be 4 to 8 digits"),
    barcode: z.string().trim().max(100).optional().nullable(),
    packUnit: z.string().trim().min(1, "Pack unit is required").max(30),
    looseUnit: z.string().trim().min(1).max(30).optional().nullable(),
    unitsPerPack: z
      .number()
      .int("Units per pack must be a whole number")
      .min(1, "Units per pack must be at least 1")
      .max(10_000, "Units per pack is out of range"),
    gstRateBp: z
      .number()
      .int("GST rate must be an integer")
      .refine(isValidGstRateBp, "Choose a valid GST rate (0%, 5%, 12%, 18% or 28%)."),
    schedule: z.enum(PROVISIONAL_SCHEDULES),
    rxRequired: z.boolean().optional(),
    mrpPaise: z
      .number()
      .int("MRP must be a whole number of paise")
      .positive("MRP must be greater than zero")
      .max(100_000_000, "MRP is out of range"),
    salePricePaise: z
      .number()
      .int("Selling price must be a whole number of paise")
      .positive("Selling price must be greater than zero")
      .max(100_000_000, "Selling price is out of range"),
    purchasePricePaise: z
      .number()
      .int("Purchase price must be a whole number of paise")
      .min(0, "Purchase price cannot be negative")
      .max(100_000_000, "Purchase price is out of range")
      .optional()
      .nullable(),
    reorderLevel: z
      .number()
      .int("Reorder level must be a whole number")
      .min(0, "Reorder level must be 0 or more")
      .max(100_000)
      .optional()
      .default(10),
    settlementChoice: z.enum(PROVISIONAL_SETTLEMENT_CHOICES).optional().default("deduct_later"),
  })
  .superRefine((val, ctx) => {
    const formDefaults = defaultsForDosageForm(val.dosageForm);
    if (!formDefaults.editableUnitsPerPack && val.unitsPerPack !== 1) {
      ctx.addIssue({
        code: "custom",
        path: ["unitsPerPack"],
        message: `${formDefaults.label} must use 1 unit per ${formDefaults.packUnit}.`,
      });
    }
    if (val.salePricePaise > val.mrpPaise) {
      ctx.addIssue({
        code: "custom",
        path: ["salePricePaise"],
        message: "Selling price cannot exceed MRP.",
      });
    }
  });

export type CompleteProvisionalMedicineInput = z.input<typeof CompleteProvisionalMedicineInputSchema>;

export const WriteOffProvisionalOwedStockInputSchema = z.object({
  medicineId: z.string().uuid("Invalid medicine ID"),
});

export type WriteOffProvisionalOwedStockInput = z.input<typeof WriteOffProvisionalOwedStockInputSchema>;

export const CompleteProvisionalDoctorInputSchema = z
  .object({
    doctorId: z.string().uuid("Invalid doctor ID"),
    name: z.string().trim().min(1, "Doctor name is required").max(200),
    regNo: z.string().trim().min(1, "Registration number is required").max(100),
    qualification: z.string().trim().min(1, "Qualification is required").max(200),
    specialization: z.string().trim().max(200).optional().nullable(),
    hospital: z.string().trim().max(200).optional().nullable(),
    phone: z.string().trim().max(30).optional().nullable(),
    address: z.string().trim().max(500).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (!val.hospital?.trim() && !val.address?.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["hospital"],
        message: "At least one of hospital or address is required.",
      });
    }
  });

export type CompleteProvisionalDoctorInput = z.input<typeof CompleteProvisionalDoctorInputSchema>;
