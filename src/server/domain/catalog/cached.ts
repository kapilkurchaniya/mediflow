import { cache } from "react";
import * as nextCache from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";

function wrapCache<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  keyParts: string[],
  options: { revalidate?: number | false; tags?: string[] },
): (...args: TArgs) => Promise<TResult> {
  if (process.env.NODE_ENV === "test" || Boolean(process.env.VITEST)) {
    return fn;
  }
  try {
    if (typeof nextCache.unstable_cache === "function") {
      return nextCache.unstable_cache(fn, keyParts, options);
    }
  } catch {
    // Fallback when next/cache is partially mocked in tests
  }
  return fn;
}

const fetchTenantCategories = wrapCache(
  async (tenantId: string) => {
    return db
      .select()
      .from(schema.categories)
      .where(eq(schema.categories.tenantId, tenantId))
      .orderBy(schema.categories.name);
  },
  ["tenant-categories"],
  { revalidate: 60, tags: ["tenant-categories"] },
);

const fetchTenantManufacturers = wrapCache(
  async (tenantId: string) => {
    return db
      .select()
      .from(schema.manufacturers)
      .where(eq(schema.manufacturers.tenantId, tenantId))
      .orderBy(schema.manufacturers.name);
  },
  ["tenant-manufacturers"],
  { revalidate: 60, tags: ["tenant-manufacturers"] },
);

/** Per-request memoized + 60s cross-request cached fetch of tenant categories. */
export const getCachedCategories = cache(async (tenantId: string) => {
  return fetchTenantCategories(tenantId);
});

/** Per-request memoized + 60s cross-request cached fetch of tenant manufacturers. */
export const getCachedManufacturers = cache(async (tenantId: string) => {
  return fetchTenantManufacturers(tenantId);
});
