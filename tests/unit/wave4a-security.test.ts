import { describe, expect, it } from "vitest";
import { verifyRazorpaySignature } from "@/server/domain/mobile/razorpay-client";
import { signAccessToken, verifyAccessToken } from "@/server/domain/mobile/auth";
import { assertDeliveryOrderAccess } from "@/server/domain/mobile/delivery";
import { escapeCsvCell } from "@/lib/csv";
import { checkMobileAuthRateLimit } from "@/server/domain/mobile/rate-limit";

describe("Wave 4A Security Hardening", () => {
  it("fails closed on Razorpay webhook signature when secret or signature is missing/invalid", () => {
    expect(verifyRazorpaySignature('{"event":"payment.captured"}', "", "secret")).toBe(false);
    expect(verifyRazorpaySignature('{"event":"payment.captured"}', "deadbeef", "")).toBe(false);
    expect(verifyRazorpaySignature('{"event":"payment.captured"}', "short", "secret")).toBe(false);
  });

  it("returns null instead of throwing RangeError on malformed mobile JWT signatures", () => {
    const valid = signAccessToken({
      sub: "user-1",
      tenantId: "tenant-1",
      sid: "sess-1",
      did: "dev-1",
      role: "owner",
    });
    const [header, payload] = valid.split(".");
    expect(verifyAccessToken(`${header}.${payload}.short`)).toBeNull();
    expect(verifyAccessToken("not-even-three-parts")).toBeNull();
    expect(verifyAccessToken(valid)?.sub).toBe("user-1");
  });

  it("enforces store and delivery_staff boundaries in assertDeliveryOrderAccess", () => {
    expect(() =>
      assertDeliveryOrderAccess(
        { store_id: "store-2", delivery_staff_user_id: "driver-1" },
        "driver-1",
        { role: "manager", allStores: false, storeIds: ["store-1"] },
      ),
    ).toThrow(/STORE_ACCESS_DENIED/);

    expect(() =>
      assertDeliveryOrderAccess(
        { store_id: "store-1", delivery_staff_user_id: "driver-2" },
        "driver-1",
        { role: "delivery_staff", allStores: false, storeIds: ["store-1"] },
      ),
    ).toThrow(/DELIVERY_STAFF_MISMATCH/);

    expect(() =>
      assertDeliveryOrderAccess(
        { store_id: "store-1", delivery_staff_user_id: "driver-1" },
        "driver-1",
        { role: "delivery_staff", allStores: false, storeIds: ["store-1"] },
      ),
    ).not.toThrow();
  });

  it("neutralizes spreadsheet formula injection in CSV export cells", () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe(`"'+SUM(A1:A2)"`);
    expect(escapeCsvCell("-1+1")).toBe(`"'-1+1"`);
    expect(escapeCsvCell("@HYPERLINK")).toBe(`"'@HYPERLINK"`);
    expect(escapeCsvCell("\t=1+1")).toBe(`"'\t=1+1"`);
    expect(escapeCsvCell("Apollo Pharmacy")).toBe(`"Apollo Pharmacy"`);
    expect(escapeCsvCell(null)).toBe(`""`);
  });

  it("enforces mobile auth rate limits per key", () => {
    const key = `test-key-${Date.now()}`;
    expect(checkMobileAuthRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkMobileAuthRateLimit(key, 2, 60_000).allowed).toBe(true);
    const blocked = checkMobileAuthRateLimit(key, 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
