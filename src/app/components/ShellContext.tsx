"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useSyncExternalStore, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { AllowedStoreItem } from "@/server/domain/stores";
import { KeyboardProvider, useKeyAction, useKeyScope } from "@/lib/keyboard/KeyboardProvider";
import type { ShortcutProfile } from "@/lib/keyboard/registry";

/** The store's keyboard profile (Settings › Control Room › Shortcut preset). */
export function getShortcutProfile(store: AllowedStoreItem | null | undefined): ShortcutProfile {
  const preset = (store as { settings?: { shortcutPreset?: ShortcutProfile } } | null | undefined)?.settings?.shortcutPreset;
  return preset === "marg" ? "marg" : "mediflow";
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}
function getOnlineSnapshot() {
  return navigator.onLine;
}
function getServerSnapshot() {
  return true;
}

const SHELL_PREFS_EVENT = "mediflow:shell-prefs";
export const STORAGE_KEY_TOOLTIPS = "mediflow:tooltips-enabled";

function subscribeShellPrefs(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(SHELL_PREFS_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(SHELL_PREFS_EVENT, callback);
  };
}

function getCollapsedSnapshot() {
  try {
    return localStorage.getItem("mediflow:sidebar-collapsed") === "true";
  } catch {
    return false;
  }
}

function getCollapsedServerSnapshot() {
  return false;
}

function getTooltipsSnapshot() {
  try {
    return localStorage.getItem("mediflow:tooltips-enabled") !== "false";
  } catch {
    return true;
  }
}

function getTooltipsServerSnapshot() {
  return true;
}

interface ShellContextType {
  // Mobile drawer state
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  toggleMobile: () => void;

  // Desktop sidebar collapsed state
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  toggleCollapsed: () => void;

  // Global hover tooltips state
  tooltipsEnabled: boolean;
  setTooltipsEnabled: (enabled: boolean) => void;
  toggleTooltips: () => void;

  // Command palette state
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;

  // Shortcuts cheat sheet modal state
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;

  // Floating counter calculator state (F12 / Alt+F12)
  calculatorOpen: boolean;
  setCalculatorOpen: (open: boolean) => void;
  toggleCalculator: () => void;

  // Notifications popover state
  notificationsOpen: boolean;
  setNotificationsOpen: (open: boolean) => void;

  // Store switcher modal state (Ctrl+Shift+S)
  storeSwitcherOpen: boolean;
  setStoreSwitcherOpen: (open: boolean) => void;

  // Network connection state
  isOnline: boolean;

  // Contextual info
  storeName: string;
  currentStore: AllowedStoreItem | null;
  allowedStores: AllowedStoreItem[];
  userName: string;
  userEmail: string;
  userId?: string;
  tenantId?: string | null;
  /** Permissions of the signed-in user; the sidebar and command palette hide what they may not use. */
  permissions: ReadonlySet<string>;
}

const ShellContext = createContext<ShellContextType | null>(null);

const STORAGE_KEY_COLLAPSED = "mediflow:sidebar-collapsed";

export function ShellProvider({
  children,
  storeName,
  currentStore = null,
  allowedStores = [],
  userName,
  userEmail,
  userId,
  tenantId,
  permissions,
}: {
  children: React.ReactNode;
  storeName: string;
  currentStore?: AllowedStoreItem | null;
  allowedStores?: AllowedStoreItem[];
  userName: string;
  userEmail: string;
  userId?: string;
  tenantId?: string | null;
  permissions: readonly string[];
}) {
  const permissionsKey = permissions.join("\0");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const permissionSet = useMemo(() => new Set(permissions), [permissionsKey]);
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [storeSwitcherOpen, setStoreSwitcherOpen] = useState(false);

  const collapsed = useSyncExternalStore(
    subscribeShellPrefs,
    getCollapsedSnapshot,
    getCollapsedServerSnapshot
  );
  const tooltipsEnabled = useSyncExternalStore(
    subscribeShellPrefs,
    getTooltipsSnapshot,
    getTooltipsServerSnapshot
  );
  const isOnline = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, getServerSnapshot);

  const toggleCalculator = useCallback(() => setCalculatorOpen((o) => !o), []);

  const setTooltipsEnabled = useCallback((val: boolean) => {
    try {
      localStorage.setItem(STORAGE_KEY_TOOLTIPS, String(val));
      window.dispatchEvent(new Event(SHELL_PREFS_EVENT));
    } catch {
      // ignore
    }
  }, []);

  const toggleTooltips = useCallback(() => {
    const next = !getTooltipsSnapshot();
    try {
      localStorage.setItem(STORAGE_KEY_TOOLTIPS, String(next));
      window.dispatchEvent(new Event(SHELL_PREFS_EVENT));
    } catch {
      // ignore
    }
  }, []);
  const setCollapsed = useCallback((val: boolean) => {
    try {
      localStorage.setItem(STORAGE_KEY_COLLAPSED, String(val));
      window.dispatchEvent(new Event(SHELL_PREFS_EVENT));
    } catch {
      // ignore
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    const next = !getCollapsedSnapshot();
    try {
      localStorage.setItem(STORAGE_KEY_COLLAPSED, String(next));
      window.dispatchEvent(new Event(SHELL_PREFS_EVENT));
    } catch {
      // ignore
    }
  }, []);

  const toggleMobile = useCallback(() => setMobileOpen((o) => !o), []);

  // Close mobile drawer and popovers on route change
  const prevPathnameRef = useRef(pathname);
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      setMobileOpen(false);
      setNotificationsOpen(false);
    }
  }, [pathname]);

  // Esc closes shell overlays. Every other shortcut goes through KeyboardProvider
  // (see ShellKeyBindings below and src/lib/keyboard/registry.ts).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setCommandOpen(false);
      setShortcutsOpen(false);
      setCalculatorOpen(false);
      setNotificationsOpen(false);
      setStoreSwitcherOpen(false);
      setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const contextValue = useMemo<ShellContextType>(
    () => ({
      mobileOpen,
      setMobileOpen,
      toggleMobile,
      collapsed,
      setCollapsed,
      toggleCollapsed,
      tooltipsEnabled,
      setTooltipsEnabled,
      toggleTooltips,
      commandOpen,
      setCommandOpen,
      shortcutsOpen,
      setShortcutsOpen,
      calculatorOpen,
      setCalculatorOpen,
      toggleCalculator,
      notificationsOpen,
      setNotificationsOpen,
      storeSwitcherOpen,
      setStoreSwitcherOpen,
      isOnline,
      storeName,
      currentStore,
      allowedStores,
      userName,
      userEmail,
      userId,
      tenantId,
      permissions: permissionSet,
    }),
    [
      mobileOpen,
      toggleMobile,
      collapsed,
      setCollapsed,
      toggleCollapsed,
      tooltipsEnabled,
      setTooltipsEnabled,
      toggleTooltips,
      commandOpen,
      shortcutsOpen,
      calculatorOpen,
      toggleCalculator,
      notificationsOpen,
      storeSwitcherOpen,
      isOnline,
      storeName,
      currentStore,
      allowedStores,
      userName,
      userEmail,
      userId,
      tenantId,
      permissionSet,
    ],
  );

  return (
    <ShellContext.Provider value={contextValue}>
      <KeyboardProvider profile={getShortcutProfile(currentStore)} permissions={permissionSet}>
        <ShellKeyBindings />
        {children}
      </KeyboardProvider>
    </ShellContext.Provider>
  );
}

export function useShell() {
  const context = useContext(ShellContext);
  if (!context) {
    throw new Error("useShell must be used within a ShellProvider");
  }
  return context;
}


/**
 * Global shortcuts (scope "global" in src/lib/keyboard/registry.ts). Screen scopes such as POS or
 * the cash register override these keys while they are mounted.
 */
function ShellKeyBindings() {
  const router = useRouter();
  const pathname = usePathname();
  const {
    currentStore,
    permissions,
    commandOpen,
    shortcutsOpen,
    calculatorOpen,
    storeSwitcherOpen,
    setCommandOpen,
    setShortcutsOpen,
    toggleCalculator,
    setStoreSwitcherOpen,
    toggleCollapsed,
  } = useShell();
  const isWarehouse = currentStore?.kind === "warehouse";

  // An open shell overlay blocks screen keys (only palette / cheat sheet / calculator still work).
  useKeyScope("modal", commandOpen || shortcutsOpen || calculatorOpen || storeSwitcherOpen);

  const go = (href: string) => () => {
    if (pathname === href) return;
    router.push(href);
  };

  useKeyAction("global.pos", () => {
    if (isWarehouse) {
      if (!permissions.has("inventory.view")) return false;
      router.push("/dashboard/inventory/transfers/new");
      return;
    }
    if (!permissions.has("sale.create")) return false;
    if (pathname !== "/dashboard/sales/pos") router.push("/dashboard/sales/pos");
  });
  useKeyAction("global.purchase.new", go("/dashboard/purchases/new"));
  useKeyAction("global.sales", () => {
    if (isWarehouse) return false;
    go("/dashboard/sales")();
  });
  useKeyAction("global.inventory", go("/dashboard/inventory"));
  useKeyAction("global.ledger", go("/dashboard/accounting/ledger"));
  useKeyAction("global.vouchers", go("/dashboard/accounting/vouchers"));
  useKeyAction("global.outstanding", go("/dashboard/accounting/outstanding"));
  useKeyAction("global.pdc", go("/dashboard/accounting/pdc"));
  useKeyAction("global.receipts", go("/dashboard/accounting/receipts"));
  useKeyAction("global.printers", go("/dashboard/settings/printers"));

  useKeyAction("global.palette", () => setCommandOpen(!commandOpen));
  useKeyAction("global.shortcuts", () => setShortcutsOpen(!shortcutsOpen));
  useKeyAction("global.calculator", () => toggleCalculator());
  useKeyAction("global.storeSwitcher", () => setStoreSwitcherOpen(!storeSwitcherOpen));
  useKeyAction("global.sidebar", () => toggleCollapsed());
  useKeyAction("global.refresh", () => router.refresh());

  return null;
}
