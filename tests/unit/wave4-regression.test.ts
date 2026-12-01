import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Wave 4B & 4C Regression Guards", () => {
  it("keeps service worker activation controlled via SKIP_WAITING and excludes /sw.js from static cache", () => {
    const swPath = path.resolve(process.cwd(), "public/sw.js");
    const swSource = fs.readFileSync(swPath, "utf8");

    expect(swSource).toContain('event.data.type === "SKIP_WAITING"');
    expect(swSource).toContain('url.pathname !== "/sw.js"');
    // install handler should not unconditionally call skipWaiting()
    const installBlock = swSource.slice(
      swSource.indexOf('addEventListener("install"'),
      swSource.indexOf('addEventListener("activate"'),
    );
    expect(installBlock).not.toContain("skipWaiting()");
  });

  it("defines hot-path composite indexes on batches, purchaseOrders, and purchases", () => {
    const inventorySchema = fs.readFileSync(
      path.resolve(process.cwd(), "src/server/db/schema/inventory.ts"),
      "utf8",
    );
    const purchasingSchema = fs.readFileSync(
      path.resolve(process.cwd(), "src/server/db/schema/purchasing.ts"),
      "utf8",
    );

    expect(inventorySchema).toContain("batches_tenant_store_expiry_active_idx");
    expect(purchasingSchema).toContain("po_tenant_store_status_idx");
    expect(purchasingSchema).toContain("purchases_tenant_store_status_date_idx");
  });
});
