import { cache } from "react";
import { unstable_cache } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";

const fetchTenantCategories = unstable_cache(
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

const fetchTenantManufacturers = unstable_cache(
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
