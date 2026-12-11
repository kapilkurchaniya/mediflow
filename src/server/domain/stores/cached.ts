import { cache } from "react";
import * as nextCache from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";

const queryTenantStores = async (tenantId: string) => {
  return db
    .select({
      id: schema.stores.id,
      name: schema.stores.name,
      code: schema.stores.code,
      kind: schema.stores.kind,
      stateCode: schema.stores.stateCode,
      gstin: schema.stores.gstin,
      isActive: schema.stores.isActive,
    })
    .from(schema.stores)
    .where(eq(schema.stores.tenantId, tenantId))
    .orderBy(schema.stores.name);
};

/**
 * Per-request memoized + 60s cross-request cached fetch of all stores for a tenant.
 * Scoped by `tenant-stores:${tenantId}` so mutations only evict the acting tenant's cache.
 */
export const getCachedTenantStores = cache(async (tenantId: string) => {
  if (process.env.NODE_ENV === "test" || Boolean(process.env.VITEST)) {
    return queryTenantStores(tenantId);
  }
  try {
    if (typeof nextCache.unstable_cache === "function") {
      const fn = nextCache.unstable_cache(
        queryTenantStores,
        ["tenant-stores", tenantId],
        { revalidate: 60, tags: ["tenant-stores", `tenant-stores:${tenantId}`] },
      );
      return fn(tenantId);
    }
  } catch {
    // Fallback outside Next.js cache context
  }
  return queryTenantStores(tenantId);
});

export function invalidateTenantStoresCache(tenantId: string): void {
  if (process.env.NODE_ENV === "test" || Boolean(process.env.VITEST)) return;
  try {
    if (typeof nextCache.revalidateTag === "function") {
      nextCache.revalidateTag(`tenant-stores:${tenantId}`, { expire: 0 });
    }
  } catch {
    // Ignore outside Next.js request context
  }
}
