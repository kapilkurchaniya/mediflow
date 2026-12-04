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
      eq(schema.sales.tenantId, ctx.tenantId),
      eq(schema.sales.storeId, ctx.storeId),
    ];

    if (from) {
      conditions.push(gte(schema.sales.createdAt, new Date(from + "T00:00:00")));
    }
    if (to) {
      conditions.push(lte(schema.sales.createdAt, new Date(to + "T23:59:59.999")));
    }

    const headerLine = [
      "Invoice No",
      "Date",
      "Time",
      "Customer Name",
      "Customer Phone",
      "Doctor Name",
      "Taxable (₹)",
      "CGST (₹)",
      "SGST (₹)",
      "IGST (₹)",
      "Round Off (₹)",
      "Total Amount (₹)",
      "Paid Amount (₹)",
      "Credit Amount (₹)",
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
          let cursorCreatedAt: Date | null = null;
          let cursorId: string | null = null;

          while (exportedCount < MAX_EXPORT_ROWS) {
            const batchLimit = Math.min(CHUNK_SIZE, MAX_EXPORT_ROWS - exportedCount);
            const chunkConditions = [...conditions];
            if (cursorCreatedAt && cursorId) {
              chunkConditions.push(
                or(
                  lt(schema.sales.createdAt, cursorCreatedAt),
                  and(eq(schema.sales.createdAt, cursorCreatedAt), lt(schema.sales.id, cursorId)),
                )!,
              );
            }

            const sales = await db
              .select({
                sale: {
                  id: schema.sales.id,
                  invoiceNo: schema.sales.invoiceNo,
                  completedAt: schema.sales.completedAt,
                  createdAt: schema.sales.createdAt,
                  customerName: schema.sales.customerName,
                  doctorName: schema.sales.doctorName,
                  taxableAmount: schema.sales.taxableAmount,
                  cgst: schema.sales.cgst,
                  sgst: schema.sales.sgst,
                  igst: schema.sales.igst,
                  roundOff: schema.sales.roundOff,
                  totalAmount: schema.sales.totalAmount,
                  paidAmount: schema.sales.paidAmount,
                  creditAmount: schema.sales.creditAmount,
                  status: schema.sales.status,
                },
                customer: {
                  name: schema.customers.name,
                  phone: schema.customers.phone,
                },
              })
              .from(schema.sales)
              .leftJoin(schema.customers, eq(schema.sales.customerId, schema.customers.id))
              .where(and(...chunkConditions))
              .orderBy(desc(schema.sales.createdAt), desc(schema.sales.id))
              .limit(batchLimit);

            if (sales.length === 0) break;

            const chunkLines: string[] = [];
            for (const { sale, customer } of sales) {
              const dateStr = format(new Date(sale.completedAt ?? sale.createdAt!), "yyyy-MM-dd");
              const timeStr = format(new Date(sale.completedAt ?? sale.createdAt!), "HH:mm:ss");
              const custName = customer?.name || sale.customerName || "Walk-in";
              const custPhone = customer?.phone || "";
              const doc = sale.doctorName || "";

              chunkLines.push([
                escapeCsvCell(sale.invoiceNo),
                escapeCsvCell(dateStr),
                escapeCsvCell(timeStr),
                escapeCsvCell(custName),
                escapeCsvCell(custPhone),
                escapeCsvCell(doc),
                ((sale.taxableAmount || 0) / 100).toFixed(2),
                ((sale.cgst || 0) / 100).toFixed(2),
                ((sale.sgst || 0) / 100).toFixed(2),
                ((sale.igst || 0) / 100).toFixed(2),
                ((sale.roundOff || 0) / 100).toFixed(2),
                ((sale.totalAmount || 0) / 100).toFixed(2),
                ((sale.paidAmount || 0) / 100).toFixed(2),
                ((sale.creditAmount || 0) / 100).toFixed(2),
                escapeCsvCell(sale.status),
              ].join(","));
            }

            controller.enqueue(encoder.encode(`${chunkLines.join("\n")}\n`));
            if (sales.length < batchLimit) break;
            const lastSale = sales[sales.length - 1].sale;
            cursorCreatedAt = lastSale.createdAt!;
            cursorId = lastSale.id;
            exportedCount += sales.length;
          }

          controller.close();
        } catch (streamErr) {
          controller.error(streamErr);
        }
      },
    });

    const filename = `sales-register-${format(new Date(), "yyyyMMdd-HHmm")}.csv`;

    return new Response(stream, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    return new Response(JSON.stringify({ error: "Failed to export sales register" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
