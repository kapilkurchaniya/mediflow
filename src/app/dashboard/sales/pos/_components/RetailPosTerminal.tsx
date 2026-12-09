"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getPrescriptionDetails } from "@/app/actions/compliance";
import { clearPosSearchCache } from "../_data/posData";
import { usePosDataSource } from "@/offline/usePosDataSource";
import { PendingBillsDrawer } from "./PendingBillsDrawer";
import { OfflineReceiptModal } from "./OfflineReceiptModal";
import { getPosDB } from "@/offline/db";
import type { OfflinePendingSale } from "@/offline/types";
import { usePosCart } from "../_state/usePosCart";
import { usePosShortcuts } from "../_state/usePosShortcuts";
import { LiveKeybar } from "@/app/components/LiveKeybar";
import { usePosBarcodeBridge } from "../_hooks/usePosBarcodeBridge";
import { getShortcutProfile, useShell } from "@/app/components/ShellContext";
import { TaxBreakupModal } from "./TaxBreakupModal";
import { PosHeader } from "./PosHeader";
import { SearchBar } from "./SearchBar";
import { BillNewItemModal } from "./BillNewItemModal";
import { CartTable } from "./CartTable";
import { CustomerPicker } from "./CustomerPicker";
import { CompliancePanel } from "./CompliancePanel";
import { TotalsBar } from "./TotalsBar";
import { PosModals } from "./PosModals";
import { MobileTenderBar } from "./MobileTenderBar";
import {
  ProvisionalEntriesModal,
  type ProvisionalDoctorCompletionItem,
  type ProvisionalMedicineCompletionItem,
} from "@/app/components/provisional";
import type { CurrentShiftStats } from "@/server/domain/cash-sessions";

export function RetailPosTerminal() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rxId = searchParams.get("rxId");
  const loadedRxIdRef = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const clearSearchRef = useRef<(() => void) | null>(null);
  const { currentStore, setStoreSwitcherOpen, collapsed, toggleCollapsed, userId, tenantId, permissions } = useShell();
  const cartIdentity = useMemo(() => ({ tenantId, storeId: currentStore?.id, userId }), [tenantId, currentStore?.id, userId]);
  const { state, dispatch, totals, loyaltyDiscountPaise, rxWarning, controlledItems, playSound } = usePosCart(cartIdentity);

  const storeSettings = (
    currentStore as {
      settings?: {
        negativeStockPolicy?: "block" | "warn" | "allow";
        shortcutPreset?: "mediflow" | "marg";
        upiVpa?: string;
        upiPayeeName?: string;
      };
    } | null
  )?.settings;
  const shortcutProfile = getShortcutProfile(currentStore);
  const negativeStockPolicy = storeSettings?.negativeStockPolicy ?? "block";

  const posDs = usePosDataSource({ storeId: currentStore?.id, cashierId: userId });
  const ds = posDs.dataSource;

  const [activeShift, setActiveShift] = useState<CurrentShiftStats | null>(null);
  const [requireShift, setRequireShift] = useState(false);
  const [heldCount, setHeldCount] = useState(0);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isParkOpen, setIsParkOpen] = useState(false);
  const [isHeldListOpen, setIsHeldListOpen] = useState(false);
  const [isPendingDrawerOpen, setIsPendingDrawerOpen] = useState(false);
  const [offlineReceiptBill, setOfflineReceiptBill] = useState<OfflinePendingSale | null>(null);
  const [substituteGeneric, setSubstituteGeneric] = useState<string | null>(null);
  const [promiseMedicine, setPromiseMedicine] = useState<{ id: string; name: string } | null>(null);
  const [isTaxBreakupOpen, setIsTaxBreakupOpen] = useState(false);
  const [newItemModalQuery, setNewItemModalQuery] = useState<string | null>(null);
  const [postBillProvisional, setPostBillProvisional] = useState<{
    saleId: string;
    invoiceNo?: string;
    medicines: ProvisionalMedicineCompletionItem[];
    doctor: ProvisionalDoctorCompletionItem | null;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [complianceForceOpen, setComplianceForceOpen] = useState(false);
  const [rxLoadNotice, setRxLoadNotice] = useState<{
    type: "info" | "warning";
    text: string;
  } | null>(null);

  const requiresStrictRegAndAddress = useMemo(
    () =>
      controlledItems.some(
        (i) => i.schedule && ["X", "NARCOTIC"].includes(i.schedule.toUpperCase())
      ),
    [controlledItems]
  );

  const validatePosComplianceBeforeCheckout = useCallback((): string | null => {
    if (controlledItems.length === 0) return null;
    const missing: string[] = [];
    if (!state.compliance.doctorName.trim()) missing.push("Doctor Name");
    if (!state.compliance.prescriptionRef.trim()) missing.push("Prescription Ref / Rx No");
    if (requiresStrictRegAndAddress) {
      if (!state.compliance.doctorRegNo.trim()) missing.push("Doctor Reg. No");
      if (!state.compliance.patientAddress.trim()) missing.push("Patient Address");
    }
    if (missing.length === 0) return null;
    return `Prescription required for ${controlledItems.map((i) => i.medicineName).join(", ")}. Please enter: ${missing.join(", ")} in Doctor & Prescription.`;
  }, [controlledItems, state.compliance, requiresStrictRegAndAddress]);

  const hasStockShortage = useMemo(() => {
    return state.cart.some((line) => {
      if (line.needsCompletion || line.isProvisional) return false;
      const upp = Math.max(1, line.unitsPerPack ?? 1);
      const requested = line.packQty * upp + line.looseQty;
      const available = line.autoFefo ? (line.totalAvailableStock ?? line.qtyOnHand) : line.qtyOnHand;
      return requested > available;
    });
  }, [state.cart]);

  const handleSafeResetSale = useCallback(() => {
    if (state.cart.length > 0 && !window.confirm("Clear current bill? All items in the cart will be removed.")) {
      return;
    }
    dispatch({ type: "RESET_SALE" });
    setSubmitError("");
    searchInputRef.current?.focus();
  }, [state.cart.length, dispatch]);
  const [revalidationAlert, setRevalidationAlert] = useState<{
    hasIssues: boolean;
    hasStockShortage: boolean;
    hasExpiredBatches: boolean;
    message: string;
  } | null>(null);

  const refreshMeta = useCallback(async () => {
    try {
      const [shift, held] = await Promise.all([ds.getShiftStatus(), ds.listHeldSales()]);
      if (shift) {
        setActiveShift(shift.activeShift);
        setRequireShift(shift.requireShift);
      }
      setHeldCount(held.count);
    } catch (e) {
      console.error("Meta refresh error:", e);
    }
  }, [ds]);

  useEffect(() => {
    void Promise.resolve().then(() => refreshMeta());
    searchInputRef.current?.focus();
  }, [refreshMeta]);

  useEffect(() => {
    const onStoreSwitch = () => {
      clearPosSearchCache();
      dispatch({ type: "RESET_SALE" });
      void refreshMeta();
    };
    window.addEventListener("mediflow:store-switch", onStoreSwitch);
    return () => window.removeEventListener("mediflow:store-switch", onStoreSwitch);
  }, [dispatch, refreshMeta]);

  // Auto-sync offline queue and refresh counter metadata on reconnect or tab focus
  useEffect(() => {
    const onReconnectOrFocus = () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (document.visibilityState === "hidden") return;
      void posDs.triggerSyncNow();
      void refreshMeta();
    };
    window.addEventListener("online", onReconnectOrFocus);
    document.addEventListener("visibilitychange", onReconnectOrFocus);
    return () => {
      window.removeEventListener("online", onReconnectOrFocus);
      document.removeEventListener("visibilitychange", onReconnectOrFocus);
    };
  }, [posDs, refreshMeta]);

  useEffect(() => {
    if (!rxId || !currentStore?.id || loadedRxIdRef.current === rxId) return;
    loadedRxIdRef.current = rxId;
    let active = true;

    async function loadPrescriptionToPos(targetRxId: string) {
      try {
        const details = await getPrescriptionDetails(targetRxId);
        if (!active || !details) return;

        const { prescription, doctor, customer, items } = details;

        // 1. Pre-fill Customer & Loyalty
        if (customer) {
          dispatch({
            type: "SET_CUSTOMER",
            payload: {
              id: customer.id,
              name: customer.name,
              phone: customer.phone,
              loyaltyPoints: customer.loyaltyPoints,
              creditLimit: customer.creditLimit,
            },
          });
        } else if (prescription.patientPhone) {
          const matchedCustomers = await ds.getCustomers(prescription.patientPhone).catch((err) => {
            console.warn("[POS Rx Prefill] Customer lookup failed:", err);
            return [];
          });
          const exactCust =
            matchedCustomers.find((c) => c.phone === prescription.patientPhone) ?? matchedCustomers[0];
          if (exactCust && active) {
            dispatch({ type: "SET_CUSTOMER", payload: exactCust });
          }
        }

        // 2. Pre-fill Doctor & Patient Compliance
        dispatch({
          type: "SET_COMPLIANCE",
          payload: {
            doctorId: prescription.doctorId || "",
            doctorName: prescription.doctorName || doctor?.name || "",
            doctorRegNo: prescription.doctorRegNo || doctor?.regNo || "",
            doctorAddress: doctor?.hospital || "",
            patientName: prescription.patientName || "",
            patientAge: prescription.patientAge ?? "",
            patientGender: prescription.patientGender || "male",
            patientAddress: prescription.patientAddress || "",
            prescriptionRef: prescription.rxNumber || targetRxId.slice(0, 8),
            prescriptionDate: prescription.prescriptionDate
              ? new Date(prescription.prescriptionDate).toISOString().slice(0, 10)
              : new Date().toISOString().slice(0, 10),
            prescriptionId: targetRxId,
          },
        });
        setComplianceForceOpen(true);

        // 3. Add prescribed medicines to Cart with FEFO batch selection
        let addedCount = 0;
        const missingItems: string[] = [];

        for (const item of items) {
          const results = await ds.searchItems(item.medicineName).catch((err) => {
            console.warn(`[POS Rx Prefill] Item search failed for ${item.medicineName}:`, err);
            return [];
          });
          const exactById = item.medicineId
            ? results.find((r) => r.medicine.id === item.medicineId && r.batches.length > 0)
            : undefined;
          const exactByName = results.find(
            (r) =>
              r.medicine.name.trim().toLowerCase() === item.medicineName.trim().toLowerCase() &&
              r.batches.length > 0
          );
          const firstWithStock = results.find((r) => r.batches.some((b) => b.qtyOnHand > 0));
          const fallbackAny = results.find((r) => r.batches.length > 0);
          const match = exactById || exactByName || firstWithStock || fallbackAny;

          if (match && match.batches.length > 0) {
            const bestBatch = match.batches.find((b) => b.qtyOnHand > 0) ?? match.batches[0];
            dispatch({
              type: "ADD_LINE",
              payload: {
                medicine: match.medicine,
                batch: bestBatch,
                allBatches: match.batches,
                initialUnits: Math.max(1, item.quantityPrescribed || 1),
              },
            });
            addedCount++;
          } else {
            missingItems.push(item.medicineName);
          }
        }

        if (!active) return;

        if (missingItems.length > 0) {
          setRxLoadNotice({
            type: "warning",
            text: `Loaded Rx for ${prescription.patientName} (Dr. ${prescription.doctorName}) — ${addedCount} item(s) added. Not in stock / unmatched: ${missingItems.join(", ")}.`,
          });
        } else {
          setRxLoadNotice({
            type: "info",
            text: `Loaded Rx for ${prescription.patientName} (Dr. ${prescription.doctorName}) — ${addedCount} medicine(s) added to bill.`,
          });
        }

        router.replace("/dashboard/sales/pos", { scroll: false });
      } catch (err) {
        console.error("Failed to load prescription into POS:", err);
        if (active) {
          setRxLoadNotice({
            type: "warning",
            text: "Could not load prescription details into POS. Please search medicines manually.",
          });
        }
      }
    }

    void loadPrescriptionToPos(rxId);
    return () => {
      active = false;
    };
  }, [rxId, currentStore?.id, ds, dispatch, router]);

  useEffect(() => {
    const onAiAddToBill = async (ev: Event) => {
      const detail = (ev as CustomEvent<{ medicineName?: string }>).detail;
      const query = detail?.medicineName?.trim();
      if (!query) return;
      try {
        const results = await ds.searchItems(query);
        const match = results.find((r) => r.batches && r.batches.length > 0);
        if (match && match.batches[0]) {
          dispatch({
            type: "ADD_LINE",
            payload: { medicine: match.medicine, batch: match.batches[0], allBatches: match.batches },
          });
          playSound("beep");
        } else {
          setSubmitError(`Could not add "${query}" from AI Copilot: out of stock or not found.`);
        }
      } catch (err) {
        console.error("AI add-to-bill failed:", err);
      }
    };
    window.addEventListener("ai-add-to-bill", onAiAddToBill);
    return () => window.removeEventListener("ai-add-to-bill", onAiAddToBill);
  }, [ds, dispatch, playSound]);

  const handleCompleteSale = async (method = state.paymentMethod) => {
    if (state.cart.length === 0 || isSubmitting) return;
    if (hasStockShortage) {
      setSubmitError("One or more items exceed available stock. Adjust quantities or choose a substitute first.");
      return;
    }
    const complianceErr = validatePosComplianceBeforeCheckout();
    if (complianceErr) {
      setComplianceForceOpen(true);
      setSubmitError(complianceErr);
      return;
    }
    if (requireShift && !activeShift) {
      setSubmitError("Please open a cash register shift before completing sales.");
      setIsPaymentOpen(true);
      return;
    }
    setIsSubmitting(true);
    setSubmitError("");
    const cartSnapshot = state.cart;
    const complianceSnapshot = state.compliance;
    try {
      const paymentsInput = method === "split" ? [
        { method: "cash" as const, amount: Math.round((parseFloat(state.splitPayments.cash) || 0) * 100) },
        { method: "upi" as const, amount: Math.round((parseFloat(state.splitPayments.upi) || 0) * 100) },
        { method: "card" as const, amount: Math.round((parseFloat(state.splitPayments.card) || 0) * 100) },
      ].filter((p) => p.amount > 0) : undefined;
      const splitPaidPaise = paymentsInput ? paymentsInput.reduce((sum, p) => sum + p.amount, 0) : 0;

      const res = await ds.createSale({
        customerId: state.customer?.id,
        doctorName: state.compliance.doctorName,
        items: state.cart.map((c) => ({
          batchId: c.batchId, medicineId: c.medicineId, qty: c.qty, packQty: c.packQty, looseQty: c.looseQty,
          rate: c.saleRate ?? c.mrp, discountBp: c.discountBp, autoFefo: c.autoFefo,
          overrideBatch: c.overrideBatch, overrideReason: c.overrideReason,
          daysSupply: c.daysSupply,
        })),
        paymentMethod: method === "split" ? "cash" : method,
        amountPaid: method === "split" ? splitPaidPaise : totals.total,
        complianceDetails: {
          doctorId: state.compliance.doctorId || undefined,
          doctorName: state.compliance.doctorName,
          doctorRegNo: state.compliance.doctorRegNo,
          doctorAddress: state.compliance.doctorAddress,
          patientName: state.compliance.patientName || state.customer?.name || undefined,
          patientPhone: state.customer?.phone || undefined,
          patientAge: state.compliance.patientAge === "" ? undefined : Number(state.compliance.patientAge),
          patientGender: state.compliance.patientGender,
          patientAddress: state.compliance.patientAddress,
          prescriptionRef: state.compliance.prescriptionRef,
          prescriptionDate: state.compliance.prescriptionDate,
          prescriptionId: state.compliance.prescriptionId || undefined,
        },
        medicalRepId: state.compliance.medicalRepId,
        paymentsInput,
        heldSaleId: state.resumedHeldId || undefined,
        redeemPoints: state.redeemPoints,
      });

      if (res.saleId) {
        playSound("chime");
        dispatch({ type: "RESET_SALE" });
        setIsPaymentOpen(false);
        const provMeds = res.provisionalMedicines ?? [];
        const provDoc = res.provisionalDoctor ?? null;
        if (posDs.isOffline) {
          const bill = await getPosDB().pendingSales.get(res.saleId);
          if (bill) setOfflineReceiptBill(bill);
        } else if (provMeds.length > 0 || provDoc) {
          const enrichedMeds: ProvisionalMedicineCompletionItem[] = provMeds.map((pm) => {
            const line = cartSnapshot.find((c) => c.medicineId === pm.id);
            const postSaleOwed = line?.isProvisional ? Math.max(0, -(line.qtyOnHand - line.qty)) : 0;
            return {
              id: pm.id,
              name: pm.name,
              dosageForm: line?.dosageForm ?? null,
              packSize: line?.packSize ?? null,
              packUnit: line?.packUnit ?? "strip",
              looseUnit: line?.looseUnit ?? "tablet",
              unitsPerPack: line?.unitsPerPack ?? 1,
              gstRateBp: line?.gstRateBp ?? 500,
              schedule: line?.schedule ?? "none",
              rxRequired: line?.rxRequired ?? false,
              mrp: line?.mrp ?? null,
              salePrice: line?.saleRate ?? line?.mrp ?? null,
              owedQty: postSaleOwed,
              hasSales: Boolean(line),
            };
          });
          const enrichedDoc: ProvisionalDoctorCompletionItem | null = provDoc
            ? {
                id: provDoc.id,
                name: provDoc.name,
                regNo: provDoc.regNo,
                hospital: complianceSnapshot.doctorAddress || null,
              }
            : null;
          setPostBillProvisional({
            saleId: res.saleId,
            invoiceNo: res.invoiceNo,
            medicines: enrichedMeds,
            doctor: enrichedDoc,
          });
        } else {
          router.push(`/dashboard/sales/${res.saleId}/print`);
        }
      } else {
        setSubmitError(res.error || "Failed to finalize sale");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  usePosShortcuts({
    onFocusSearch: () => searchInputRef.current?.focus(),
    // Marg Classic F2 keeps the current bill: park it first (parking clears the cart), then bill afresh.
    onResetSale:
      shortcutProfile === "marg"
        ? () => {
            if (state.cart.length > 0) setIsParkOpen(true);
            else handleSafeResetSale();
          }
        : handleSafeResetSale,
    onOpenRegister: () => router.push("/dashboard/sales/register"),
    onHoldBill: () => { if (state.cart.length > 0) setIsParkOpen(true); },
    onListHeldBills: () => setIsHeldListOpen(true),
    onOpenPaymentModal: () => {
      const complianceErr = validatePosComplianceBeforeCheckout();
      if (complianceErr) {
        setComplianceForceOpen(true);
        setSubmitError(complianceErr);
        return;
      }
      setIsPaymentOpen(true);
    },
    onOpenPromiseModal: () => setPromiseMedicine({ id: "", name: "" }),
    onCompleteSale: () => handleCompleteSale(isPaymentOpen ? "split" : state.paymentMethod),
    onOpenTaxBreakup: () => setIsTaxBreakupOpen(true),
    onUndoCart: () => dispatch({ type: "UNDO_REMOVE_LINE" }),
    onFocusCustomer: () => {
      const el = document.querySelector<HTMLInputElement>('input[placeholder*="customer" i], input[aria-label*="customer" i]');
      el?.focus();
    },
    onEscape: () => {
      if (newItemModalQuery !== null || postBillProvisional) return;
      setIsPaymentOpen(false); setIsParkOpen(false); setIsHeldListOpen(false);
      setSubstituteGeneric(null); setPromiseMedicine(null); setIsTaxBreakupOpen(false);
    },
    isPaymentOpen,
    isModalOpen: isParkOpen || isHeldListOpen || Boolean(substituteGeneric) || Boolean(promiseMedicine) || isTaxBreakupOpen || newItemModalQuery !== null || Boolean(postBillProvisional),
  });

  usePosBarcodeBridge({
    dataSource: ds,
    onSelectBatch: (m, b, all) => dispatch({ type: "ADD_LINE", payload: { medicine: m, batch: b, allBatches: all } }),
    playSound,
    onBarcodeMiss: (barcode) => {
      searchInputRef.current?.focus();
      window.dispatchEvent(new CustomEvent("pos-barcode-miss", { detail: barcode }));
    },
  });

  return (
    <div className="flex flex-col lg:flex-row h-auto lg:h-[calc(100vh-3.5rem)] p-3 lg:p-4 gap-4 overflow-y-auto lg:overflow-hidden pb-24 lg:pb-4 bg-ink-50/50">
      <div className="flex-1 flex flex-col space-y-3 min-w-0">
        <PosHeader
          currentStore={currentStore}
          onOpenStoreSwitcher={() => setStoreSwitcherOpen(true)}
          sidebarCollapsed={collapsed}
          onToggleSidebar={toggleCollapsed}
          soundEnabled={state.soundEnabled}
          onToggleSound={() => dispatch({ type: "SET_SOUND_ENABLED", payload: !state.soundEnabled })}
          cartLength={state.cart.length}
          onHoldBill={() => { if (state.cart.length > 0) setIsParkOpen(true); }}
          heldCount={heldCount}
          onOpenHeldBills={() => setIsHeldListOpen(true)}
          onResetSale={handleSafeResetSale}
          activeShift={activeShift}
          requireShift={requireShift}
          isOffline={posDs.isOffline}
          isSyncing={posDs.isSyncing}
          pendingCount={posDs.pendingCount}
          lastSyncAt={posDs.lastSyncAt}
          onOpenPendingDrawer={() => setIsPendingDrawerOpen(true)}
        />

        <SearchBar
          inputRef={searchInputRef}
          clearSearchRef={clearSearchRef}
          dataSource={ds}
          isOffline={posDs.isOffline}
          onSelectBatch={(m, b, all) => { setSubmitError(""); dispatch({ type: "ADD_LINE", payload: { medicine: m, batch: b, allBatches: all } }); }}
          onOpenSubstitutes={(gen) => setSubstituteGeneric(gen)}
          onOpenPromiseOrder={(med) => setPromiseMedicine(med)}
          onOpenNewItemModal={(q) => setNewItemModalQuery(q)}
          playSound={playSound}
          onEnterCart={() => {
            const firstRow = document.querySelector<HTMLTableRowElement>('tr[data-cart-row="true"]');
            firstRow?.focus();
          }}
        />
        {rxLoadNotice && (
          <div
            className={`rounded-xl border px-3.5 py-2 text-xs flex items-center justify-between gap-2 ${
              rxLoadNotice.type === "warning"
                ? "bg-amber-50 border-amber-200 text-amber-900"
                : "bg-emerald-50 border-emerald-200 text-emerald-900"
            }`}
          >
            <span>{rxLoadNotice.text}</span>
            <button
              type="button"
              onClick={() => setRxLoadNotice(null)}
              className="text-[11px] font-semibold opacity-75 hover:opacity-100 shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        <CartTable
          cart={state.cart}
          revalidationAlert={revalidationAlert}
          rxWarning={rxWarning}
          controlledItems={controlledItems}
          onUpdatePackQty={(batchId, pQty) => { setSubmitError(""); dispatch({ type: "UPDATE_LINE_PACK_QTY", payload: { batchId, packQty: pQty } }); }}
          onUpdateLooseQty={(batchId, lQty) => { setSubmitError(""); dispatch({ type: "UPDATE_LINE_LOOSE_QTY", payload: { batchId, looseQty: lQty } }); }}
          onUpdateDiscount={(batchId, dBp) => dispatch({ type: "UPDATE_LINE_DISCOUNT", payload: { batchId, discountBp: dBp } })}
          onUpdateDaysSupply={(batchId, daysSupply) => dispatch({ type: "UPDATE_LINE_DAYS_SUPPLY", payload: { batchId, daysSupply } })}
          negativeStockPolicy={negativeStockPolicy}
          onUpdateBatch={(oldId, newB, reason) => { setSubmitError(""); dispatch({ type: "UPDATE_LINE_BATCH", payload: { oldBatchId: oldId, newBatch: newB, reason } }); }}
          onCapToMax={(batchId, maxUnits) => { setSubmitError(""); dispatch({ type: "CAP_LINE_TO_MAX", payload: { batchId, maxUnits } }); }}
          onRemoveLine={(batchId) => { setSubmitError(""); dispatch({ type: "REMOVE_LINE", payload: { batchId } }); }}
          onOpenSubstitutes={(gen) => setSubstituteGeneric(gen)}
          onFocusSearch={() => searchInputRef.current?.focus()}
        />

        <LiveKeybar />
      </div>

      <div className="w-full lg:w-72 xl:w-80 flex flex-col space-y-3 shrink-0 lg:h-full lg:min-h-0">
        <div className="shrink-0">
          <CustomerPicker customer={state.customer} dataSource={ds} onSelectCustomer={(c) => dispatch({ type: "SET_CUSTOMER", payload: c })} onCustomerRedeemableLoaded={(pts, val) => dispatch({ type: "SET_CUSTOMER_REDEEMABLE", payload: { redeemablePoints: pts, redeemableValuePaise: val } })} />
        </div>
        <CompliancePanel
          compliance={state.compliance}
          hasControlledItems={controlledItems.length > 0}
          requiresStrictRegAndAddress={requiresStrictRegAndAddress}
          forceOpen={complianceForceOpen}
          isOffline={posDs.isOffline}
          dataSource={ds}
          onChange={(patch) => {
            setSubmitError("");
            dispatch({ type: "SET_COMPLIANCE", payload: patch });
          }}
        />
        <div className="shrink-0">
          <TotalsBar
            totals={totals}
            loyaltyDiscountPaise={loyaltyDiscountPaise}
            itemCount={state.cart.length}
            paymentMethod={state.paymentMethod}
            isSubmitting={isSubmitting}
            canBill={!requireShift || Boolean(activeShift)}
            hasStockShortage={hasStockShortage}
            submitError={submitError}
            onDismissError={() => setSubmitError("")}
            onSetPaymentMethod={(m) => dispatch({ type: "SET_PAYMENT_METHOD", payload: m })}
            onOpenSplitModal={() => {
              const complianceErr = validatePosComplianceBeforeCheckout();
              if (complianceErr) {
                setComplianceForceOpen(true);
                setSubmitError(complianceErr);
                return;
              }
              setIsPaymentOpen(true);
            }}
            onCompleteSale={() => handleCompleteSale()}
          />
        </div>
      </div>

      <MobileTenderBar
        itemCount={state.cart.length}
        totalPaise={totals.total}
        isSubmitting={isSubmitting}
        canBill={!requireShift || Boolean(activeShift)}
        onHold={() => setIsParkOpen(true)}
        onOpenPayment={() => setIsPaymentOpen(true)}
      />

      <PosModals
        isPaymentOpen={isPaymentOpen}
        isParkOpen={isParkOpen}
        isHeldListOpen={isHeldListOpen}
        substituteGeneric={substituteGeneric}
        promiseMedicine={promiseMedicine}
        totals={totals}
        state={state}
        dispatch={dispatch}
        isSubmitting={isSubmitting}
        submitError={submitError}
        isOffline={posDs.isOffline}
        storeName={currentStore?.name}
        storeUpiVpa={storeSettings?.upiVpa}
        storeUpiPayeeName={storeSettings?.upiPayeeName}
        dataSource={ds}
        refreshMeta={refreshMeta}
        setRevalidationAlert={setRevalidationAlert}
        onCompleteSplitSale={() => handleCompleteSale("split")}
        onClosePayment={() => setIsPaymentOpen(false)}
        onCloseHeld={() => { setIsParkOpen(false); setIsHeldListOpen(false); }}
        onCloseSubstitute={() => setSubstituteGeneric(null)}
        onClosePromise={() => setPromiseMedicine(null)}
      />

      <TaxBreakupModal
        isOpen={isTaxBreakupOpen}
        totals={totals}
        lineRatesBp={state.cart.map((l) => l.gstRateBp)}
        onClose={() => setIsTaxBreakupOpen(false)}
      />

      <PendingBillsDrawer
        isOpen={isPendingDrawerOpen}
        onClose={() => setIsPendingDrawerOpen(false)}
        storeId={currentStore?.id || ""}
        storeCode={currentStore?.code || ""}
        isOffline={posDs.isOffline}
        isSyncing={posDs.isSyncing}
        onTriggerSync={posDs.triggerSyncNow}
        onReprintBill={(b) => setOfflineReceiptBill(b)}
      />

      <OfflineReceiptModal
        isOpen={Boolean(offlineReceiptBill)}
        onClose={() => setOfflineReceiptBill(null)}
        bill={offlineReceiptBill}
        storeName={currentStore?.name}
        storeCode={currentStore?.code}
      />

      <BillNewItemModal
        isOpen={newItemModalQuery !== null}
        initialName={newItemModalQuery ?? ""}
        onItemCreated={(item) => {
          if (item.batches[0]) {
            setSubmitError("");
            dispatch({
              type: "ADD_LINE",
              payload: { medicine: item.medicine, batch: item.batches[0], allBatches: item.batches },
            });
            playSound("beep");
          }
          clearSearchRef.current?.();
          searchInputRef.current?.focus();
        }}
        onClose={() => {
          setNewItemModalQuery(null);
          searchInputRef.current?.focus();
        }}
      />

      <ProvisionalEntriesModal
        key={postBillProvisional?.saleId ?? "post-bill-closed"}
        isOpen={Boolean(postBillProvisional)}
        title="Complete details for new entries"
        subtitle={
          postBillProvisional?.invoiceNo
            ? `Bill ${postBillProvisional.invoiceNo} saved. Complete master details now or later from Pending item details.`
            : "Complete master details now or later from Pending item details."
        }
        medicines={postBillProvisional?.medicines ?? []}
        doctors={postBillProvisional?.doctor ? [postBillProvisional.doctor] : []}
        canManageMedicines={permissions.has("medicine.manage")}
        canApprovePrescriptions={permissions.has("prescription.approve")}
        completeButtonLabel="Complete now"
        dismissLabel="Not now"
        onPrintReceipt={
          postBillProvisional
            ? () => {
                const saleId = postBillProvisional.saleId;
                setPostBillProvisional(null);
                router.push(`/dashboard/sales/${saleId}/print`);
              }
            : undefined
        }
        onCompletedMedicine={(id) => {
          if (!postBillProvisional) return;
          const remainingMeds = postBillProvisional.medicines.filter((m) => m.id !== id);
          if (remainingMeds.length === 0 && !postBillProvisional.doctor) {
            const saleId = postBillProvisional.saleId;
            setPostBillProvisional(null);
            router.push(`/dashboard/sales/${saleId}/print`);
          } else {
            setPostBillProvisional({ ...postBillProvisional, medicines: remainingMeds });
          }
        }}
        onCompletedDoctor={() => {
          if (!postBillProvisional) return;
          if (postBillProvisional.medicines.length === 0) {
            const saleId = postBillProvisional.saleId;
            setPostBillProvisional(null);
            router.push(`/dashboard/sales/${saleId}/print`);
          } else {
            setPostBillProvisional({ ...postBillProvisional, doctor: null });
          }
        }}
        onClose={() => {
          if (postBillProvisional) {
            const saleId = postBillProvisional.saleId;
            setPostBillProvisional(null);
            router.push(`/dashboard/sales/${saleId}/print`);
            return;
          }
          searchInputRef.current?.focus();
        }}
      />
    </div>
  );
}
