"use client";

import dynamic from "next/dynamic";
import type { PosDataSource } from "../_data/posData";
import { mapHeldItemsToCartLines } from "../_data/posData";
import type { PosState, PosAction, PosCartLine } from "../_state/types";

const PaymentPanel = dynamic(
  () => import("./PaymentPanel").then((m) => m.PaymentPanel),
  { ssr: false },
);
const HeldBillsModal = dynamic(
  () => import("./HeldBillsModal").then((m) => m.HeldBillsModal),
  { ssr: false },
);
const SubstitutesModal = dynamic(
  () => import("./SubstitutesModal").then((m) => m.SubstitutesModal),
  { ssr: false },
);
const PromiseOrderModal = dynamic(
  () => import("./PromiseOrderModal").then((m) => m.PromiseOrderModal),
  { ssr: false },
);

interface PosModalsProps {
  isPaymentOpen: boolean;
  isParkOpen: boolean;
  isHeldListOpen: boolean;
  substituteGeneric: string | null;
  promiseMedicine: { id: string; name: string } | null;
  totals: { total: number };
  state: PosState;
  dispatch: React.Dispatch<PosAction>;
  isSubmitting: boolean;
  submitError: string;
  isOffline?: boolean;
  storeName?: string;
  storeUpiVpa?: string;
  storeUpiPayeeName?: string;
  dataSource: PosDataSource;
  refreshMeta: () => void;
  setRevalidationAlert: (alert: {
    hasIssues: boolean;
    hasStockShortage: boolean;
    hasExpiredBatches: boolean;
    message: string;
  } | null) => void;
  onCompleteSplitSale: () => void;
  onClosePayment: () => void;
  onCloseHeld: () => void;
  onCloseSubstitute: () => void;
  onClosePromise: () => void;
}

export function PosModals(props: PosModalsProps) {
  const { state, dispatch, dataSource: ds, refreshMeta, setRevalidationAlert } = props;

  const handleHoldBill = async (notes?: string) => {
    const res = await ds.holdSale({
      customerId: state.customer?.id,
      customerName: state.customer?.name,
      customerPhone: state.customer?.phone,
      doctorName: state.compliance.doctorName || undefined,
      notes,
      items: state.cart.map((c: PosCartLine) => ({
        batchId: c.batchId,
        medicineId: c.medicineId,
        medicineName: c.medicineName,
        batchNo: c.batchNo,
        expiryDate: c.expiryDate,
        packQty: c.packQty,
        looseQty: c.looseQty,
        unitsPerPack: c.unitsPerPack,
        packUnit: c.packUnit,
        looseUnit: c.looseUnit,
        rate: c.saleRate && c.saleRate > 0 ? c.saleRate : c.mrp,
        mrp: c.mrp,
        discountBp: c.discountBp,
        gstRateBp: c.gstRateBp,
      })),
    });
    if (!res.success) {
      setRevalidationAlert({
        hasIssues: true,
        hasStockShortage: false,
        hasExpiredBatches: false,
        message: res.error || "Failed to park bill. Your cart was preserved.",
      });
      return;
    }
    dispatch({ type: "RESET_SALE" });
    refreshMeta();
  };

  const handleResumeBill = async (id: string) => {
    const res = await ds.resumeHeldSale(id);
    if (res.success) {
      const lines = mapHeldItemsToCartLines(res.revalidation?.items ?? []);
      const restoredCustomer =
        res.customer ??
        (res.payload.customerId
          ? {
              id: res.payload.customerId,
              name: res.payload.customerName || "Customer",
              phone: res.payload.customerPhone,
            }
          : null);
      dispatch({
        type: "HYDRATE_HELD_SALE",
        payload: {
          heldSaleId: id,
          lines,
          customer: restoredCustomer,
          doctorName: res.payload.doctorName || undefined,
        },
      });
      if (res.revalidation?.hasIssues) {
        const issues: string[] = [];
        if (res.revalidation.hasExpiredBatches) issues.push("Some batches expired while parked!");
        if (res.revalidation.hasStockShortage) issues.push("Some batches have insufficient stock!");
        setRevalidationAlert({
          hasIssues: true,
          hasStockShortage: res.revalidation.hasStockShortage,
          hasExpiredBatches: res.revalidation.hasExpiredBatches,
          message: issues.join(" "),
        });
      } else {
        setRevalidationAlert(null);
      }
      refreshMeta();
    }
  };

  return (
    <>
      {props.isPaymentOpen && (
        <PaymentPanel
          isOpen={props.isPaymentOpen}
          totalPaise={props.totals.total}
          splitPayments={state.splitPayments}
          customer={state.customer}
          redeemPoints={state.redeemPoints}
          isSubmitting={props.isSubmitting}
          errorMsg={props.submitError}
          isOffline={props.isOffline}
          storeName={props.storeName}
          storeUpiVpa={props.storeUpiVpa}
          storeUpiPayeeName={props.storeUpiPayeeName}
          onUpdateSplit={(p) => dispatch({ type: "SET_SPLIT_PAYMENTS", payload: p })}
          onUpdateRedeemPoints={(pts) => dispatch({ type: "SET_REDEEM_POINTS", payload: pts })}
          onSubmit={props.onCompleteSplitSale}
          onClose={props.onClosePayment}
        />
      )}

      {(props.isHeldListOpen || props.isParkOpen) && (
        <HeldBillsModal
          isListOpen={props.isHeldListOpen}
          isParkOpen={props.isParkOpen}
          itemCount={state.cart.length}
          dataSource={ds}
          onHoldBill={handleHoldBill}
          onResumeBill={handleResumeBill}
          onClose={props.onCloseHeld}
        />
      )}

      {Boolean(props.substituteGeneric) && (
        <SubstitutesModal
          isOpen={Boolean(props.substituteGeneric)}
          genericName={props.substituteGeneric || ""}
          dataSource={ds}
          onSelectSubstitute={(m, b, all) => dispatch({ type: "ADD_LINE", payload: { medicine: m, batch: b, allBatches: all } })}
          onClose={props.onCloseSubstitute}
        />
      )}

      {Boolean(props.promiseMedicine) && (
        <PromiseOrderModal
          key={`${props.promiseMedicine?.id || "search"}:${state.customer?.id || "walkin"}:${Boolean(props.promiseMedicine)}`}
          isOpen={Boolean(props.promiseMedicine)}
          medicine={props.promiseMedicine}
          defaultCustomerId={state.customer?.id ?? null}
          defaultCustomerName={state.customer?.name}
          defaultCustomerPhone={state.customer?.phone || ""}
          dataSource={ds}
          onSuccess={() => refreshMeta()}
          onClose={props.onClosePromise}
        />
      )}
    </>
  );
}
