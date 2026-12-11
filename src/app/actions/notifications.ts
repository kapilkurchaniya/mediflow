"use server";

import * as nextCache from "next/cache";
import { db } from "@/server/db";
import { getAuthCtx } from "@/server/rbac";
import { getStoreNotifications, type StoreAlertItem } from "@/server/domain/notifications/alerts";
import { captureException } from "@/server/observability/error-reporter";

function getCachedStoreNotifications(tenantId: string, storeId: string): Promise<StoreAlertItem[]> {
  if (process.env.NODE_ENV === "test" || Boolean(process.env.VITEST)) {
    return getStoreNotifications(db, tenantId, storeId);
  }
  try {
    if (typeof nextCache.unstable_cache === "function") {
      const fn = nextCache.unstable_cache(
        async (tId: string, sId: string) => getStoreNotifications(db, tId, sId),
        ["store-notifications", tenantId, storeId],
        { revalidate: 60, tags: [`notifications:${storeId}`] },
      );
      return fn(tenantId, storeId);
    }
  } catch {
    // Fallback outside Next.js cache context
  }
  return getStoreNotifications(db, tenantId, storeId);
}

export async function getStoreNotificationsAction(): Promise<StoreAlertItem[]> {
  try {
    const ctx = await getAuthCtx();
    return await getCachedStoreNotifications(ctx.tenantId, ctx.storeId);
  } catch (err: unknown) {
    captureException(err, { metadata: { action: "getStoreNotificationsAction" } });
    return [];
  }
}
