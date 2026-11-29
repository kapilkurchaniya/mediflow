"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { applyDefaultCreditLimitAction } from "@/app/actions/customers";

export function ApplyDefaultCreditLimitButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleApply = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await applyDefaultCreditLimitAction(500);
      if (res.error) {
        setFeedback(res.error);
        return;
      }
      setFeedback(`Updated ${res.updatedCount ?? 0} customer(s) to ₹500`);
      router.refresh();
    });
  };

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={handleApply}
        disabled={isPending}
        className="btn btn-secondary"
        title="Set default ₹500 credit limit for all customers currently at ₹0"
      >
        {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 text-amber-600" />}
        Set ₹500 Default for ₹0 Customers
      </button>
      {feedback && (
        <span className="text-xs font-medium text-emerald-700">{feedback}</span>
      )}
    </div>
  );
}
