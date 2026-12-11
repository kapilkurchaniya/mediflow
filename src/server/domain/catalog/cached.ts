import { cache } from "react";
import * as nextCache from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";

const queryTenantCategories = async (tenantId: string) => {
  return db
    .select()
    .from(schema.categories)
    .where(eq(schema.categories.tenantId, tenantId))
    .orderBy(schema.categories.name);
};

const queryTenantManufacturers = async (tenantId: string) => {
  return db
    .select()
    .from(schema.manufacturers)
    .where(eq(schema.manufacturers.tenantId, tenantId))
    .orderBy(schema.manufacturers.name);
};

/** Per-request memoized + 60s cross-request cached fetch of tenant categories. */
export const getCachedCategories = cache(async (tenantId: string) => {
  if (process.env.NODE_ENV === "test" || Boolean(process.env.VITEST)) {
    return queryTenantCategories(tenantId);
  }
  try {
    if (typeof nextCache.unstable_cache === "function") {
      const fn = nextCache.unstable_cache(
        queryTenantCategories,
        ["tenant-categories", tenantId],
        { revalidate: 60, tags: [`tenant-categories:${tenantId}`] },
      );
      return fn(tenantId);
    }
  } catch {
    // Fallback outside Next.js cache context
  }
  return queryTenantCategories(tenantId);
});

/** Per-request memoized + 60s cross-request cached fetch of tenant manufacturers. */
export const getCachedManufacturers = cache(async (tenantId: string) => {
  if (process.env.NODE_ENV === "test" || Boolean(process.env.VITEST)) {
    return queryTenantManufacturers(tenantId);
  }
  try {
    if (typeof nextCache.unstable_cache === "function") {
      const fn = nextCache.unstable_cache(
        queryTenantManufacturers,
        ["tenant-manufacturers", tenantId],
        { revalidate: 60, tags: [`tenant-manufacturers:${tenantId}`] },
      );
      return fn(tenantId);
    }
  } catch {
    // Fallback outside Next.js cache context
  }
  return queryTenantManufacturers(tenantId);
});
