"use server";

import { db, schema } from "@/server/db";
import { eq, ilike, and, desc, or, sql } from "drizzle-orm";
import { requirePermission } from "@/server/rbac";
import { revalidatePath } from "next/cache";
import { extractStateCodeFromGstin } from "@/server/domain/gst";
import { LoyaltyService } from "@/server/domain/loyalty";
import { ConsentService } from "@/server/domain/privacy";
import {
  DEFAULT_CUSTOMER_CREDIT_LIMIT_PAISE,
  parseCreditLimitRupeesToPaise,
} from "@/lib/customers/credit-defaults";

export async function getCustomersCount(searchQuery?: string): Promise<number> {
  const ctx = await requirePermission("customer.view");
  const conditions = [eq(schema.customers.tenantId, ctx.tenantId)];

  if (searchQuery?.trim()) {
    const q = `%${searchQuery.trim().toLowerCase()}%`;
    conditions.push(
      or(
        ilike(schema.customers.name, q),
        ilike(schema.customers.phone, q),
        ilike(schema.customers.email, q)
      )!
    );
  }

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.customers)
    .where(and(...conditions));

  return row?.count ?? 0;
}

export async function getCustomers(searchQuery?: string, limit = 50, offset = 0) {
  const ctx = await requirePermission("customer.view");

  const conditions = [eq(schema.customers.tenantId, ctx.tenantId)];

  if (searchQuery?.trim()) {
    const q = `%${searchQuery.trim().toLowerCase()}%`;
    conditions.push(
      or(
        ilike(schema.customers.name, q),
        ilike(schema.customers.phone, q),
        ilike(schema.customers.email, q)
      )!
    );
  }

  return db
    .select()
    .from(schema.customers)
    .where(and(...conditions))
    .orderBy(desc(schema.customers.createdAt))
    .limit(limit)
    .offset(offset);
}

export async function createQuickCustomer(
  name: string,
  phone?: string,
  consentReminders: boolean = true,
  creditLimitRupees?: number,
) {
  const ctx = await requirePermission("customer.manage");
  if (!name?.trim()) return { error: "Name is required" };

  const creditLimit =
    creditLimitRupees === undefined || !Number.isFinite(creditLimitRupees)
      ? DEFAULT_CUSTOMER_CREDIT_LIMIT_PAISE
      : Math.max(0, Math.round(creditLimitRupees * 100));

  try {
    const [customer] = await db
      .insert(schema.customers)
      .values({
        tenantId: ctx.tenantId,
        name: name.trim(),
        phone: phone?.trim() || null,
        creditLimit,
        isActive: true,
      })
      .returning({
        id: schema.customers.id,
        name: schema.customers.name,
        phone: schema.customers.phone,
        creditLimit: schema.customers.creditLimit,
      });

    if (phone?.trim()) {
      await Promise.all([
        ConsentService.captureConsent({
          tenantId: ctx.tenantId,
          customerId: customer.id,
          purpose: "transactional",
          granted: true,
          source: "pos",
          capturedBy: ctx.userId,
        }),
        ConsentService.captureConsent({
          tenantId: ctx.tenantId,
          customerId: customer.id,
          purpose: "reminders",
          granted: consentReminders,
          source: "pos",
          capturedBy: ctx.userId,
        }),
      ]);
    }

    revalidatePath("/dashboard/customers");
    revalidatePath("/dashboard/customers/credit");
    return { success: true, customer };
  } catch (err: unknown) {
    return { error: (err instanceof Error ? err.message : String(err)) || "Failed to create customer" };
  }
}

export async function createCustomer(formData: FormData) {
  const ctx = await requirePermission("customer.manage");

  const name = formData.get("name") as string;
  const phone = formData.get("phone") as string;
  const email = formData.get("email") as string;
  const address = formData.get("address") as string;
  const gstin = formData.get("gstin") as string;
  const rawStateCode = formData.get("stateCode") as string;
  const stateCode = (gstin ? extractStateCodeFromGstin(gstin) : null) || rawStateCode || null;
  const creditLimitStr = formData.get("creditLimit") as string;
  const drugLicenseNo = (formData.get("drugLicenseNo") as string) || null;
  const drugLicenseExpiry = (formData.get("drugLicenseExpiry") as string) || null;
  const defaultDiscountPct = parseFloat((formData.get("defaultDiscountPct") as string) || "0") || 0;
  const defaultDiscountBp = Math.min(10000, Math.max(0, Math.round(defaultDiscountPct * 100)));
  const notes = formData.get("notes") as string;
  const consentReminders = formData.get("consentReminders") === "on";
  const consentMarketing = formData.get("consentMarketing") === "on";

  if (!name?.trim()) return { error: "Name is required" };

  // Parse credit limit to integer paise (default ₹500 if left blank; explicit 0 allowed)
  const creditLimit = parseCreditLimitRupeesToPaise(
    creditLimitStr,
    DEFAULT_CUSTOMER_CREDIT_LIMIT_PAISE,
  );

  try {
    const [customer] = await db
      .insert(schema.customers)
      .values({
        tenantId: ctx.tenantId,
        name: name.trim(),
        phone: phone?.trim() || null,
        email: email?.trim() || null,
        address: address?.trim() || null,
        gstin: gstin?.trim().toUpperCase() || null,
        stateCode: stateCode || null,
        drugLicenseNo: drugLicenseNo?.trim().toUpperCase() || null,
        drugLicenseExpiry: drugLicenseExpiry?.trim() || null,
        defaultDiscountBp,
        creditLimit,
        notes: notes?.trim() || null,
        isActive: true,
      })
      .returning();

    if (phone?.trim()) {
      await Promise.all([
        ConsentService.captureConsent({
          tenantId: ctx.tenantId,
          customerId: customer.id,
          purpose: "transactional",
          granted: true,
          source: "manual",
          capturedBy: ctx.userId,
        }),
        ConsentService.captureConsent({
          tenantId: ctx.tenantId,
          customerId: customer.id,
          purpose: "reminders",
          granted: consentReminders,
          source: "manual",
          capturedBy: ctx.userId,
        }),
        ConsentService.captureConsent({
          tenantId: ctx.tenantId,
          customerId: customer.id,
          purpose: "marketing",
          granted: consentMarketing,
          source: "manual",
          capturedBy: ctx.userId,
        }),
      ]);
    }

    revalidatePath("/dashboard/customers");
    revalidatePath("/dashboard/customers/credit");
    return { success: true, customerId: customer.id };
  } catch (err: unknown) {
    return { error: (err instanceof Error ? err.message : String(err)) || "Failed to create customer" };
  }
}

export async function updateCustomer(id: string, formData: FormData) {
  const ctx = await requirePermission("customer.manage");

  const name = formData.get("name") as string;
  const phone = formData.get("phone") as string;
  const email = formData.get("email") as string;
  const address = formData.get("address") as string;
  const gstin = formData.get("gstin") as string;
  const rawStateCode = formData.get("stateCode") as string;
  const stateCode = (gstin ? extractStateCodeFromGstin(gstin) : null) || rawStateCode || null;
  const creditLimitStr = formData.get("creditLimit") as string;
  const drugLicenseNo = (formData.get("drugLicenseNo") as string) || null;
  const drugLicenseExpiry = (formData.get("drugLicenseExpiry") as string) || null;
  const defaultDiscountPct = parseFloat((formData.get("defaultDiscountPct") as string) || "0") || 0;
  const defaultDiscountBp = Math.min(10000, Math.max(0, Math.round(defaultDiscountPct * 100)));
  const notes = formData.get("notes") as string;
  const isActive = formData.get("isActive") === "on";

  if (!name?.trim()) return { error: "Name is required" };

  const creditLimit = parseCreditLimitRupeesToPaise(creditLimitStr, 0);

  try {
    await db
      .update(schema.customers)
      .set({
        name: name.trim(),
        phone: phone?.trim() || null,
        email: email?.trim() || null,
        address: address?.trim() || null,
        gstin: gstin?.trim().toUpperCase() || null,
        stateCode: stateCode || null,
        drugLicenseNo: drugLicenseNo?.trim().toUpperCase() || null,
        drugLicenseExpiry: drugLicenseExpiry?.trim() || null,
        defaultDiscountBp,
        creditLimit,
        notes: notes?.trim() || null,
        isActive,
      })
      .where(and(eq(schema.customers.id, id), eq(schema.customers.tenantId, ctx.tenantId)));

    revalidatePath("/dashboard/customers");
    revalidatePath("/dashboard/customers/credit");
    revalidatePath("/dashboard/sales/pos");
    return { success: true };
  } catch (err: unknown) {
    return { error: (err instanceof Error ? err.message : String(err)) || "Failed to update customer" };
  }
}

export async function updateCustomerCreditLimitAction(customerId: string, creditLimitRupees: number) {
  const ctx = await requirePermission("customer.manage");
  const cleanId = customerId?.trim();
  if (!cleanId) return { error: "Customer ID is required" };
  if (!Number.isFinite(creditLimitRupees) || creditLimitRupees < 0 || creditLimitRupees > 10_000_000) {
    return { error: "Enter a valid credit limit between ₹0 and ₹1,00,00,000" };
  }

  const creditLimit = Math.round(creditLimitRupees * 100);
  try {
    const [updated] = await db
      .update(schema.customers)
      .set({ creditLimit })
      .where(and(eq(schema.customers.id, cleanId), eq(schema.customers.tenantId, ctx.tenantId)))
      .returning({ id: schema.customers.id, creditLimit: schema.customers.creditLimit });

    if (!updated) return { error: "Customer not found" };

    revalidatePath("/dashboard/customers");
    revalidatePath("/dashboard/customers/credit");
    revalidatePath("/dashboard/sales/pos");
    return { success: true, creditLimit: updated.creditLimit };
  } catch (err: unknown) {
    return { error: (err instanceof Error ? err.message : String(err)) || "Failed to update credit limit" };
  }
}

export async function applyDefaultCreditLimitAction(defaultLimitRupees: number = 500) {
  const ctx = await requirePermission("customer.manage");
  if (!Number.isFinite(defaultLimitRupees) || defaultLimitRupees <= 0 || defaultLimitRupees > 10_000_000) {
    return { error: "Enter a positive default credit limit" };
  }

  const creditLimit = Math.round(defaultLimitRupees * 100);
  try {
    const updated = await db
      .update(schema.customers)
      .set({ creditLimit })
      .where(and(eq(schema.customers.tenantId, ctx.tenantId), eq(schema.customers.creditLimit, 0)))
      .returning({ id: schema.customers.id });

    revalidatePath("/dashboard/customers");
    revalidatePath("/dashboard/customers/credit");
    revalidatePath("/dashboard/sales/pos");
    return { success: true, updatedCount: updated.length };
  } catch (err: unknown) {
    return { error: (err instanceof Error ? err.message : String(err)) || "Failed to apply default credit limit" };
  }
}

export async function getCustomerRedeemablePoints(customerId: string) {
  const ctx = await requirePermission("customer.view");
  if (!customerId?.trim()) return { points: 0, valuePaise: 0 };
  return LoyaltyService.getRedeemable(db, ctx.tenantId, customerId.trim());
}
