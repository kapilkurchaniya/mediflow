"use client";

import { useRouter } from "next/navigation";
import { useKeyAction, useKeyScope } from "@/lib/keyboard/KeyboardProvider";

/**
 * Item master keys (scope "inventory"): F2 new item, F4 batches & stock, Insert new stock count.
 * F10 (focus search) comes from the shared list keys of the page's search box.
 */
export function InventoryKeys({ canManage, canAdjust }: { canManage: boolean; canAdjust: boolean }) {
  const router = useRouter();
  useKeyScope("inventory");
  useKeyAction("inv.new", () => router.push("/dashboard/inventory/new"), canManage);
  useKeyAction("inv.batches", () => router.push("/dashboard/inventory/batches"));
  useKeyAction("inv.stocktake", () => router.push("/dashboard/inventory/stocktake/new"), canAdjust);
  return null;
}
