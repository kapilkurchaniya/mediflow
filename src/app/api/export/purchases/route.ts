import { db, schema } from "@/server/db";
import { eq, and, desc, gte, lte, lt, or } from "drizzle-orm";
import { getAuthCtx, can } from "@/server/rbac";
import { format } from "date-fns";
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
    const from = searchParams.get("from");
    const to = searchParams.get("to");

    const conditions = [
      eq(schema.purchases.tenantId, ctx.tenantId),
      eq(schema.purchases.storeId, ctx.storeId),
    ];

    if (from) {
      conditions.push(gte(schema.purchases.invoiceDate, from));
    }
    if (to) {
      conditions.push(lte(schema.purchases.invoiceDate, to));
    }

    const headerLine = [
      "GRN Purchase No",
      "Supplier Invoice No",
      "Invoice Date",
      "Supplier Name",
      "Supplier GSTIN",
      "Gross Amount (₹)",
      "Discount (₹)",
      "Taxable Value (₹)",
      "CGST (₹)",
      "SGST (₹)",
      "IGST (₹)",
      "Total Amount (₹)",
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
          let cursorInvoiceDate: string | null = null;
          let cursorId: string | null = null;

          while (exportedCount < MAX_EXPORT_ROWS) {
            const batchLimit = Math.min(CHUNK_SIZE, MAX_EXPORT_ROWS - exportedCount);
            const chunkConditions = [...conditions];
            if (cursorInvoiceDate && cursorId) {
              chunkConditions.push(
                or(
                  lt(schema.purchases.invoiceDate, cursorInvoiceDate),
                  and(eq(schema.purchases.invoiceDate, cursorInvoiceDate), lt(schema.purchases.id, cursorId)),
                )!,
              );
            }

            const purchases = await db
              .select({
                purchase: {
                  id: schema.purchases.id,
                  purchaseNo: schema.purchases.purchaseNo,
                  supplierInvoiceNo: schema.purchases.supplierInvoiceNo,
                  invoiceDate: schema.purchases.invoiceDate,
                  grossAmount: schema.purchases.grossAmount,
                  discountAmount: schema.purchases.discountAmount,
                  taxableAmount: schema.purchases.taxableAmount,
                  cgst: schema.purchases.cgst,
                  sgst: schema.purchases.sgst,
                  igst: schema.purchases.igst,
                  totalAmount: schema.purchases.totalAmount,
                  status: schema.purchases.status,
                },
                supplier: {
                  name: schema.suppliers.name,
                  gstin: schema.suppliers.gstin,
                },
              })
              .from(schema.purchases)
              .innerJoin(schema.suppliers, eq(schema.purchases.supplierId, schema.suppliers.id))
              .where(and(...chunkConditions))
              .orderBy(desc(schema.purchases.invoiceDate), desc(schema.purchases.id))
              .limit(batchLimit);

            if (purchases.length === 0) break;

            const chunkLines: string[] = [];
            for (const { purchase, supplier } of purchases) {
              const supName = supplier?.name || "";
              const gstin = supplier?.gstin || "";

              chunkLines.push([
                escapeCsvCell(purchase.purchaseNo),
                escapeCsvCell(purchase.supplierInvoiceNo),
                escapeCsvCell(purchase.invoiceDate),
                escapeCsvCell(supName),
                escapeCsvCell(gstin),
                ((purchase.grossAmount || 0) / 100).toFixed(2),
                ((purchase.discountAmount || 0) / 100).toFixed(2),
                ((purchase.taxableAmount || 0) / 100).toFixed(2),
                ((purchase.cgst || 0) / 100).toFixed(2),
                ((purchase.sgst || 0) / 100).toFixed(2),
                ((purchase.igst || 0) / 100).toFixed(2),
                ((purchase.totalAmount || 0) / 100).toFixed(2),
                escapeCsvCell(purchase.status),
              ].join(","));
            }

            controller.enqueue(encoder.encode(`${chunkLines.join("\n")}\n`));
            if (purchases.length < batchLimit) break;
            const lastPurchase = purchases[purchases.length - 1].purchase;
            cursorInvoiceDate = lastPurchase.invoiceDate;
            cursorId = lastPurchase.id;
            exportedCount += purchases.length;
          }

          controller.close();
        } catch (streamErr) {
          controller.error(streamErr);
        }
      },
    });

    const filename = `purchase-register-${format(new Date(), "yyyyMMdd-HHmm")}.csv`;

    return new Response(stream, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    return new Response(JSON.stringify({ error: "Failed to export purchase register" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
