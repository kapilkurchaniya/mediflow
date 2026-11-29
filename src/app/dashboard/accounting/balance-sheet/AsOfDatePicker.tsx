"use client";

import { useRouter } from "next/navigation";
import { Calendar } from "lucide-react";

export function AsOfDatePicker({
  asOf,
  todayIst,
}: {
  asOf: string;
  todayIst: string;
}) {
  const router = useRouter();

  const handleChange = (nextDate: string) => {
    if (!nextDate) return;
    router.push(`/dashboard/accounting/balance-sheet?to=${encodeURIComponent(nextDate)}`);
  };

  return (
    <div className="flex items-center gap-2">
      <label className="flex items-center gap-1.5 text-xs font-medium text-ink-600">
        <Calendar className="h-3.5 w-3.5 text-ink-400" />
        <span>As of:</span>
        <input
          type="date"
          value={asOf}
          max={todayIst}
          onChange={(e) => handleChange(e.target.value)}
          className="input input-sm text-xs font-mono w-36"
        />
      </label>
      {asOf !== todayIst && (
        <button
          type="button"
          onClick={() => handleChange(todayIst)}
          className="btn btn-secondary btn-sm text-xs"
        >
          Today
        </button>
      )}
    </div>
  );
}
