import { db, schema } from "@/server/db";
import { eq, and, desc, sql, lte } from "drizzle-orm";
import { getAuthCtx, can } from "@/server/rbac";
import { format, addDays } from "date-fns";
import { escapeCsvCell } from "@/lib/csv";

export async function GET(request: Request) {
  try {
    const ctx = await getAuthCtx().catch(() => null);
    if (!ctx || !ctx.tenantId || !ctx.storeId) {
      return new Response(JSON.stringify({ error: "Unauthorized: Active store session required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (!can(ctx, "report.export")) {
      return new Response(JSON.stringify({ error: "Forbidden: Export requires 'report.export' permission." }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }
    const { searchParams } = new URL(request.url);
    const nearExpiry = searchParams.get("nearExpiry") === "true";
    const from = searchParams.get("from");
    const to = searchParams.get("to");

    const conditions = [
      eq(schema.batches.tenantId, ctx.tenantId),
      eq(schema.batches.storeId, ctx.storeId),
    ];

    if (nearExpiry) {
      const ninetyDaysFromNow = format(addDays(new Date(), 90), "yyyy-MM-dd");
      conditions.push(lte(schema.batches.expiryDate, ninetyDaysFromNow));
    } else {
      if (from) conditions.push(sql`${schema.batches.expiryDate} >= ${from}`);
      if (to) conditions.push(sql`${schema.batches.expiryDate} <= ${to}`);
    }

    const batches = await db
      .select({
        batch: {
          batchNo: schema.batches.batchNo,
          expiryDate: schema.batches.expiryDate,
          qtyOnHand: schema.batches.qtyOnHand,
          purchaseRate: schema.batches.purchaseRate,
          mrp: schema.batches.mrp,
          saleRate: schema.batches.saleRate,
          status: schema.batches.status,
        },
        medicine: {
          name: schema.medicines.name,
          genericName: schema.medicines.genericName,
        },
      })
      .from(schema.batches)
      .innerJoin(schema.medicines, eq(schema.batches.medicineId, schema.medicines.id))
      .where(and(...conditions))
      .orderBy(schema.batches.expiryDate)
      .limit(10000);

    const csvRows: string[] = [];
    csvRows.push([
      "Medicine Name",
      "Generic Composition",
      "Batch No",
      "Expiry Date",
      "Quantity On Hand",
      "Purchase Rate PTR (₹)",
      "MRP (₹)",
      "Sale Rate (₹)",
      "Stock Valuation (₹)",
      "Status"
    ].join(","));

    for (const { batch, medicine } of batches) {
      const medName = medicine.name || "";
      const genName = medicine.genericName || "";
      const valuation = ((batch.qtyOnHand * batch.purchaseRate) / 100).toFixed(2);

      csvRows.push([
        escapeCsvCell(medName),
        escapeCsvCell(genName),
        escapeCsvCell(batch.batchNo),
        escapeCsvCell(batch.expiryDate),
        batch.qtyOnHand,
        ((batch.purchaseRate || 0) / 100).toFixed(2),
        ((batch.mrp || 0) / 100).toFixed(2),
        ((batch.saleRate || batch.mrp || 0) / 100).toFixed(2),
        valuation,
        escapeCsvCell(batch.status),
      ].join(","));
    }

    const csvContent = csvRows.join("\n");
    const filename = `batches-stock-report-${format(new Date(), "yyyyMMdd-HHmm")}.csv`;

    return new Response(csvContent, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err: unknown) {
    return new Response(JSON.stringify({ error: "Failed to export batches report" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
