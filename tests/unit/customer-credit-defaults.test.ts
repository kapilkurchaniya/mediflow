import { describe, expect, it } from "vitest";
import {
  DEFAULT_CUSTOMER_CREDIT_LIMIT_PAISE,
  DEFAULT_CUSTOMER_CREDIT_LIMIT_RUPEES,
  parseCreditLimitRupeesToPaise,
} from "@/lib/customers/credit-defaults";

describe("customer credit limit defaults", () => {
  it("sets default limit to ₹500 (50000 paise)", () => {
    expect(DEFAULT_CUSTOMER_CREDIT_LIMIT_RUPEES).toBe(500);
    expect(DEFAULT_CUSTOMER_CREDIT_LIMIT_PAISE).toBe(50_000);
  });

  it("uses fallback when blank and parses explicit rupee inputs accurately", () => {
    expect(parseCreditLimitRupeesToPaise(undefined)).toBe(50_000);
    expect(parseCreditLimitRupeesToPaise(null)).toBe(50_000);
    expect(parseCreditLimitRupeesToPaise("   ")).toBe(50_000);
    expect(parseCreditLimitRupeesToPaise("", 0)).toBe(0);
    expect(parseCreditLimitRupeesToPaise("0")).toBe(0);
    expect(parseCreditLimitRupeesToPaise("1500.5")).toBe(150_050);
    expect(parseCreditLimitRupeesToPaise("-100")).toBe(0);
    expect(parseCreditLimitRupeesToPaise("not-a-number")).toBe(0);
  });
});
