import { db, schema } from "@/server/db";
import { eq, and, desc, sql, lte, gt, or } from "drizzle-orm";
import { getAuthCtx, can } from "@/server/rbac";
import { canViewCost } from "@/server/redact";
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
    const allowCost = canViewCost(ctx);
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

    const headerLine = [
      "Medicine Name",
      "Generic Composition",
      "Batch No",
      "Expiry Date",
      "Quantity On Hand",
      ...(allowCost ? ["Purchase Rate PTR (₹)"] : []),
      "MRP (₹)",
      "Sale Rate (₹)",
      ...(allowCost ? ["Stock Valuation (₹)"] : []),
      "Status",
    ].join(",");

    const CHUNK_SIZE = 1000;
    const MAX_EXPORT_ROWS = 50_000;
    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          controller.enqueue(encoder.encode(`${headerLine}\n`));
          let exportedCount = 0;
          let cursorExpiryDate: string | null = null;
          let cursorId: string | null = null;

          while (exportedCount < MAX_EXPORT_ROWS) {
            const batchLimit = Math.min(CHUNK_SIZE, MAX_EXPORT_ROWS - exportedCount);
            const chunkConditions = [...conditions];
            if (cursorExpiryDate && cursorId) {
              chunkConditions.push(
                or(
                  gt(schema.batches.expiryDate, cursorExpiryDate),
                  and(eq(schema.batches.expiryDate, cursorExpiryDate), gt(schema.batches.id, cursorId)),
                )!,
              );
            }

            const batches = await db
              .select({
                batch: {
                  id: schema.batches.id,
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
              .where(and(...chunkConditions))
              .orderBy(schema.batches.expiryDate, schema.batches.id)
              .limit(batchLimit);

            if (batches.length === 0) break;

            const chunkLines: string[] = [];
            for (const { batch, medicine } of batches) {
              const medName = medicine.name || "";
              const genName = medicine.genericName || "";
              const valuation = ((batch.qtyOnHand * batch.purchaseRate) / 100).toFixed(2);

              chunkLines.push([
                escapeCsvCell(medName),
                escapeCsvCell(genName),
                escapeCsvCell(batch.batchNo),
                escapeCsvCell(batch.expiryDate),
                batch.qtyOnHand,
                ...(allowCost ? [((batch.purchaseRate || 0) / 100).toFixed(2)] : []),
                ((batch.mrp || 0) / 100).toFixed(2),
                ((batch.saleRate || batch.mrp || 0) / 100).toFixed(2),
                ...(allowCost ? [valuation] : []),
                escapeCsvCell(batch.status),
              ].join(","));
            }

            controller.enqueue(encoder.encode(`${chunkLines.join("\n")}\n`));
            if (batches.length < batchLimit) break;
            const lastBatch = batches[batches.length - 1].batch;
            cursorExpiryDate = lastBatch.expiryDate;
            cursorId = lastBatch.id;
            exportedCount += batches.length;
          }

          controller.close();
        } catch (streamErr) {
          controller.error(streamErr);
        }
      },
    });

    const filename = `batches-stock-report-${format(new Date(), "yyyyMMdd-HHmm")}.csv`;

    return new Response(stream, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    return new Response(JSON.stringify({ error: "Failed to export batches report" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
