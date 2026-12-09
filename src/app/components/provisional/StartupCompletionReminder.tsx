"use client";

import { useEffect, useState } from "react";
import { getPendingCompletions } from "@/app/actions/provisional-masters";
import type { PendingCompletionsResult } from "@/server/domain/provisional";
import {
  buildProvisionalReminderSessionKey,
  formatPendingSummaryText,
  shouldSkipProvisionalReminder,
} from "@/lib/provisional-ui";
import { ProvisionalEntriesModal } from "./ProvisionalEntriesModal";

interface StartupCompletionReminderProps {
  tenantId?: string | null;
  userId?: string | null;
  permissions: readonly string[];
}

export function StartupCompletionReminder({
  tenantId,
  userId,
  permissions,
}: StartupCompletionReminderProps) {
  const canManageMedicines = permissions.includes("medicine.manage");
  const canApprovePrescriptions = permissions.includes("prescription.approve");
  const canCompleteAny = canManageMedicines || canApprovePrescriptions;

  const [pending, setPending] = useState<PendingCompletionsResult | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!canCompleteAny) return;
    if (typeof window === "undefined") return;

    const sessionKey = buildProvisionalReminderSessionKey(tenantId, userId);
    try {
      if (shouldSkipProvisionalReminder(window.sessionStorage, tenantId, userId)) {
        return;
      }
    } catch {
      return;
    }

    let cancelled = false;
    getPendingCompletions()
      .then((res) => {
        if (cancelled) return;
        try {
          window.sessionStorage.setItem(sessionKey, "1");
        } catch {
          // Ignore storage quota / privacy mode errors
        }
        if (res.medicines.length > 0 || res.doctors.length > 0) {
          setPending(res);
          setIsOpen(true);
        }
      })
      .catch((err) => {
        console.warn("[StartupCompletionReminder] Failed to load pending completions:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [canCompleteAny, tenantId, userId]);

  if (!isOpen || !pending) return null;

  const subtitle = formatPendingSummaryText(pending.medicines.length, pending.doctors.length);

  return (
    <ProvisionalEntriesModal
      isOpen={isOpen}
      title="Incomplete items & doctors"
      subtitle={subtitle}
      medicines={pending.medicines}
      doctors={pending.doctors}
      canManageMedicines={canManageMedicines}
      canApprovePrescriptions={canApprovePrescriptions}
      completeButtonLabel="Complete"
      dismissLabel="Remind me later"
      viewAllHref="/dashboard/inventory/pending-details"
      onCompletedMedicine={(id) =>
        setPending((prev) =>
          prev ? { ...prev, medicines: prev.medicines.filter((m) => m.id !== id) } : prev,
        )
      }
      onCompletedDoctor={(id) =>
        setPending((prev) =>
          prev ? { ...prev, doctors: prev.doctors.filter((d) => d.id !== id) } : prev,
        )
      }
      onClose={() => setIsOpen(false)}
    />
  );
}
