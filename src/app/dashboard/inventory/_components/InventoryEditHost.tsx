"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import dynamic from "next/dynamic";
import { Edit2 } from "lucide-react";
import type { EditableMedicineData } from "./EditMedicineButton";
import type { RackOption } from "./RackSelectorField";

const LazyEditMedicineDrawer = dynamic(
  () => import("./EditMedicineButton").then((m) => m.EditMedicineDrawer),
  { ssr: false },
);

interface InventoryEditContextValue {
  openEdit: (medicine: EditableMedicineData, currentRackId?: string | null) => void;
}

const InventoryEditContext = createContext<InventoryEditContextValue | null>(null);

interface InventoryEditProviderProps {
  categories: Array<{ id: string; name: string }>;
  manufacturers: Array<{ id: string; name: string }>;
  racks?: RackOption[];
  extraSalts?: readonly string[];
  canAdjustStock?: boolean;
  canViewCost?: boolean;
  children: React.ReactNode;
}

export function InventoryEditProvider({
  categories,
  manufacturers,
  racks = [],
  extraSalts,
  canAdjustStock,
  canViewCost,
  children,
}: InventoryEditProviderProps) {
  const [target, setTarget] = useState<{
    medicine: EditableMedicineData;
    currentRackId?: string | null;
  } | null>(null);

  const openEdit = useCallback(
    (medicine: EditableMedicineData, currentRackId?: string | null) => {
      setTarget({ medicine, currentRackId });
    },
    [],
  );

  return (
    <InventoryEditContext.Provider value={{ openEdit }}>
      {children}
      {target && (
        <LazyEditMedicineDrawer
          medicine={target.medicine}
          currentRackId={target.currentRackId}
          categories={categories}
          manufacturers={manufacturers}
          racks={racks}
          extraSalts={extraSalts}
          canAdjustStock={canAdjustStock}
          canViewCost={canViewCost}
          onClose={() => setTarget(null)}
        />
      )}
    </InventoryEditContext.Provider>
  );
}

export function InventoryEditTrigger({
  medicine,
  currentRackId,
}: {
  medicine: EditableMedicineData;
  currentRackId?: string | null;
}) {
  const ctx = useContext(InventoryEditContext);
  if (!ctx) return null;

  return (
    <button
      type="button"
      onClick={() => ctx.openEdit(medicine, currentRackId)}
      className="p-1.5 rounded text-ink-500 hover:text-brand-600 hover:bg-brand-50 transition-colors"
      title="Edit medicine details & strip/loose packaging"
      data-tooltip-title="Edit Medicine"
      data-tooltip="Edit name, composition, strip size (units per pack), MRP, GST & schedule"
      aria-label={`Edit ${medicine.name}`}
    >
      <Edit2 className="w-4 h-4" />
    </button>
  );
}
