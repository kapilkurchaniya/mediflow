import { schema } from "@/server/db";
import { eq, and, or, ne, desc, gte, lte, sql, inArray } from "drizzle-orm";
import type { DbOrTx } from "@/server/db";
import {
  B2CL_THRESHOLD_PAISE,
  DEFAULT_GST_RATE_BP,
  GST_STATE_CODES,
} from "@/lib/regulatory";

export { GST_STATE_CODES };

export function getStateName(code?: string | null): string {
  if (!code) return "Unknown";
  const normalized = code.padStart(2, "0");
  return GST_STATE_CODES[normalized] || `State (${normalized})`;
}

export function extractStateCodeFromGstin(gstin?: string | null): string | null {
  if (!gstin || gstin.trim().length < 2) return null;
  const prefix = gstin.trim().slice(0, 2);
  return /^\d{2}$/.test(prefix) ? prefix : null;
}

const GSTIN_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * Computes official mod-36 Luhn check digit for a 14-char GSTIN prefix.
 */
export function computeGstinCheckDigit(gstin14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const val = GSTIN_ALPHABET.indexOf(gstin14[i]!);
    if (val === -1) return "";
    const factor = i % 2 === 0 ? 1 : 2;
    const prod = val * factor;
    sum += Math.floor(prod / 36) + (prod % 36);
  }
  const checkCode = (36 - (sum % 36)) % 36;
  return GSTIN_ALPHABET[checkCode]!;
}

/**
 * Validates a GSTIN string against the 15-character standard format
 * and verifies the official mod-36 checksum digit.
 */
export function isValidGstin(gstin?: string | null): boolean {
  if (!gstin) return false;
  const clean = gstin.trim().toUpperCase();
  const regex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
  if (!regex.test(clean)) return false;
  return computeGstinCheckDigit(clean.slice(0, 14)) === clean[14];
}

export interface TaxContext {
  supplyType: "B2B" | "B2C";
  placeOfSupply: string;
  isInterState: boolean;
}

/**
 * Pure function: decides place of supply & inter-state status for a sale (B1.2).
 *
 * Rules:
 * - If the customer has a valid GSTIN:
 *     - supplyType: "B2B"
 *     - placeOfSupply: GSTIN's first 2 digits
 *     - isInterState: differs from the store's state code
 * - Otherwise (no GSTIN or invalid GSTIN):
 *     - supplyType: "B2C" (counter sale)
 *     - placeOfSupply: store's state code
 *     - isInterState: false (counter sale is always intra-state)
 */
export function determineTaxContext(input: {
  storeStateCode: string;
  storeGstin?: string | null;
  customerGstin?: string | null;
  customerStateCode?: string | null;
}): TaxContext {
  const storeState = (
    input.storeStateCode ||
    (input.storeGstin ? extractStateCodeFromGstin(input.storeGstin) : null) ||
    "27"
  ).padStart(2, "0");

  const cleanGstin = input.customerGstin?.trim().toUpperCase();
  if (cleanGstin && isValidGstin(cleanGstin)) {
    const customerState =
      extractStateCodeFromGstin(cleanGstin) ||
      input.customerStateCode?.padStart(2, "0") ||
      storeState;
    return {
      supplyType: "B2B",
      placeOfSupply: customerState,
      isInterState: customerState !== storeState,
    };
  }

  return {
    supplyType: "B2C",
    placeOfSupply: storeState,
    isInterState: false,
  };
}

/**
 * Determine Supply Type:
 * - B2B: Buyer has valid GSTIN
 * - B2CL: B2C Large (Interstate sale with total invoice value > ₹2,50,000)
 * - B2C: Intrastate or interstate <= ₹2,50,000 without GSTIN
 * - EXPORT: Out of country
 */
export function determineSupplyType(params: {
  sellerStateCode: string;
  buyerStateCode?: string | null;
  buyerGstin?: string | null;
  totalAmountPaise?: number;
  isExport?: boolean;
}): "B2B" | "B2C" | "B2CL" | "EXPORT" {
  if (params.isExport) return "EXPORT";

  const cleanGstin = params.buyerGstin?.trim().toUpperCase();
  if (cleanGstin && cleanGstin.length === 15) {
    return "B2B";
  }

  const sState = params.sellerStateCode.padStart(2, "0");
  const bState = (params.buyerStateCode || sState).padStart(2, "0");
  const isInterState = sState !== bState;
  const total = params.totalAmountPaise ?? 0;

  // ₹2,50,000 = 25,000,000 paise
  if (isInterState && total > B2CL_THRESHOLD_PAISE) {
    return "B2CL";
  }

  return "B2C";
}

/**
 * Auto-creates a GST document when a sale invoice is finalized.
 */
export async function createGstDocumentFromSale(
  dbOrTx: DbOrTx,
  params: {
    saleId: string;
    tenantId: string;
    storeId: string;
  }
) {
  // 1. Fetch sale with store and customer details
  const [sale] = await dbOrTx
    .select({
      id: schema.sales.id,
      invoiceNo: schema.sales.invoiceNo,
      completedAt: schema.sales.completedAt,
      createdAt: schema.sales.createdAt,
      customerId: schema.sales.customerId,
      customerName: schema.sales.customerName,
      taxableAmount: schema.sales.taxableAmount,
      cgst: schema.sales.cgst,
      sgst: schema.sales.sgst,
      igst: schema.sales.igst,
      totalAmount: schema.sales.totalAmount,
    })
    .from(schema.sales)
    .where(and(eq(schema.sales.id, params.saleId), eq(schema.sales.tenantId, params.tenantId)));

  if (!sale || !sale.invoiceNo) {
    throw new Error(`Sale ${params.saleId} not found or has no invoice number`);
  }

  // 2. Fetch Store Details
  const [store] = await dbOrTx
    .select({
      stateCode: schema.stores.stateCode,
      gstin: schema.stores.gstin,
    })
    .from(schema.stores)
    .where(eq(schema.stores.id, params.storeId));

  const sellerStateCode = (store?.stateCode || "27").padStart(2, "0");

  // 3. Fetch Customer Details if linked
  let buyerGstin: string | null = null;
  let buyerName: string | null = sale.customerName;
  let buyerStateCode: string = sellerStateCode;

  if (sale.customerId) {
    const [cust] = await dbOrTx
      .select({
        name: schema.customers.name,
        gstin: schema.customers.gstin,
      })
      .from(schema.customers)
      .where(eq(schema.customers.id, sale.customerId));

    if (cust) {
      if (cust.name) buyerName = cust.name;
      if (cust.gstin) {
        buyerGstin = cust.gstin.trim().toUpperCase();
        const extracted = extractStateCodeFromGstin(buyerGstin);
        if (extracted) buyerStateCode = extracted;
      }
    }
  }

  const supplyType = determineSupplyType({
    sellerStateCode,
    buyerStateCode,
    buyerGstin,
    totalAmountPaise: sale.totalAmount ?? 0,
  });

  const docDate = (sale.completedAt || sale.createdAt || new Date()).toISOString().slice(0, 10);
  const placeOfSupply = `${buyerStateCode}-${getStateName(buyerStateCode)}`;

  // 4. Upsert GST Document
  const [gstDoc] = await dbOrTx
    .insert(schema.gstDocuments)
    .values({
      tenantId: params.tenantId,
      storeId: params.storeId,
      docType: "invoice",
      docNo: sale.invoiceNo,
      docDate,
      partyGstin: buyerGstin,
      partyName: buyerName || "Walk-in Customer",
      partyStateCode: buyerStateCode,
      placeOfSupply,
      supplyType,
      isReverseCharge: false,
      taxableAmount: sale.taxableAmount ?? 0,
      cgst: sale.cgst ?? 0,
      sgst: sale.sgst ?? 0,
      igst: sale.igst ?? 0,
      cess: 0,
      total: sale.totalAmount ?? 0,
      refType: "sale",
      refId: sale.id,
      status: "active",
    })
    .returning();

  return gstDoc;
}

/**
 * Creates inward GST document from a purchase GRN.
 */
export async function createGstDocumentFromPurchase(
  dbOrTx: DbOrTx,
  params: {
    purchaseId: string;
    tenantId: string;
    storeId: string;
  }
) {
  const [purchase] = await dbOrTx
    .select({
      id: schema.purchases.id,
      purchaseNo: schema.purchases.purchaseNo,
      supplierInvoiceNo: schema.purchases.supplierInvoiceNo,
      invoiceDate: schema.purchases.invoiceDate,
      supplierId: schema.purchases.supplierId,
      taxableAmount: schema.purchases.taxableAmount,
      cgst: schema.purchases.cgst,
      sgst: schema.purchases.sgst,
      igst: schema.purchases.igst,
      totalAmount: schema.purchases.totalAmount,
    })
    .from(schema.purchases)
    .where(and(eq(schema.purchases.id, params.purchaseId), eq(schema.purchases.tenantId, params.tenantId)));

  if (!purchase) {
    throw new Error(`Purchase ${params.purchaseId} not found`);
  }

  // Fetch supplier details
  const [supplier] = await dbOrTx
    .select({
      name: schema.suppliers.name,
      gstin: schema.suppliers.gstin,
      stateCode: schema.suppliers.stateCode,
    })
    .from(schema.suppliers)
    .where(eq(schema.suppliers.id, purchase.supplierId));

  const [store] = await dbOrTx
    .select({
      stateCode: schema.stores.stateCode,
    })
    .from(schema.stores)
    .where(eq(schema.stores.id, params.storeId));

  const storeStateCode = (store?.stateCode || "27").padStart(2, "0");
  const supplierStateCode = (supplier?.stateCode || extractStateCodeFromGstin(supplier?.gstin) || storeStateCode).padStart(2, "0");

  const [gstDoc] = await dbOrTx
    .insert(schema.gstDocuments)
    .values({
      tenantId: params.tenantId,
      storeId: params.storeId,
      docType: "invoice",
      docNo: purchase.supplierInvoiceNo || purchase.purchaseNo,
      docDate: purchase.invoiceDate,
      partyGstin: supplier?.gstin || null,
      partyName: supplier?.name || "Supplier",
      partyStateCode: supplierStateCode,
      placeOfSupply: `${storeStateCode}-${getStateName(storeStateCode)}`,
      supplyType: "B2B",
      isReverseCharge: false,
      taxableAmount: purchase.taxableAmount ?? 0,
      cgst: purchase.cgst ?? 0,
      sgst: purchase.sgst ?? 0,
      igst: purchase.igst ?? 0,
      cess: 0,
      total: purchase.totalAmount ?? 0,
      refType: "purchase",
      refId: purchase.id,
      status: "active",
    })
    .returning();

  return gstDoc;
}

/**
 * Cancels the outward GST document associated with a sale invoice (B2.6).
 * Sets document status to 'cancelled'. Cancelled documents are excluded
 * from GSTR-1 tables but tracked in doc_issue summary under 'canc'.
 */
export async function cancelGstDocumentForSale(
  dbOrTx: DbOrTx,
  saleId: string
) {
  const [doc] = await dbOrTx
    .select()
    .from(schema.gstDocuments)
    .where(
      and(
        eq(schema.gstDocuments.refType, "sale"),
        eq(schema.gstDocuments.refId, saleId)
      )
    )
    .limit(1);

  if (!doc) return null;

  const [updated] = await dbOrTx
    .update(schema.gstDocuments)
    .set({ status: "cancelled" })
    .where(eq(schema.gstDocuments.id, doc.id))
    .returning();

  return updated;
}

/**
 * Auto-creates a Credit Note GST document when a customer sale return is recorded (B2.6).
 * Sets doc_type = 'credit_note', ref_type = 'return', ref_id = returnId.
 * Linked to the original invoice for GSTR-1 CDNR / CDNUR reporting.
 */
export async function createGstDocumentFromReturn(
  dbOrTx: DbOrTx,
  params: {
    returnId: string;
  }
) {
  // 1. Fetch sale return
  const [saleReturn] = await dbOrTx
    .select()
    .from(schema.saleReturns)
    .where(eq(schema.saleReturns.id, params.returnId))
    .limit(1);

  if (!saleReturn) {
    throw new Error(`Sale return ${params.returnId} not found`);
  }

  // 2. Fetch original sale
  const [sale] = await dbOrTx
    .select()
    .from(schema.sales)
    .where(eq(schema.sales.id, saleReturn.saleId))
    .limit(1);

  if (!sale) {
    throw new Error(`Original sale ${saleReturn.saleId} not found for return ${params.returnId}`);
  }

  // 3. Fetch original GST document to obtain buyer GSTIN and party details
  const [origGstDoc] = await dbOrTx
    .select()
    .from(schema.gstDocuments)
    .where(
      and(
        eq(schema.gstDocuments.refType, "sale"),
        eq(schema.gstDocuments.refId, sale.id)
      )
    )
    .limit(1);

  let buyerGstin = origGstDoc?.partyGstin || null;
  let buyerName = origGstDoc?.partyName || sale.customerName || "Walk-in Customer";
  let buyerStateCode = origGstDoc?.partyStateCode || "27";
  let placeOfSupply = origGstDoc?.placeOfSupply || `${buyerStateCode}-${getStateName(buyerStateCode)}`;
  let supplyType = origGstDoc?.supplyType || (sale.customerId ? "B2B" : "B2C");

  if (!origGstDoc && sale.customerId) {
    const [cust] = await dbOrTx
      .select({ gstin: schema.customers.gstin, stateCode: schema.customers.stateCode, name: schema.customers.name })
      .from(schema.customers)
      .where(eq(schema.customers.id, sale.customerId))
      .limit(1);

    if (cust) {
      buyerName = cust.name;
      if (cust.gstin && isValidGstin(cust.gstin)) {
        buyerGstin = cust.gstin.trim().toUpperCase();
        buyerStateCode = extractStateCodeFromGstin(buyerGstin) || "27";
        supplyType = "B2B";
      }
      placeOfSupply = `${buyerStateCode}-${getStateName(buyerStateCode)}`;
    }
  }

  const isInterState = sale.isInterState || (origGstDoc ? (origGstDoc.igst ?? 0) > 0 : false);
  const taxAmount = saleReturn.taxAmount ?? 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  if (isInterState) {
    igst = taxAmount;
  } else {
    cgst = Math.floor(taxAmount / 2);
    sgst = taxAmount - cgst;
  }

  const docDate = (saleReturn.createdAt || new Date()).toISOString().slice(0, 10);

  const [creditNoteDoc] = await dbOrTx
    .insert(schema.gstDocuments)
    .values({
      tenantId: saleReturn.tenantId,
      storeId: saleReturn.storeId,
      docType: "credit_note",
      docNo: saleReturn.returnNo,
      docDate,
      partyGstin: buyerGstin,
      partyName: buyerName,
      partyStateCode: buyerStateCode,
      placeOfSupply,
      supplyType: supplyType === "EXPORT" ? "EXPORT" : (buyerGstin && isValidGstin(buyerGstin) ? "B2B" : "B2C"),
      isReverseCharge: false,
      taxableAmount: saleReturn.taxableAmount ?? 0,
      cgst,
      sgst,
      igst,
      cess: 0,
      total: saleReturn.totalAmount ?? 0,
      refType: "return",
      refId: saleReturn.id,
      status: "active",
    })
    .returning();

  return creditNoteDoc;
}

export interface Gstr1Summary {
  period: { month: number; year: number; fromDate: string; toDate: string };
  b2b: Array<{
    id: string;
    docNo: string;
    docDate: string;
    partyName: string;
    partyGstin: string;
    placeOfSupply: string;
    taxableAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
    irn?: string | null;
    status: string;
  }>;
  b2cs: Array<{
    placeOfSupply: string;
    taxRateBp: number;
    taxableAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
  }>;
  b2cl: Array<{
    id: string;
    docNo: string;
    docDate: string;
    placeOfSupply: string;
    taxableAmount: number;
    igst: number;
    total: number;
  }>;
  cdnr: Array<{
    id: string;
    docNo: string;
    docDate: string;
    originalInvoiceNo: string;
    originalInvoiceDate: string;
    partyName: string;
    partyGstin: string;
    placeOfSupply: string;
    noteType: "C" | "D";
    taxableAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
    status: string;
  }>;
  hsnSummary: Array<{
    hsn: string;
    description: string;
    uqc: string;
    totalQty: number;
    totalValue: number;
    taxableAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
  }>;
  docSummary: {
    totalIssued: number;
    cancelled: number;
    netIssued: number;
    fromDocNo: string;
    toDocNo: string;
  };
  totals: {
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
    grossTotal: number;
    b2bCount: number;
    b2cCount: number;
  };
}

/**
 * Builds standard GSTR-1 Outward Supplies return dataset.
 */
export async function buildGstr1Data(
  db: DbOrTx,
  params: {
    tenantId: string;
    month: number; // 1-12
    year: number;
    storeId?: string;
    gstin?: string;
  }
): Promise<Gstr1Summary> {
  const fromDate = `${params.year}-${String(params.month).padStart(2, "0")}-01`;
  const lastDay = new Date(params.year, params.month, 0).getDate();
  const toDate = `${params.year}-${String(params.month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  const conditions = [
    eq(schema.gstDocuments.tenantId, params.tenantId),
    inArray(schema.gstDocuments.refType, ["sale", "return", "transfer_out", "wholesale_challan"]),
    gte(schema.gstDocuments.docDate, fromDate),
    lte(schema.gstDocuments.docDate, toDate),
  ];

  if (params.gstin) {
    const cleanGstin = params.gstin.trim().toUpperCase();
    const matchingStores = await db
      .select({ id: schema.stores.id })
      .from(schema.stores)
      .where(and(eq(schema.stores.tenantId, params.tenantId), eq(schema.stores.gstin, cleanGstin)));
    const storeIds = matchingStores.map((s) => s.id);
    if (storeIds.length === 0) {
      return {
        period: { month: params.month, year: params.year, fromDate, toDate },
        b2b: [],
        b2cs: [],
        b2cl: [],
        cdnr: [],
        hsnSummary: [],
        docSummary: { totalIssued: 0, cancelled: 0, netIssued: 0, fromDocNo: "None", toDocNo: "None" },
        totals: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, totalTax: 0, grossTotal: 0, b2bCount: 0, b2cCount: 0 },
      };
    }
    if (params.storeId) {
      if (storeIds.includes(params.storeId)) {
        conditions.push(eq(schema.gstDocuments.storeId, params.storeId));
      } else {
        return {
          period: { month: params.month, year: params.year, fromDate, toDate },
          b2b: [],
          b2cs: [],
          b2cl: [],
          cdnr: [],
          hsnSummary: [],
          docSummary: { totalIssued: 0, cancelled: 0, netIssued: 0, fromDocNo: "None", toDocNo: "None" },
          totals: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, totalTax: 0, grossTotal: 0, b2bCount: 0, b2cCount: 0 },
        };
      }
    } else {
      conditions.push(inArray(schema.gstDocuments.storeId, storeIds));
    }
  } else if (params.storeId) {
    conditions.push(eq(schema.gstDocuments.storeId, params.storeId));
  }

  const docs = await db
    .select()
    .from(schema.gstDocuments)
    .where(and(...conditions))
    .orderBy(desc(schema.gstDocuments.docDate), desc(schema.gstDocuments.docNo));

  const b2b: Gstr1Summary["b2b"] = [];
  const b2cl: Gstr1Summary["b2cl"] = [];
  const cdnr: Gstr1Summary["cdnr"] = [];
  let b2bCount = 0;
  let b2cCount = 0;
  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalCess = 0;
  let totalGross = 0;
  let cancelledCount = 0;

  const saleIds: string[] = [];
  const wholesaleChallanIds: string[] = [];
  const returnIds: string[] = [];

  for (const doc of docs) {
    if (doc.status === "cancelled") {
      cancelledCount++;
      continue;
    }

    // Never include supplier purchase return debit notes in outward GSTR-1 sales
    if (doc.docType === "debit_note") {
      continue;
    }

    if (doc.docType === "credit_note") {
      if (doc.refId) {
        returnIds.push(doc.refId);
      }
      totalTaxable -= doc.taxableAmount;
      totalCgst -= doc.cgst;
      totalSgst -= doc.sgst;
      totalIgst -= doc.igst;
      totalCess -= doc.cess;
      totalGross -= doc.total;

      if (doc.supplyType === "B2B" && doc.partyGstin) {
        cdnr.push({
          id: doc.id,
          docNo: doc.docNo,
          docDate: doc.docDate,
          originalInvoiceNo: "INV-ORIG",
          originalInvoiceDate: doc.docDate,
          partyName: doc.partyName || "B2B Client",
          partyGstin: doc.partyGstin,
          placeOfSupply: doc.placeOfSupply || "27-Maharashtra",
          noteType: "C",
          taxableAmount: doc.taxableAmount,
          cgst: doc.cgst,
          sgst: doc.sgst,
          igst: doc.igst,
          total: doc.total,
          status: doc.status,
        });
      }
      continue;
    }

    if (doc.refId && doc.refType === "sale") {
      saleIds.push(doc.refId);
    } else if (doc.refId && doc.refType === "wholesale_challan") {
      wholesaleChallanIds.push(doc.refId);
    }

    totalTaxable += doc.taxableAmount;
    totalCgst += doc.cgst;
    totalSgst += doc.sgst;
    totalIgst += doc.igst;
    totalCess += doc.cess;
    totalGross += doc.total;

    if (doc.supplyType === "B2B") {
      b2bCount++;
      b2b.push({
        id: doc.id,
        docNo: doc.docNo,
        docDate: doc.docDate,
        partyName: doc.partyName || "B2B Client",
        partyGstin: doc.partyGstin || "",
        placeOfSupply: doc.placeOfSupply || "27-Maharashtra",
        taxableAmount: doc.taxableAmount,
        cgst: doc.cgst,
        sgst: doc.sgst,
        igst: doc.igst,
        total: doc.total,
        irn: doc.irn,
        status: doc.status,
      });
    } else if (doc.supplyType === "B2CL") {
      b2cCount++;
      b2cl.push({
        id: doc.id,
        docNo: doc.docNo,
        docDate: doc.docDate,
        placeOfSupply: doc.placeOfSupply || "Unknown",
        taxableAmount: doc.taxableAmount,
        igst: doc.igst,
        total: doc.total,
      });
    } else {
      b2cCount++;
    }
  }

  // Resolve original invoice details for credit notes
  if (returnIds.length > 0) {
    const returnRows = await db
      .select({
        returnId: schema.saleReturns.id,
        invoiceNo: schema.sales.invoiceNo,
        completedAt: schema.sales.completedAt,
        createdAt: schema.sales.createdAt,
      })
      .from(schema.saleReturns)
      .leftJoin(schema.sales, eq(schema.saleReturns.saleId, schema.sales.id))
      .where(inArray(schema.saleReturns.id, returnIds));

    const returnMap = new Map<string, { invoiceNo: string; docDate: string }>();
    for (const r of returnRows) {
      const dt = (r.completedAt || r.createdAt || new Date()).toISOString().slice(0, 10);
      returnMap.set(r.returnId, {
        invoiceNo: r.invoiceNo || "INV-ORIG",
        docDate: dt,
      });
    }

    for (const item of cdnr) {
      const origDoc = docs.find((d) => d.id === item.id);
      if (origDoc?.refId && returnMap.has(origDoc.refId)) {
        const orig = returnMap.get(origDoc.refId)!;
        item.originalInvoiceNo = orig.invoiceNo;
        item.originalInvoiceDate = orig.docDate;
      }
    }
  }

  // Fetch HSN summary from sale items
  const hsnMap = new Map<
    string,
    {
      description: string;
      uqc: string;
      totalQty: number;
      totalValue: number;
      taxableAmount: number;
      cgst: number;
      sgst: number;
      igst: number;
    }
  >();

  if (saleIds.length > 0) {
    // Read in chunks if large
    const chunkSize = 200;
    for (let i = 0; i < saleIds.length; i += chunkSize) {
      const chunk = saleIds.slice(i, i + chunkSize);
      const items = await db
        .select({
          medicineId: schema.saleItems.medicineId,
          medicineName: schema.saleItems.medicineName,
          qty: schema.saleItems.qty,
          taxableAmount: schema.saleItems.taxableAmount,
          cgst: schema.saleItems.cgst,
          sgst: schema.saleItems.sgst,
          igst: schema.saleItems.igst,
          totalAmount: schema.saleItems.totalAmount,
          hsn: schema.medicines.hsn,
          unit: schema.medicines.unit,
        })
        .from(schema.saleItems)
        .leftJoin(schema.medicines, eq(schema.saleItems.medicineId, schema.medicines.id))
        .where(inArray(schema.saleItems.saleId, chunk));

      for (const item of items) {
        const hsn = item.hsn?.trim() || "30049099"; // default pharma formulations HSN
        const existing = hsnMap.get(hsn) || {
          description: item.medicineName || "Medicaments",
          uqc: (item.unit || "NOS").toUpperCase(),
          totalQty: 0,
          totalValue: 0,
          taxableAmount: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
        };

        existing.totalQty += item.qty;
        existing.totalValue += item.totalAmount ?? 0;
        existing.taxableAmount += item.taxableAmount ?? 0;
        existing.cgst += item.cgst ?? 0;
        existing.sgst += item.sgst ?? 0;
        existing.igst += item.igst ?? 0;

        hsnMap.set(hsn, existing);
      }
    }
  }

  if (wholesaleChallanIds.length > 0) {
    const challanRows = await db
      .select({
        id: schema.wholesaleChallans.id,
        lines: schema.wholesaleChallans.lines,
      })
      .from(schema.wholesaleChallans)
      .where(inArray(schema.wholesaleChallans.id, wholesaleChallanIds));

    const interStateByChallan = new Map<string, boolean>();
    for (const d of docs) {
      if (d.refType === "wholesale_challan" && d.refId) {
        interStateByChallan.set(d.refId, (d.igst ?? 0) > 0);
      }
    }

    const parsedLines: Array<{
      challanId: string;
      medicineId?: string;
      medicineName?: string;
      qty?: number;
      ptrRatePaise?: number;
      discountBp?: number;
      gstRateBp?: number;
    }> = [];
    for (const c of challanRows) {
      const arr = (c.lines ?? []) as Array<{
        medicineId?: string;
        medicineName?: string;
        qty?: number;
        ptrRatePaise?: number;
        discountBp?: number;
        gstRateBp?: number;
      }>;
      for (const l of arr) {
        parsedLines.push({ challanId: c.id, ...l });
      }
    }

    const medIds = parsedLines
      .map((l) => l.medicineId)
      .filter((id): id is string => Boolean(id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)));
    const medRows =
      medIds.length > 0
        ? await db
            .select({ id: schema.medicines.id, hsn: schema.medicines.hsn, unit: schema.medicines.unit })
            .from(schema.medicines)
            .where(inArray(schema.medicines.id, medIds))
        : [];
    const medMap = new Map(medRows.map((m) => [m.id, m]));

    for (const l of parsedLines) {
      const med = l.medicineId ? medMap.get(l.medicineId) : undefined;
      const hsn = med?.hsn?.trim() || "30049099";
      const qty = l.qty ?? 0;
      const gross = qty * (l.ptrRatePaise ?? 0);
      const disc = Math.round((gross * (l.discountBp ?? 0)) / 10000);
      const taxable = gross - disc;
      const tax = Math.round((taxable * (l.gstRateBp ?? DEFAULT_GST_RATE_BP)) / 10000);
      const isInterState = interStateByChallan.get(l.challanId) ?? false;
      const cgst = isInterState ? 0 : Math.floor(tax / 2);
      const sgst = isInterState ? 0 : tax - cgst;
      const igst = isInterState ? tax : 0;

      const existing = hsnMap.get(hsn) || {
        description: l.medicineName || "Pharmaceutical Products",
        uqc: (med?.unit || "NOS").toUpperCase(),
        totalQty: 0,
        totalValue: 0,
        taxableAmount: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
      };
      existing.totalQty += qty;
      existing.totalValue += taxable + tax;
      existing.taxableAmount += taxable;
      existing.cgst += cgst;
      existing.sgst += sgst;
      existing.igst += igst;
      hsnMap.set(hsn, existing);
    }
  }

  const hsnSummary: Gstr1Summary["hsnSummary"] = Array.from(hsnMap.entries()).map(([hsn, val]) => ({
    hsn,
    ...val,
  }));

  // Group B2CS by place of supply
  const b2csMap = new Map<
    string,
    {
      placeOfSupply: string;
      taxRateBp: number;
      taxableAmount: number;
      cgst: number;
      sgst: number;
      igst: number;
      total: number;
    }
  >();

  for (const doc of docs) {
    if (doc.status === "cancelled" || doc.docType === "debit_note" || doc.supplyType === "B2B" || doc.supplyType === "B2CL") continue;
    const pos = doc.placeOfSupply || "27-Maharashtra";
    const sign = doc.docType === "credit_note" ? -1 : 1;
    const existing = b2csMap.get(pos) || {
      placeOfSupply: pos,
      taxRateBp: DEFAULT_GST_RATE_BP,
      taxableAmount: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      total: 0,
    };
    existing.taxableAmount += sign * doc.taxableAmount;
    existing.cgst += sign * doc.cgst;
    existing.sgst += sign * doc.sgst;
    existing.igst += sign * doc.igst;
    existing.total += sign * doc.total;
    b2csMap.set(pos, existing);
  }

  const b2cs = Array.from(b2csMap.values());

  const docSummary = {
    totalIssued: docs.length,
    cancelled: cancelledCount,
    netIssued: docs.length - cancelledCount,
    fromDocNo: docs[docs.length - 1]?.docNo || "None",
    toDocNo: docs[0]?.docNo || "None",
  };

  return {
    period: { month: params.month, year: params.year, fromDate, toDate },
    b2b,
    b2cs,
    b2cl,
    cdnr,
    hsnSummary,
    docSummary,
    totals: {
      taxable: totalTaxable,
      cgst: totalCgst,
      sgst: totalSgst,
      igst: totalIgst,
      cess: totalCess,
      totalTax: totalCgst + totalSgst + totalIgst + totalCess,
      grossTotal: totalGross,
      b2bCount,
      b2cCount,
    },
  };
}

export interface Gstr2Summary {
  period: { month: number; year: number; fromDate: string; toDate: string };
  inwardSupplies: Array<{
    id: string;
    docNo: string;
    docDate: string;
    supplierName: string;
    supplierGstin: string;
    taxableAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
    itcEligible: boolean;
  }>;
  totals: {
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalItc: number;
    grossTotal: number;
    billCount: number;
  };
}

/**
 * Builds GSTR-2 Inward Supplies (Input Tax Credit) dataset.
 */
export async function buildGstr2Data(
  db: DbOrTx,
  params: {
    tenantId: string;
    month: number;
    year: number;
    storeId?: string;
    gstin?: string;
  }
): Promise<Gstr2Summary> {
  const fromDate = `${params.year}-${String(params.month).padStart(2, "0")}-01`;
  const lastDay = new Date(params.year, params.month, 0).getDate();
  const toDate = `${params.year}-${String(params.month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  const conditions = [
    eq(schema.gstDocuments.tenantId, params.tenantId),
    ne(schema.gstDocuments.status, "cancelled"),
    or(
      inArray(schema.gstDocuments.refType, ["purchase", "transfer_in", "purchase_return"]),
      and(eq(schema.gstDocuments.refType, "return"), eq(schema.gstDocuments.docType, "debit_note")),
    )!,
    gte(schema.gstDocuments.docDate, fromDate),
    lte(schema.gstDocuments.docDate, toDate),
  ];

  if (params.gstin) {
    const cleanGstin = params.gstin.trim().toUpperCase();
    const matchingStores = await db
      .select({ id: schema.stores.id })
      .from(schema.stores)
      .where(and(eq(schema.stores.tenantId, params.tenantId), eq(schema.stores.gstin, cleanGstin)));
    const storeIds = matchingStores.map((s) => s.id);
    if (storeIds.length === 0) {
      return {
        period: { month: params.month, year: params.year, fromDate, toDate },
        inwardSupplies: [],
        totals: { taxable: 0, cgst: 0, sgst: 0, igst: 0, totalItc: 0, grossTotal: 0, billCount: 0 },
      };
    }
    if (params.storeId) {
      if (storeIds.includes(params.storeId)) {
        conditions.push(eq(schema.gstDocuments.storeId, params.storeId));
      } else {
        return {
          period: { month: params.month, year: params.year, fromDate, toDate },
          inwardSupplies: [],
          totals: { taxable: 0, cgst: 0, sgst: 0, igst: 0, totalItc: 0, grossTotal: 0, billCount: 0 },
        };
      }
    } else {
      conditions.push(inArray(schema.gstDocuments.storeId, storeIds));
    }
  } else if (params.storeId) {
    conditions.push(eq(schema.gstDocuments.storeId, params.storeId));
  }

  const docs = await db
    .select()
    .from(schema.gstDocuments)
    .where(and(...conditions))
    .orderBy(desc(schema.gstDocuments.docDate));

  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalGross = 0;

  const inwardSupplies = docs.map((doc) => {
    const itcEligible = Boolean(doc.partyGstin && doc.partyGstin.trim().length === 15);
    const sign = doc.docType === "debit_note" ? -1 : 1;

    totalTaxable += sign * doc.taxableAmount;
    totalGross += sign * doc.total;
    if (itcEligible) {
      totalCgst += sign * doc.cgst;
      totalSgst += sign * doc.sgst;
      totalIgst += sign * doc.igst;
    }

    return {
      id: doc.id,
      docNo: doc.docNo,
      docDate: doc.docDate,
      supplierName: doc.partyName || "Registered Supplier",
      supplierGstin: doc.partyGstin || "Unregistered",
      taxableAmount: sign * doc.taxableAmount,
      cgst: sign * doc.cgst,
      sgst: sign * doc.sgst,
      igst: sign * doc.igst,
      total: sign * doc.total,
      itcEligible,
    };
  });

  return {
    period: { month: params.month, year: params.year, fromDate, toDate },
    inwardSupplies,
    totals: {
      taxable: totalTaxable,
      cgst: totalCgst,
      sgst: totalSgst,
      igst: totalIgst,
      totalItc: totalCgst + totalSgst + totalIgst,
      grossTotal: totalGross,
      billCount: docs.length,
    },
  };
}

export interface GstReconciliationResult {
  period: { month: number; year: number };
  outwardTaxLiability: {
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
  };
  inwardItcAvailable: {
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
  };
  netTaxPayable: {
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
  };
  itcCarriedForward: {
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
  };
  discrepancies: Array<{
    type: "missing_gstin" | "tax_rate_mismatch" | "missing_hsn" | "unclaimed_itc";
    severity: "warning" | "danger" | "info";
    title: string;
    description: string;
    docNo?: string;
    amount?: number;
  }>;
}

/**
 * Implements GST Section 49(5) & Rule 88A ITC utilization order:
 * 1. IGST ITC sets off IGST first, then CGST, then SGST.
 * 2. CGST ITC sets off CGST, then IGST (never SGST).
 * 3. SGST ITC sets off SGST, then IGST (never CGST).
 */
export function computeStatutoryGstSetoff(
  outward: { cgst: number; sgst: number; igst: number },
  inward: { cgst: number; sgst: number; igst: number },
) {
  let remIgst = Math.max(0, outward.igst - inward.igst);
  let remIgstItc = Math.max(0, inward.igst - outward.igst);

  const igstToCgst = Math.min(remIgstItc, outward.cgst);
  let remCgst = outward.cgst - igstToCgst;
  remIgstItc -= igstToCgst;

  const igstToSgst = Math.min(remIgstItc, outward.sgst);
  let remSgst = outward.sgst - igstToSgst;
  remIgstItc -= igstToSgst;

  const cgstToCgst = Math.min(inward.cgst, remCgst);
  remCgst -= cgstToCgst;
  let remCgstItc = inward.cgst - cgstToCgst;
  const cgstToIgst = Math.min(remCgstItc, remIgst);
  remIgst -= cgstToIgst;
  remCgstItc -= cgstToIgst;

  const sgstToSgst = Math.min(inward.sgst, remSgst);
  remSgst -= sgstToSgst;
  let remSgstItc = inward.sgst - sgstToSgst;
  const sgstToIgst = Math.min(remSgstItc, remIgst);
  remIgst -= sgstToIgst;
  remSgstItc -= sgstToIgst;

  return {
    netPayable: { cgst: remCgst, sgst: remSgst, igst: remIgst },
    carriedForward: { cgst: remCgstItc, sgst: remSgstItc, igst: remIgstItc },
  };
}

/**
 * Computes GST Liability vs ITC netting and audit flags.
 */
export async function reconcileGst(
  db: DbOrTx,
  params: {
    tenantId: string;
    month: number;
    year: number;
    storeId?: string;
    gstin?: string;
  }
): Promise<GstReconciliationResult> {
  const [gstr1, gstr2] = await Promise.all([
    buildGstr1Data(db, params),
    buildGstr2Data(db, params),
  ]);

  const outward = {
    cgst: gstr1.totals.cgst,
    sgst: gstr1.totals.sgst,
    igst: gstr1.totals.igst,
    total: gstr1.totals.totalTax,
  };

  const inward = {
    cgst: gstr2.totals.cgst,
    sgst: gstr2.totals.sgst,
    igst: gstr2.totals.igst,
    total: gstr2.totals.totalItc,
  };

  // Net payable in cash (Paise) using statutory IGST -> CGST/SGST cross-utilization
  const setoff = computeStatutoryGstSetoff(outward, inward);
  const netCgst = setoff.netPayable.cgst;
  const netSgst = setoff.netPayable.sgst;
  const netIgst = setoff.netPayable.igst;

  const cfCgst = setoff.carriedForward.cgst;
  const cfSgst = setoff.carriedForward.sgst;
  const cfIgst = setoff.carriedForward.igst;

  const discrepancies: GstReconciliationResult["discrepancies"] = [];

  // Check 1: B2B sales with missing or invalid GSTIN
  for (const inv of gstr1.b2b) {
    if (!isValidGstin(inv.partyGstin)) {
      discrepancies.push({
        type: "missing_gstin",
        severity: "danger",
        title: "Invalid GSTIN on B2B Invoice",
        description: `Invoice ${inv.docNo} for '${inv.partyName}' has invalid GSTIN '${inv.partyGstin}'. GSTR-1 will reject this line.`,
        docNo: inv.docNo,
        amount: inv.total,
      });
    }
  }

  // Check 2: Inward purchases missing supplier GSTIN (lost ITC)
  for (const bill of gstr2.inwardSupplies) {
    if (!bill.itcEligible) {
      discrepancies.push({
        type: "unclaimed_itc",
        severity: "warning",
        title: "Ineligible ITC on Unregistered Purchase",
        description: `Purchase Bill ${bill.docNo} from '${bill.supplierName}' does not provide supplier GSTIN. ITC of ₹${((bill.cgst + bill.sgst + bill.igst) / 100).toFixed(2)} cannot be claimed.`,
        docNo: bill.docNo,
        amount: bill.cgst + bill.sgst + bill.igst,
      });
    }
  }

  // Check 3: Missing HSN on sold items
  for (const hsn of gstr1.hsnSummary) {
    if (!hsn.hsn || hsn.hsn === "30049099" && hsn.description.toLowerCase().includes("default")) {
      discrepancies.push({
        type: "missing_hsn",
        severity: "info",
        title: "Default HSN Code Applied",
        description: `Items without custom HSN were mapped to pharmaceutical code 30049099. Check item master to confirm.`,
      });
      break;
    }
  }

  return {
    period: { month: params.month, year: params.year },
    outwardTaxLiability: outward,
    inwardItcAvailable: inward,
    netTaxPayable: {
      cgst: netCgst,
      sgst: netSgst,
      igst: netIgst,
      total: netCgst + netSgst + netIgst,
    },
    itcCarriedForward: {
      cgst: cfCgst,
      sgst: cfSgst,
      igst: cfIgst,
      total: cfCgst + cfSgst + cfIgst,
    },
    discrepancies,
  };
}

function inferEffectiveRatePct(taxableAmount: number, totalTax: number): number {
  if (taxableAmount <= 0) return Number((DEFAULT_GST_RATE_BP / 100).toFixed(2));
  return Number(((totalTax * 100) / taxableAmount).toFixed(2));
}

/**
 * Builds Government Portal Compliant JSON Payload for GSTR-1 filing.
 */
export function buildGstr1JsonPayload(
  gstr1: Gstr1Summary,
  gstin: string
) {
  const fp = `${String(gstr1.period.month).padStart(2, "0")}${gstr1.period.year}`;

  const b2bByCtin = new Map<
    string,
    Array<{
      inum: string;
      idt: string;
      val: number;
      pos: string;
      rchrg: string;
      inv_typ: string;
      itms: Array<{
        num: number;
        itm_det: {
          txval: number;
          rt: number;
          camt: number;
          samt: number;
          iamt: number;
          csamt: number;
        };
      }>;
    }>
  >();

  for (const inv of gstr1.b2b) {
    const existing = b2bByCtin.get(inv.partyGstin) || [];
    const invRatePct = inferEffectiveRatePct(inv.taxableAmount, inv.cgst + inv.sgst + inv.igst);
    existing.push({
      inum: inv.docNo,
      idt: inv.docDate.split("-").reverse().join("-"), // DD-MM-YYYY
      val: Number((inv.total / 100).toFixed(2)),
      pos: inv.placeOfSupply.slice(0, 2),
      rchrg: "N",
      inv_typ: "R",
      itms: [
        {
          num: 1,
          itm_det: {
            txval: Number((inv.taxableAmount / 100).toFixed(2)),
            rt: invRatePct,
            camt: Number((inv.cgst / 100).toFixed(2)),
            samt: Number((inv.sgst / 100).toFixed(2)),
            iamt: Number((inv.igst / 100).toFixed(2)),
            csamt: 0.0,
          },
        },
      ],
    });
    b2bByCtin.set(inv.partyGstin, existing);
  }

  const b2bFormatted = Array.from(b2bByCtin.entries()).map(([ctin, inv]) => ({
    ctin,
    inv,
  }));

  const b2clFormatted = gstr1.b2cl.map((inv) => ({
    pos: inv.placeOfSupply.slice(0, 2),
    inv: [
      {
        inum: inv.docNo,
        idt: inv.docDate.split("-").reverse().join("-"), // DD-MM-YYYY
        val: Number((inv.total / 100).toFixed(2)),
        itms: [
          {
            num: 1,
            itm_det: {
              txval: Number((inv.taxableAmount / 100).toFixed(2)),
              rt: inferEffectiveRatePct(inv.taxableAmount, inv.igst),
              iamt: Number((inv.igst / 100).toFixed(2)),
              csamt: 0.0,
            },
          },
        ],
      },
    ],
  }));

  const hsnFormatted = {
    data: gstr1.hsnSummary.map((h, idx) => ({
      num: idx + 1,
      hsn_sc: h.hsn,
      desc: h.description,
      uqc: h.uqc,
      qty: h.totalQty,
      val: Number((h.totalValue / 100).toFixed(2)),
      txval: Number((h.taxableAmount / 100).toFixed(2)),
      iamt: Number((h.igst / 100).toFixed(2)),
      camt: Number((h.cgst / 100).toFixed(2)),
      samt: Number((h.sgst / 100).toFixed(2)),
      csamt: 0.0,
    })),
  };

  const docIssueFormatted = {
    doc_det: [
      {
        doc_num: 1,
        doc_typ: "Invoices for outward supply",
        docs: [
          {
            num: 1,
            from: gstr1.docSummary.fromDocNo,
            to: gstr1.docSummary.toDocNo,
            totnum: gstr1.docSummary.totalIssued,
            canc: gstr1.docSummary.cancelled,
            net_issue: gstr1.docSummary.netIssued,
          },
        ],
      },
    ],
  };

  interface Gstr1CdnrNote {
    ntty: string;
    nt_num: string;
    nt_dt: string;
    val: number;
    pos: string;
    rchrg: string;
    inv_typ: string;
    inum?: string;
    idt?: string;
    itms: Array<{
      num: number;
      itm_det: {
        txval: number;
        rt: number;
        camt: number;
        samt: number;
        iamt: number;
        csamt: number;
      };
    }>;
  }

  const cdnrMap = new Map<string, Array<Gstr1CdnrNote>>();
  if (gstr1.cdnr && gstr1.cdnr.length > 0) {
    for (const cn of gstr1.cdnr) {
      const ctin = cn.partyGstin;
      const existing = cdnrMap.get(ctin) || [];
      existing.push({
        ntty: cn.noteType,
        nt_num: cn.docNo,
        nt_dt: cn.docDate.split("-").reverse().join("-"),
        val: Number((cn.total / 100).toFixed(2)),
        pos: cn.placeOfSupply.slice(0, 2),
        rchrg: "N",
        inv_typ: "R",
        inum: cn.originalInvoiceNo,
        idt: cn.originalInvoiceDate.split("-").reverse().join("-"),
        itms: [
          {
            num: 1,
            itm_det: {
              txval: Number((cn.taxableAmount / 100).toFixed(2)),
              rt: inferEffectiveRatePct(cn.taxableAmount, cn.cgst + cn.sgst + cn.igst),
              camt: Number((cn.cgst / 100).toFixed(2)),
              samt: Number((cn.sgst / 100).toFixed(2)),
              iamt: Number((cn.igst / 100).toFixed(2)),
              csamt: 0.0,
            },
          },
        ],
      });
      cdnrMap.set(ctin, existing);
    }
  }

  const cdnrFormatted = Array.from(cdnrMap.entries()).map(([ctin, nt]) => ({
    ctin,
    nt,
  }));

  return {
    gstin,
    fp,
    gt: Number((gstr1.totals.grossTotal / 100).toFixed(2)),
    cur_gt: Number((gstr1.totals.grossTotal / 100).toFixed(2)),
    b2b: b2bFormatted,
    b2cl: b2clFormatted,
    b2cs: gstr1.b2cs.map((item) => ({
      sply_ty: item.igst > 0 ? "INTER" : "INTRA",
      pos: item.placeOfSupply.slice(0, 2),
      typ: "OE",
      rt: Number(((item.taxRateBp ?? DEFAULT_GST_RATE_BP) / 100).toFixed(2)),
      txval: Number((item.taxableAmount / 100).toFixed(2)),
      camt: Number((item.cgst / 100).toFixed(2)),
      samt: Number((item.sgst / 100).toFixed(2)),
      iamt: Number((item.igst / 100).toFixed(2)),
      csamt: 0.0,
    })),
    cdnr: cdnrFormatted,
    hsn: hsnFormatted,
    doc_issue: docIssueFormatted,
  };
}


/**
 * Creates debit note GST document from a purchase return (B2.3).
 */
export async function createGstDocumentFromPurchaseReturn(
  dbOrTx: DbOrTx,
  params: {
    returnId: string;
    tenantId: string;
    storeId: string;
    cgst?: number;
    sgst?: number;
    igst?: number;
  }
) {
  const [returnRec] = await dbOrTx
    .select({
      id: schema.purchaseReturns.id,
      returnNo: schema.purchaseReturns.returnNo,
      purchaseId: schema.purchaseReturns.purchaseId,
      supplierId: schema.purchaseReturns.supplierId,
      taxableAmount: schema.purchaseReturns.taxableAmount,
      taxAmount: schema.purchaseReturns.taxAmount,
      totalAmount: schema.purchaseReturns.totalAmount,
      createdAt: schema.purchaseReturns.createdAt,
    })
    .from(schema.purchaseReturns)
    .where(and(eq(schema.purchaseReturns.id, params.returnId), eq(schema.purchaseReturns.tenantId, params.tenantId)));

  if (!returnRec) {
    throw new Error(`Purchase return ${params.returnId} not found`);
  }

  const [supplier] = await dbOrTx
    .select({
      name: schema.suppliers.name,
      gstin: schema.suppliers.gstin,
      stateCode: schema.suppliers.stateCode,
    })
    .from(schema.suppliers)
    .where(eq(schema.suppliers.id, returnRec.supplierId));

  const [store] = await dbOrTx
    .select({
      stateCode: schema.stores.stateCode,
    })
    .from(schema.stores)
    .where(eq(schema.stores.id, params.storeId));

  const storeStateCode = (store?.stateCode || "27").padStart(2, "0");
  const supplierStateCode = (supplier?.stateCode || extractStateCodeFromGstin(supplier?.gstin) || storeStateCode).padStart(2, "0");
  const isInterState = supplierStateCode !== storeStateCode;

  const totalTax = returnRec.taxAmount ?? 0;
  const igst = params.igst ?? (isInterState ? totalTax : 0);
  const cgst = params.cgst ?? (isInterState ? 0 : Math.floor(totalTax / 2));
  const sgst = params.sgst ?? (isInterState ? 0 : totalTax - cgst);

  const docDate = returnRec.createdAt ? new Date(returnRec.createdAt).toISOString().split("T")[0]! : new Date().toISOString().split("T")[0]!;

  const [gstDoc] = await dbOrTx
    .insert(schema.gstDocuments)
    .values({
      tenantId: params.tenantId,
      storeId: params.storeId,
      docType: "debit_note",
      docNo: returnRec.returnNo,
      docDate,
      partyGstin: supplier?.gstin || null,
      partyName: supplier?.name || "Supplier",
      partyStateCode: supplierStateCode,
      placeOfSupply: `${storeStateCode}-${getStateName(storeStateCode)}`,
      supplyType: "B2B",
      isReverseCharge: false,
      taxableAmount: returnRec.taxableAmount ?? 0,
      cgst,
      sgst,
      igst,
      cess: 0,
      total: returnRec.totalAmount ?? 0,
      refType: "purchase_return",
      refId: returnRec.id,
      status: "active",
    })
    .returning();

  return gstDoc;
}

/**
 * Retrieves all distinct active GSTINs for a tenant (from stores and tenant record).
 */
export async function getTenantGstins(
  db: DbOrTx,
  tenantId: string
): Promise<Array<{ gstin: string; stateCode: string; stateName: string; storeNames: string[] }>> {
  const allStores = await db
    .select({
      id: schema.stores.id,
      name: schema.stores.name,
      gstin: schema.stores.gstin,
      stateCode: schema.stores.stateCode,
    })
    .from(schema.stores)
    .where(and(eq(schema.stores.tenantId, tenantId), eq(schema.stores.isActive, true)));

  const gstinMap = new Map<string, { gstin: string; stateCode: string; stateName: string; storeNames: string[] }>();

  for (const s of allStores) {
    if (!s.gstin) continue;
    const cleanGstin = s.gstin.trim().toUpperCase();
    if (!cleanGstin) continue;

    const stateCode = (s.stateCode || extractStateCodeFromGstin(cleanGstin) || "27").padStart(2, "0");
    const stateName = getStateName(stateCode);

    const existing = gstinMap.get(cleanGstin) || {
      gstin: cleanGstin,
      stateCode,
      stateName,
      storeNames: [],
    };
    if (!existing.storeNames.includes(s.name)) {
      existing.storeNames.push(s.name);
    }
    gstinMap.set(cleanGstin, existing);
  }

  // Also check tenant primary GSTIN if not present
  const [tenantRec] = await db
    .select({
      gstin: schema.tenants.gstin,
      stateCode: schema.tenants.stateCode,
    })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId));

  if (tenantRec?.gstin) {
    const cleanGstin = tenantRec.gstin.trim().toUpperCase();
    if (cleanGstin && !gstinMap.has(cleanGstin)) {
      const stateCode = (tenantRec.stateCode || extractStateCodeFromGstin(cleanGstin) || "27").padStart(2, "0");
      gstinMap.set(cleanGstin, {
        gstin: cleanGstin,
        stateCode,
        stateName: getStateName(stateCode),
        storeNames: ["Headquarters / Central"],
      });
    }
  }

  return Array.from(gstinMap.values()).sort((a, b) => a.gstin.localeCompare(b.gstin));
}

export interface CreateGstTransferLine {
  batchId?: string;
  medicineId?: string;
  medicineName?: string;
  qty: number;
  unitCostPaise: number;
  gstRateBp?: number;
}

export interface CreateGstDocumentFromTransferParams {
  transferId: string;
  tenantId: string;
  fromStoreId: string;
  toStoreId: string;
  transferNo: string;
  transferDate?: string;
  lines: CreateGstTransferLine[];
}

export interface CreateGstTransferResult {
  kind: "delivery_challan" | "tax_invoice";
  outwardDoc: typeof schema.gstDocuments.$inferSelect;
  inwardDoc: typeof schema.gstDocuments.$inferSelect | null;
  eWayBillRequired: boolean;
  totalTaxable: number;
  totalTax: number;
  grandTotal: number;
}

/**
 * Creates compliant GST documents for inter-store stock transfers (Task B3.4).
 *
 * Rules:
 * - If fromStore.gstin === toStore.gstin (same registration / intra-entity):
 *   Generates a Delivery Challan (Rule 55, CGST Rules). Non-taxable supply.
 * - If fromStore.gstin !== toStore.gstin (distinct persons under GST Sec 25(4)):
 *   Generates an outward Tax Invoice under fromStore (B2B supply) and an inward
 *   supply for toStore (for Input Tax Credit in GSTR-2).
 *   Applies IGST for inter-state and CGST+SGST for intra-state.
 *   Flags eWayBillRequired if grandTotal >= ₹50,000.
 */
export async function createGstDocumentFromTransfer(
  dbOrTx: DbOrTx,
  params: CreateGstDocumentFromTransferParams
): Promise<CreateGstTransferResult> {
  const [fromStore] = await dbOrTx
    .select({
      id: schema.stores.id,
      name: schema.stores.name,
      gstin: schema.stores.gstin,
      stateCode: schema.stores.stateCode,
    })
    .from(schema.stores)
    .where(and(eq(schema.stores.id, params.fromStoreId), eq(schema.stores.tenantId, params.tenantId)));

  if (!fromStore) {
    throw new Error(`Source store ${params.fromStoreId} not found`);
  }

  const [toStore] = await dbOrTx
    .select({
      id: schema.stores.id,
      name: schema.stores.name,
      gstin: schema.stores.gstin,
      stateCode: schema.stores.stateCode,
    })
    .from(schema.stores)
    .where(and(eq(schema.stores.id, params.toStoreId), eq(schema.stores.tenantId, params.tenantId)));

  if (!toStore) {
    throw new Error(`Destination store ${params.toStoreId} not found`);
  }

  const fromGstin = fromStore.gstin?.trim().toUpperCase() || null;
  const toGstin = toStore.gstin?.trim().toUpperCase() || null;
  const fromState = (fromStore.stateCode || extractStateCodeFromGstin(fromGstin) || "27").padStart(2, "0");
  const toState = (toStore.stateCode || extractStateCodeFromGstin(toGstin) || fromState).padStart(2, "0");

  const isSameGstin = Boolean(fromGstin && toGstin && fromGstin === toGstin) || (!fromGstin && !toGstin);
  const isInterState = fromState !== toState;

  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;

  for (const line of params.lines) {
    const lineTaxable = Math.max(0, line.qty * line.unitCostPaise);
    totalTaxable += lineTaxable;

    if (!isSameGstin) {
      const rateBp = line.gstRateBp ?? DEFAULT_GST_RATE_BP;
      if (isInterState) {
        totalIgst += Math.round((lineTaxable * rateBp) / 10000);
      } else {
        const halfRateBp = rateBp / 2;
        totalCgst += Math.round((lineTaxable * halfRateBp) / 10000);
        totalSgst += Math.round((lineTaxable * halfRateBp) / 10000);
      }
    }
  }

  const totalTax = totalCgst + totalSgst + totalIgst;
  const grandTotal = totalTaxable + totalTax;
  const eWayBillRequired = grandTotal >= 5000000; // >= ₹50,000 (paise)
  const docDate = params.transferDate || new Date().toISOString().split("T")[0]!;
  const posStr = `${toState}-${getStateName(toState)}`;

  if (isSameGstin) {
    // Delivery Challan under Rule 55 of CGST rules (non-taxable branch movement)
    const [outwardDoc] = await dbOrTx
      .insert(schema.gstDocuments)
      .values({
        tenantId: params.tenantId,
        storeId: params.fromStoreId,
        docType: "delivery_challan",
        docNo: params.transferNo,
        docDate,
        partyGstin: toGstin,
        partyName: toStore.name,
        partyStateCode: toState,
        placeOfSupply: posStr,
        supplyType: "B2B",
        isReverseCharge: false,
        taxableAmount: totalTaxable,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        total: grandTotal,
        refType: "transfer",
        refId: params.transferId,
        status: "active",
      })
      .returning();

    return {
      kind: "delivery_challan",
      outwardDoc,
      inwardDoc: null,
      eWayBillRequired,
      totalTaxable,
      totalTax: 0,
      grandTotal,
    };
  }

  // Distinct GSTINs: Deemed taxable supply under GST Sec 25(4)
  // 1. Outward Tax Invoice under source store (B2B outward supply)
  const [outwardDoc] = await dbOrTx
    .insert(schema.gstDocuments)
    .values({
      tenantId: params.tenantId,
      storeId: params.fromStoreId,
      docType: "invoice",
      docNo: params.transferNo,
      docDate,
      partyGstin: toGstin,
      partyName: toStore.name,
      partyStateCode: toState,
      placeOfSupply: posStr,
      supplyType: "B2B",
      isReverseCharge: false,
      taxableAmount: totalTaxable,
      cgst: totalCgst,
      sgst: totalSgst,
      igst: totalIgst,
      cess: 0,
      total: grandTotal,
      refType: "transfer_out",
      refId: params.transferId,
      status: "active",
    })
    .returning();

  // 2. Inward supply under destination store for ITC
  const [inwardDoc] = await dbOrTx
    .insert(schema.gstDocuments)
    .values({
      tenantId: params.tenantId,
      storeId: params.toStoreId,
      docType: "invoice",
      docNo: params.transferNo,
      docDate,
      partyGstin: fromGstin,
      partyName: fromStore.name,
      partyStateCode: fromState,
      placeOfSupply: posStr,
      supplyType: "B2B",
      isReverseCharge: false,
      taxableAmount: totalTaxable,
      cgst: totalCgst,
      sgst: totalSgst,
      igst: totalIgst,
      cess: 0,
      total: grandTotal,
      refType: "transfer_in",
      refId: params.transferId,
      status: "active",
    })
    .returning();

  return {
    kind: "tax_invoice",
    outwardDoc,
    inwardDoc,
    eWayBillRequired,
    totalTaxable,
    totalTax,
    grandTotal,
  };
}
