import { toPaise } from "@/lib/money";
import {
  DOSAGE_FORMS,
  defaultsForDosageForm,
  isDosageForm,
  type DosageForm,
} from "@/lib/packaging";
import { DEFAULT_GST_RATE_BP, isValidGstRateBp } from "@/lib/regulatory";

export const PACK_UNIT_OPTIONS = [
  "strip",
  "bottle",
  "pack",
  "box",
  "vial",
  "tube",
] as const;

export const PROVISIONAL_SCHEDULE_VALUES = ["none", "G", "H", "H1", "X", "narcotic"] as const;
export type ProvisionalScheduleValue = (typeof PROVISIONAL_SCHEDULE_VALUES)[number];

export type ProvisionalSettlementChoice = "deduct_later" | "write_off";

export function defaultLooseUnitForPack(packUnit: string): string {
  const norm = packUnit.trim().toLowerCase();
  if (norm === "strip") return "tablet";
  if (norm === "box") return "sachet";
  return "piece";
}

export function formatOwedQtySummary(
  owedBaseUnits: number,
  unitsPerPack: number,
  packUnit: string,
  looseUnit: string,
): string {
  const total = Math.max(0, Math.trunc(owedBaseUnits));
  const upp = Math.max(1, Math.trunc(unitsPerPack || 1));
  const pUnit = (packUnit || "pack").trim().toLowerCase();
  const lUnit = (looseUnit || "unit").trim().toLowerCase();
  const plural = (unit: string, count: number) => (count === 1 ? unit : `${unit}s`);

  if (upp <= 1) {
    return `${total} ${plural(pUnit, total)}`;
  }

  const packs = Math.floor(total / upp);
  const loose = total % upp;
  const parts: string[] = [];
  if (packs > 0) parts.push(`${packs} ${plural(pUnit, packs)}`);
  if (loose > 0) parts.push(`${loose} ${plural(lUnit, loose)}`);
  if (parts.length === 0) return `0 ${plural(lUnit, 0)}`;
  return `${parts.join(" + ")} (${total} ${plural(lUnit, total)})`;
}

/**
 * Parses a rupee string input into integer paise.
 * Returns `null` when blank, `Number.NaN` when invalid or negative.
 */
export function parseRupeesInputToPaise(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return Number.NaN;
  return toPaise(num);
}

/** Validates a strict YYYY-MM-DD calendar date. */
export function isValidExpiryIsoDate(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export interface NewPosItemFormValues {
  name: string;
  dosageForm: DosageForm | string;
  packSize: string;
  unitsPerPack: string;
  salePriceRupees: string;
  mrpRupees: string;
  gstRateBp: number;
  schedule: ProvisionalScheduleValue;
  purchasePriceRupees: string;
}

export function validateNewPosItemFields(values: NewPosItemFormValues):
  | {
      ok: true;
      data: {
        name: string;
        dosageForm: DosageForm;
        packSize: string | null;
        packUnit: string;
        looseUnit: string;
        unitsPerPack: number;
        salePricePaise: number;
        mrpPaise: number;
        purchasePricePaise?: number;
        gstRateBp: number;
        schedule: ProvisionalScheduleValue;
      };
    }
  | { ok: false; error: string } {
  const name = values.name.trim();
  if (!name) return { ok: false, error: "Medicine name is required." };

  if (!isDosageForm(values.dosageForm)) {
    return {
      ok: false,
      error: `Select a valid form (${DOSAGE_FORMS.join(", ")}).`,
    };
  }

  const formDefaults = defaultsForDosageForm(values.dosageForm);
  const upp = formDefaults.editableUnitsPerPack ? Number(values.unitsPerPack) : 1;
  if (!Number.isInteger(upp) || upp < 1 || upp > 10_000) {
    return { ok: false, error: `${formDefaults.unitsPerPackLabel} must be a whole number of at least 1.` };
  }

  const salePaise = parseRupeesInputToPaise(values.salePriceRupees);
  if (salePaise === null || Number.isNaN(salePaise) || salePaise <= 0) {
    return {
      ok: false,
      error: `Selling price per ${formDefaults.packUnit} must be greater than ₹0.`,
    };
  }

  const parsedMrp = parseRupeesInputToPaise(values.mrpRupees);
  if (Number.isNaN(parsedMrp) || (parsedMrp !== null && parsedMrp <= 0)) {
    return { ok: false, error: "MRP must be a valid amount greater than ₹0." };
  }
  const mrpPaise = parsedMrp ?? salePaise;
  if (salePaise > mrpPaise) {
    return { ok: false, error: "Selling price cannot exceed MRP." };
  }

  const purchasePaise = parseRupeesInputToPaise(values.purchasePriceRupees);
  if (Number.isNaN(purchasePaise)) {
    return { ok: false, error: "Purchase cost must be ₹0 or greater." };
  }

  const gstRateBp = Number.isInteger(values.gstRateBp) ? values.gstRateBp : DEFAULT_GST_RATE_BP;
  if (!isValidGstRateBp(gstRateBp)) {
    return { ok: false, error: "Choose a valid GST rate (0%, 5%, 12%, 18% or 28%)." };
  }

  return {
    ok: true,
    data: {
      name,
      dosageForm: formDefaults.value,
      packSize: values.packSize.trim() || null,
      packUnit: formDefaults.packUnit,
      looseUnit: formDefaults.looseUnit,
      unitsPerPack: upp,
      salePricePaise: salePaise,
      mrpPaise,
      ...(purchasePaise !== null ? { purchasePricePaise: purchasePaise } : {}),
      gstRateBp,
      schedule: values.schedule,
    },
  };
}

export interface MedicineCompletionFormValues {
  name: string;
  dosageForm: DosageForm | string;
  packSize: string;
  genericName: string;
  composition: string;
  strength: string;
  manufacturerId: string;
  hsn: string;
  barcode: string;
  packUnit: string;
  looseUnit: string;
  unitsPerPack: string;
  gstRateBp: number;
  schedule: ProvisionalScheduleValue;
  rxRequired: boolean;
  mrpRupees: string;
  salePriceRupees: string;
  purchasePriceRupees: string;
  reorderLevel: string;
  settlementChoice?: ProvisionalSettlementChoice;
}

export function validateMedicineCompletionFields(values: MedicineCompletionFormValues):
  | {
      ok: true;
      data: {
        name: string;
        dosageForm: DosageForm;
        packSize: string | null;
        genericName: string | null;
        composition: string | null;
        strength: string | null;
        manufacturerId: string | null;
        hsn: string;
        barcode: string | null;
        packUnit: string;
        looseUnit: string;
        unitsPerPack: number;
        gstRateBp: number;
        schedule: ProvisionalScheduleValue;
        rxRequired: boolean;
        mrpPaise: number;
        salePricePaise: number;
        purchasePricePaise?: number | null;
        reorderLevel: number;
        settlementChoice: ProvisionalSettlementChoice;
      };
    }
  | { ok: false; error: string } {
  const name = values.name.trim();
  if (!name) return { ok: false, error: "Medicine name is required." };

  if (!isDosageForm(values.dosageForm)) {
    return { ok: false, error: "Select a valid dosage form." };
  }
  const formDefaults = defaultsForDosageForm(values.dosageForm);

  const hsn = values.hsn.trim();
  if (!/^\d{4,8}$/.test(hsn)) {
    return { ok: false, error: "HSN code must be 4 to 8 digits." };
  }

  const packUnit = values.packUnit.trim().toLowerCase();
  if (!packUnit) return { ok: false, error: "Pack unit is required." };

  const upp = Number(values.unitsPerPack);
  if (!Number.isInteger(upp) || upp < 1 || upp > 10_000) {
    return { ok: false, error: "Units per pack must be a whole number of at least 1." };
  }
  if (!formDefaults.editableUnitsPerPack && upp !== 1) {
    return {
      ok: false,
      error: `${formDefaults.label} must use 1 unit per ${formDefaults.packUnit}.`,
    };
  }

  if (!isValidGstRateBp(values.gstRateBp)) {
    return { ok: false, error: "Choose a valid GST rate (0%, 5%, 12%, 18% or 28%)." };
  }

  const mrpPaise = parseRupeesInputToPaise(values.mrpRupees);
  if (mrpPaise === null || Number.isNaN(mrpPaise) || mrpPaise <= 0) {
    return { ok: false, error: "MRP must be greater than ₹0." };
  }

  const salePaise = parseRupeesInputToPaise(values.salePriceRupees);
  if (salePaise === null || Number.isNaN(salePaise) || salePaise <= 0) {
    return { ok: false, error: "Selling price must be greater than ₹0." };
  }

  if (salePaise > mrpPaise) {
    return { ok: false, error: "Selling price cannot exceed MRP." };
  }

  const purchasePaise = parseRupeesInputToPaise(values.purchasePriceRupees);
  if (Number.isNaN(purchasePaise)) {
    return { ok: false, error: "Purchase price must be ₹0 or greater." };
  }

  const reorder = values.reorderLevel.trim() === "" ? 10 : Number(values.reorderLevel);
  if (!Number.isInteger(reorder) || reorder < 0 || reorder > 100_000) {
    return { ok: false, error: "Reorder level must be a whole number of 0 or more." };
  }

  return {
    ok: true,
    data: {
      name,
      dosageForm: formDefaults.value,
      packSize: values.packSize.trim() || null,
      genericName: values.genericName.trim() || null,
      composition: values.composition.trim() || null,
      strength: values.strength.trim() || null,
      manufacturerId: values.manufacturerId.trim() || null,
      hsn,
      barcode: values.barcode.trim() || null,
      packUnit,
      looseUnit: values.looseUnit.trim().toLowerCase() || defaultLooseUnitForPack(packUnit),
      unitsPerPack: upp,
      gstRateBp: values.gstRateBp,
      schedule: values.schedule,
      rxRequired: values.schedule !== "none" ? true : values.rxRequired,
      mrpPaise,
      salePricePaise: salePaise,
      purchasePricePaise: purchasePaise,
      reorderLevel: reorder,
      settlementChoice: values.settlementChoice ?? "deduct_later",
    },
  };
}

export interface DoctorCompletionFormValues {
  name: string;
  regNo: string;
  qualification: string;
  specialization: string;
  hospital: string;
  phone: string;
  address: string;
}

export function validateDoctorCompletionFields(values: DoctorCompletionFormValues):
  | {
      ok: true;
      data: {
        name: string;
        regNo: string;
        qualification: string;
        specialization: string | null;
        hospital: string | null;
        phone: string | null;
        address: string | null;
      };
    }
  | { ok: false; error: string } {
  const name = values.name.trim();
  if (!name) return { ok: false, error: "Doctor name is required." };

  const regNo = values.regNo.trim();
  if (!regNo) return { ok: false, error: "Registration number is required." };

  const qualification = values.qualification.trim();
  if (!qualification) return { ok: false, error: "Qualification is required." };

  const hospital = values.hospital.trim() || null;
  const address = values.address.trim() || null;
  if (!hospital && !address) {
    return { ok: false, error: "At least one of hospital or address is required." };
  }

  return {
    ok: true,
    data: {
      name,
      regNo,
      qualification,
      specialization: values.specialization.trim() || null,
      hospital,
      phone: values.phone.trim() || null,
      address,
    },
  };
}

export function formatPendingSummaryText(medicineCount: number, doctorCount: number): string {
  const itemLabel = `${medicineCount} ${medicineCount === 1 ? "item" : "items"}`;
  const doctorLabel = `${doctorCount} ${doctorCount === 1 ? "doctor" : "doctors"}`;

  if (medicineCount > 0 && doctorCount > 0) {
    return `${itemLabel} and ${doctorLabel} were added during billing and still need details`;
  }
  if (medicineCount > 0) {
    return `${itemLabel} ${medicineCount === 1 ? "was" : "were"} added during billing and still ${medicineCount === 1 ? "needs" : "need"} details`;
  }
  if (doctorCount > 0) {
    return `${doctorLabel} ${doctorCount === 1 ? "was" : "were"} added during billing and still ${doctorCount === 1 ? "needs" : "need"} details`;
  }
  return "All provisional entries are complete.";
}

export const PROVISIONAL_REMINDER_DISABLED_KEY = "mediflow:provisional-reminder:disabled";

export function buildProvisionalReminderSessionKey(
  tenantId?: string | null,
  userId?: string | null,
): string {
  return `mediflow:provisional-reminder-shown:${tenantId || "default"}:${userId || "anon"}`;
}

export function shouldSkipProvisionalReminder(
  storage: Pick<Storage, "getItem"> | null | undefined,
  tenantId?: string | null,
  userId?: string | null,
): boolean {
  if (!storage) return false;
  if (storage.getItem(PROVISIONAL_REMINDER_DISABLED_KEY) === "1") return true;
  return Boolean(storage.getItem(buildProvisionalReminderSessionKey(tenantId, userId)));
}
