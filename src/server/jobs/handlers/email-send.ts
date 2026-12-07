import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { generateReceiptToken } from "@/lib/receipt-token";
import { getAppBaseUrl, isAutoEmailEnabled, sendEmail, type EmailAttachment } from "@/server/email/mailer";
import { buildCustomerReceiptEmail } from "@/server/email/templates";
import { generateGstInvoicePdf } from "@/server/email/pdf";

async function sendCustomerReceiptBySaleId(tenantId: string, saleId: string): Promise<void> {
  const autoEnabled = await isAutoEmailEnabled(tenantId, "autoReceipt");
  if (!autoEnabled) return;

  const [sale] = await db
    .select()
    .from(schema.sales)
    .where(eq(schema.sales.id, saleId))
    .limit(1);

  if (!sale || !sale.customerId) return;

  const [[cust], [store], saleItems] = await Promise.all([
    db
      .select({ name: schema.customers.name, email: schema.customers.email })
      .from(schema.customers)
      .where(eq(schema.customers.id, sale.customerId))
      .limit(1),
    db
      .select({ name: schema.stores.name, gstin: schema.stores.gstin, address: schema.stores.address })
      .from(schema.stores)
      .where(eq(schema.stores.id, sale.storeId))
      .limit(1),
    db
      .select({
        medicineName: schema.medicines.name,
        qty: schema.saleItems.qty,
        mrp: schema.saleItems.mrp,
        totalAmount: schema.saleItems.totalAmount,
      })
      .from(schema.saleItems)
      .innerJoin(schema.medicines, eq(schema.saleItems.medicineId, schema.medicines.id))
      .where(eq(schema.saleItems.saleId, sale.id)),
  ]);

  const toEmail = cust?.email?.trim();
  if (!toEmail) return;

  const token = generateReceiptToken({
    saleId: sale.id,
    tenantId,
    expiresInDays: 90,
  });
  const receiptUrl = `${getAppBaseUrl()}/r/${token}`;
  const invoiceDate = new Date(sale.createdAt).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const subtotalPaise = sale.taxableAmount ?? sale.grossAmount ?? sale.totalAmount ?? 0;
  const gstPaise = (sale.cgst ?? 0) + (sale.sgst ?? 0) + (sale.igst ?? 0);
  const totalPaise = sale.totalAmount ?? 0;
  const paymentSummary =
    (sale.creditAmount ?? 0) > 0 && (sale.paidAmount ?? 0) === 0
      ? "Credit / Udhaar"
      : (sale.creditAmount ?? 0) > 0
        ? "Part-Paid + Udhaar"
        : "Paid";

  const rendered = buildCustomerReceiptEmail({
    customerName: cust?.name || sale.customerName || "Valued Customer",
    storeName: store?.name || "MediFlow Pharmacy",
    storeGstin: store?.gstin,
    invoiceNo: sale.invoiceNo || "INV-COUNTER",
    invoiceDate,
    subtotalPaise,
    gstPaise,
    totalPaise,
    paymentSummary,
    receiptUrl,
  });

  const pdfBuffer = await generateGstInvoicePdf({
    storeName: store?.name || "MediFlow Pharmacy",
    storeGstin: store?.gstin,
    storeAddress: store?.address,
    invoiceNo: sale.invoiceNo || "INV-COUNTER",
    invoiceDate,
    customerName: cust?.name || sale.customerName || "Valued Customer",
    items: saleItems.map((it) => ({
      name: it.medicineName,
      qty: it.qty,
      mrpPaise: it.mrp ?? 0,
      totalPaise: it.totalAmount ?? 0,
    })),
    subtotalPaise,
    gstPaise,
    totalPaise,
    paymentSummary,
  });

  const res = await sendEmail({
    to: toEmail,
    ...rendered,
    tenantId,
    storeId: sale.storeId,
    template: "customer.receipt",
    attachments: [
      {
        filename: `${(sale.invoiceNo || "Invoice").replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`,
        content: pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  });
  if (res.mode === "smtp" && !res.sent) {
    throw new Error(res.error || "Failed to send customer receipt email via SMTP");
  }
}

export async function handleEmailSend(event: {
  tenantId: string;
  payload: Record<string, unknown>;
}): Promise<void> {
  if (event.payload.template === "customer.receipt") {
    const saleId = typeof event.payload.saleId === "string" ? event.payload.saleId : "";
    if (!saleId) throw new Error("Missing saleId for customer.receipt email");
    await sendCustomerReceiptBySaleId(event.tenantId, saleId);
    return;
  }

  const to = event.payload.to as string | string[] | undefined;
  const subject = typeof event.payload.subject === "string" ? event.payload.subject : "";
  const html = typeof event.payload.html === "string" ? event.payload.html : "";
  const text = typeof event.payload.text === "string" ? event.payload.text : "";
  const replyTo = typeof event.payload.replyTo === "string" ? event.payload.replyTo : undefined;
  const template = typeof event.payload.template === "string" ? event.payload.template : "outbox";
  const storeId = typeof event.payload.storeId === "string" ? event.payload.storeId : undefined;
  const attachments = Array.isArray(event.payload.attachments)
    ? (event.payload.attachments as EmailAttachment[])
    : undefined;

  if (!to || !subject || (!html && !text)) {
    throw new Error("Invalid email.send outbox payload: missing to, subject, or body");
  }

  const res = await sendEmail({
    to,
    subject,
    html,
    text,
    replyTo,
    attachments,
    tenantId: event.tenantId,
    storeId,
    template,
  });
  if (res.mode === "smtp" && !res.sent) {
    throw new Error(res.error || "Failed to send email via SMTP");
  }
}
