"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { useKeyAction, useKeyScope } from "@/lib/keyboard/KeyboardProvider";

interface ReturnSaleButtonProps {
  saleId: string;
}

export function ReturnSaleButton({ saleId }: ReturnSaleButtonProps) {
  const router = useRouter();

  // Alt+R: action "sale.return".
  useKeyScope("sale-detail");
  useKeyAction("sale.return", () => router.push(`/dashboard/sales/${saleId}/return`));

  return (
    <Link
      href={`/dashboard/sales/${saleId}/return`}
      className="btn btn-secondary text-ink-900 font-medium"
      title="Return items from this bill and issue GST Credit Note (Alt+R)"
    >
      <RotateCcw className="h-4 w-4 mr-1.5 text-amber-600" />
      Return Items
      <kbd className="ml-1.5 rounded bg-ink-200/60 px-1 py-0.5 text-[10px] font-mono text-ink-600">
        Alt+R
      </kbd>
    </Link>
  );
}
