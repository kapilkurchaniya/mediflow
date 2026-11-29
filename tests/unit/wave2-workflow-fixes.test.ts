import { describe, it, expect, vi } from "vitest";
import { schema, type DbOrTx } from "@/server/db";
import { getOpenSupplierInvoices } from "@/server/domain/suppliers";
import { getStockAuditSessionDetails, getPrintCountSheetData } from "@/server/domain/inventory/stocktake/queries";

describe("Wave 2 High-Impact Workflow Fixes", () => {
  describe("getOpenSupplierInvoices", () => {
    it("subtracts payment allocations and filters out fully settled bills", async () => {
      const mockPurchases = [
        {
          id: "pur-full",
          purchaseNo: "GRN-001",
          supplierInvoiceNo: "SUP-1",
          invoiceDate: "2026-11-01",
          totalAmount: 100000, // ₹1,000
          returnedAmount: 10000, // ₹100
        },
        {
          id: "pur-partial",
          purchaseNo: "GRN-002",
          supplierInvoiceNo: "SUP-2",
          invoiceDate: "2026-11-02",
          totalAmount: 50000, // ₹500
          returnedAmount: 0,
        },
      ];

      const mockAllocations = [
        { refId: "pur-full", paidAmount: 90000 }, // ₹900 paid -> 0 remaining
        { refId: "pur-partial", paidAmount: 20000 }, // ₹200 paid -> ₹300 remaining
      ];

      const mockDb = {
        select: vi.fn().mockImplementation(() => ({
          from: vi.fn().mockImplementation((table: unknown) => {
            if (table === schema.purchases) {
              return {
                where: vi.fn().mockImplementation(() => ({
                  orderBy: vi.fn().mockResolvedValue(mockPurchases),
                })),
              };
            }
            if (table === schema.paymentAllocations) {
              return {
                where: vi.fn().mockImplementation(() => ({
                  groupBy: vi.fn().mockResolvedValue(mockAllocations),
                })),
              };
            }
            return { where: vi.fn().mockResolvedValue([]) };
          }),
        })),
      } as unknown as DbOrTx;

      const openInvoices = await getOpenSupplierInvoices(mockDb, "tenant-1", "sup-1");

      expect(openInvoices).toHaveLength(1);
      expect(openInvoices[0]).toMatchObject({
        id: "pur-partial",
        paidAmount: 20000,
        remainingAmount: 30000,
        netBillAmount: 30000,
      });
    });
  });

  describe("Stocktake Cost Redaction", () => {
    const buildStocktakeMockDb = () =>
      ({
        select: vi.fn().mockImplementation(() => ({
          from: vi.fn().mockImplementation((table: unknown) => {
            if (table === schema.stockAuditSessions) {
              return {
                innerJoin: vi.fn().mockImplementation(() => ({
                  where: vi.fn().mockImplementation(() => ({
                    limit: vi.fn().mockResolvedValue([
                      {
                        session: {
                          id: "sess-1",
                          sessionNo: "AUD-001",
                          storeId: "store-1",
                          scope: "full_store",
                          rackIds: null,
                          blindCount: true,
                          status: "in_progress",
                          notes: null,
                          startedBy: "user-1",
                          approvedBy: null,
                          approvedAt: null,
                          createdAt: new Date("2026-11-10T00:00:00Z"),
                        },
                        store: {
                          id: "store-1",
                          name: "Main Store",
                          code: "MAIN",
                        },
                      },
                    ]),
                  })),
                })),
              };
            }
            return {
              innerJoin: vi.fn().mockImplementation(() => ({
                innerJoin: vi.fn().mockImplementation(() => ({
                  leftJoin: vi.fn().mockImplementation(() => ({
                    where: vi.fn().mockImplementation(() => ({
                      orderBy: vi.fn().mockResolvedValue([
                        {
                          item: {
                            id: "item-1",
                            batchId: "batch-1",
                            medicineId: "med-1",
                            rackId: "rack-1",
                            systemQty: 20,
                            countedQty: 18,
                            varianceQty: -2,
                            unitCostPaise: 8500,
                            varianceCostPaise: -17000,
                            status: "counted",
                            countedAt: new Date("2026-11-10T10:00:00Z"),
                          },
                          batch: { batchNo: "B100", expiryDate: "2027-06-01" },
                          medicine: {
                            name: "Dolo 650",
                            genericName: "Paracetamol",
                            packUnit: "strip",
                            looseUnit: "tab",
                          },
                          rack: { code: "A1", name: "Rack A1" },
                        },
                      ]),
                    })),
                  })),
                })),
              })),
            };
          }),
        })),
      }) as unknown as DbOrTx;

    it("redacts unitCostPaise and variance costs when canViewCost is false", async () => {
      const details = await getStockAuditSessionDetails(buildStocktakeMockDb(), {
        tenantId: "tenant-1",
        sessionId: "sess-1",
        isBlindStaffView: false,
        canViewCost: false,
      });

      expect(details).not.toBeNull();
      expect(details!.items[0].unitCostPaise).toBe(0);
      expect(details!.items[0].varianceCostPaise).toBeNull();
      expect(details!.summary.totalShortageCostPaise).toBe(0);
      expect(details!.summary.totalExcessCostPaise).toBe(0);
      expect(details!.summary.netVarianceCostPaise).toBe(0);
    });

    it("hides system quantities and unit costs on blind count print sheets without cost.view", async () => {
      const sheet = await getPrintCountSheetData(buildStocktakeMockDb(), {
        tenantId: "tenant-1",
        sessionId: "sess-1",
        mode: "blind",
        canViewCost: false,
      });

      expect(sheet).not.toBeNull();
      expect(sheet!.items[0].systemQty).toBeNull();
      expect(sheet!.items[0].varianceQty).toBeNull();
      expect(sheet!.items[0].unitCostPaise).toBe(0);
    });
  });
});
