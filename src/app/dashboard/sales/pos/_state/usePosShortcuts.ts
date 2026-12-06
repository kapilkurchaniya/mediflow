"use client";

import { useEffect, useRef } from "react";
import { useKeyAction, useKeyScope } from "@/lib/keyboard/KeyboardProvider";

/**
 * POS counter keys. Bindings live in src/lib/keyboard/registry.ts (scope "pos" and "pos-payment");
 * this hook only attaches the POS handlers. Calculator (F12), cheat sheet (Ctrl+F1) and palette are
 * global actions and keep working over POS dialogs.
 */
export interface ShortcutHandlers {
  onFocusSearch?: () => void;
  /** F2. MediFlow: new bill (confirm if lines). Marg Classic: park the current bill, then new. */
  onResetSale?: () => void;
  onOpenRegister?: () => void;
  onHoldBill?: () => void;
  onListHeldBills?: () => void;
  onOpenPaymentModal?: () => void;
  onOpenPromiseModal?: () => void;
  onCompleteSale?: () => void;
  onOpenTaxBreakup?: () => void;
  onEscape?: () => void;
  onFocusCustomer?: () => void;
  onUndoCart?: () => void;
  /** Payment / split-tender dialog is open (F10 and Ctrl+Enter complete the sale there). */
  isPaymentOpen?: boolean;
  /** Any other POS dialog is open (park, parked list, substitutes, promise order, tax breakup). */
  isModalOpen?: boolean;
}

export function usePosShortcuts(handlers: ShortcutHandlers) {
  const h = handlers;
  const run = (fn?: () => void) => () => {
    if (!fn) return false;
    fn();
  };

  useKeyScope("pos");
  useKeyScope("pos-payment", Boolean(h.isPaymentOpen));
  useKeyScope("modal", Boolean(h.isModalOpen));

  useKeyAction("pos.search", run(h.onFocusSearch));
  useKeyAction("pos.newBill", run(h.onResetSale ?? h.onFocusSearch));
  useKeyAction("pos.customer", run(h.onFocusCustomer));
  useKeyAction("pos.hold", run(h.onHoldBill));
  useKeyAction("pos.recall", run(h.onListHeldBills));
  useKeyAction("pos.payment", run(h.onOpenPaymentModal));
  useKeyAction("pos.promise", run(h.onOpenPromiseModal));
  useKeyAction("pos.save", run(h.onCompleteSale));
  useKeyAction("pos.taxBreakup", run(h.onOpenTaxBreakup));
  useKeyAction("pos.register", run(h.onOpenRegister));
  useKeyAction("pos.undo", run(h.onUndoCart));
  useKeyAction("pos.undoZ", run(h.onUndoCart));
  useKeyAction("pay.complete", run(h.onCompleteSale));

  // Esc closes POS dialogs. It is not a registry action because every dialog also closes itself.
  const escRef = useRef(h.onEscape);
  useEffect(() => {
    escRef.current = h.onEscape;
  });
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !e.defaultPrevented) escRef.current?.();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
