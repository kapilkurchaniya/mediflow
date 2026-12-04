/**
 * The single source of truth for every keyboard shortcut in MediFlow.
 *
 * Each action is declared once. The dispatcher (dispatcher.ts) decides which action a key press
 * triggers, and the cheat sheet, F-key bar, command palette and help text are all generated from
 * this list, so on-screen key hints cannot drift away from what the keys actually do.
 *
 * Adding a shortcut:
 *   1. Add an entry here (scope + keys per profile).
 *   2. In the screen, call `useKeyScope(scope)` once and `useKeyAction(id, handler)`.
 */

export type ShortcutProfile = "mediflow" | "marg";

export type ShortcutScope =
  | "global"
  | "list"
  | "pos"
  | "register"
  | "vouchers"
  | "grn"
  | "inventory"
  | "ledger"
  | "sales-list"
  | "sale-detail"
  | "sale-return"
  | "pos-payment"
  | "modal";

/**
 * Higher rank wins. Modal scopes also block every screen and global key that is not marked
 * `allowInModal`. Screen scopes beat the shared list/report scope, which beats global.
 */
export const SCOPE_RANK: Record<ShortcutScope, number> = {
  modal: 100,
  "pos-payment": 100,
  pos: 50,
  register: 50,
  vouchers: 50,
  grn: 50,
  inventory: 50,
  ledger: 50,
  "sales-list": 50,
  "sale-detail": 50,
  "sale-return": 50,
  list: 30,
  global: 0,
};

export const MODAL_SCOPES: ReadonlySet<ShortcutScope> = new Set(["modal", "pos-payment"]);

export interface KeyAction {
  id: string;
  scope: ShortcutScope;
  label: string;
  /** Cheat-sheet section. */
  group: string;
  /** Chord strings per profile (see keys.ts). An empty array means unbound in that profile. */
  keys: { mediflow: string[]; marg: string[] };
  /**
   * Whether the key fires while a text field has focus. Default: yes for chords with Ctrl/Alt/Cmd
   * and for F-keys, no for plain keys such as "/", "End" or "U".
   */
  inInput?: boolean;
  /** Fires even when a modal scope is active (only meaningful for global actions). */
  allowInModal?: boolean;
  /** The user must hold this permission, otherwise the key does nothing. */
  permission?: string;
  /** Show on the LiveKeybar for its scope. */
  hint?: boolean;
  /**
   * Documented here but handled by a component's own onKeyDown (arrow keys in the cart, `*` in
   * search results…). Shown in the cheat sheet, never dispatched.
   */
  displayOnly?: boolean;
}

const both = (...k: string[]) => ({ mediflow: k, marg: k });

const G_NAV = "Go to";
const G_SYS = "System & utilities";
const G_POS = "Counter billing";
const G_CART = "Cart & search";
const G_PAY = "Payment";
const G_REG = "Cash register";
const G_VCH = "Vouchers";
const G_LIST = "Lists & reports";
const G_SALE = "Bill";
const G_GRN = "Purchase entry";
const G_INV = "Item master";
const G_SALES = "Sales & invoices";

export const KEY_ACTIONS: KeyAction[] = [
  // ── Global: navigation (Marg rule: Alt + letter opens a document from anywhere) ──
  { id: "global.pos", scope: "global", group: G_NAV, label: "New sale bill (POS)", keys: both("Alt+N", "Alt+A", "F2") },
  { id: "global.purchase.new", scope: "global", group: G_NAV, label: "New purchase (GRN)", keys: both("Alt+P"), permission: "purchase.create" },
  { id: "global.sales", scope: "global", group: G_NAV, label: "Sales register (modify bill)", keys: both("Alt+M"), permission: "sale.view" },
  { id: "global.inventory", scope: "global", group: G_NAV, label: "Item master", keys: both("Alt+I", "Ctrl+I"), permission: "medicine.view" },
  { id: "global.ledger", scope: "global", group: G_NAV, label: "All ledgers", keys: both("Alt+L", "Ctrl+L"), permission: "accounting.view" },
  { id: "global.vouchers", scope: "global", group: G_NAV, label: "Voucher entry", keys: both("Alt+V"), permission: "accounting.post" },
  { id: "global.outstanding", scope: "global", group: G_NAV, label: "Outstanding (receivables)", keys: both("Alt+O"), permission: "accounting.view" },
  { id: "global.pdc", scope: "global", group: G_NAV, label: "Post-dated cheques (PDC)", keys: both("Alt+Q"), permission: "accounting.view" },
  { id: "global.receipts", scope: "global", group: G_NAV, label: "Receipts (cash / cheque)", keys: both("Alt+U"), permission: "accounting.post" },
  { id: "global.printers", scope: "global", group: G_NAV, label: "Printer setup", keys: both("Ctrl+F11"), permission: "settings.manage" },

  // ── Global: system ──
  { id: "global.palette", scope: "global", group: G_SYS, label: "Command palette (search anything)", keys: { mediflow: ["Mod+K"], marg: ["Ctrl+J", "Mod+K"] }, allowInModal: true },
  { id: "global.ai", scope: "global", group: G_SYS, label: "MediFlow AI assistant", keys: { mediflow: ["Mod+J"], marg: ["Mod+Shift+J"] } },
  { id: "global.shortcuts", scope: "global", group: G_SYS, label: "Keyboard shortcuts (this sheet)", keys: both("?", "Ctrl+F1", "Alt+F1"), allowInModal: true },
  { id: "global.calculator", scope: "global", group: G_SYS, label: "Counter calculator", keys: both("F12", "Alt+F12"), allowInModal: true },
  { id: "global.storeSwitcher", scope: "global", group: G_SYS, label: "Switch store / branch", keys: { mediflow: ["Mod+Shift+S"], marg: ["F1", "Mod+Shift+S"] } },
  { id: "global.sidebar", scope: "global", group: G_SYS, label: "Collapse / expand sidebar", keys: both("Mod+B") },
  { id: "global.refresh", scope: "global", group: G_SYS, label: "Refresh data on this screen", keys: both("Mod+S") },
  { id: "global.escape", scope: "global", group: G_SYS, label: "Close dialog / go back", keys: both("Esc"), displayOnly: true },

  // ── POS: bill-level keys ──
  { id: "pos.search", scope: "pos", group: G_POS, label: "Medicine search", keys: both("F3", "Insert", "/"), hint: true },
  { id: "pos.newBill", scope: "pos", group: G_POS, label: "New bill", keys: both("F2"), hint: true },
  { id: "pos.customer", scope: "pos", group: G_POS, label: "Customer / party", keys: both("F5"), hint: true },
  { id: "pos.hold", scope: "pos", group: G_POS, label: "Park (hold) bill", keys: both("F6"), hint: true },
  { id: "pos.recall", scope: "pos", group: G_POS, label: "Recall parked bills", keys: both("F7"), hint: true },
  { id: "pos.payment", scope: "pos", group: G_POS, label: "Payment / split tender", keys: both("F8"), hint: true },
  { id: "pos.promise", scope: "pos", group: G_POS, label: "Promise order (shortage)", keys: both("F9", "Ctrl+Home") },
  { id: "pos.save", scope: "pos", group: G_POS, label: "Save & complete bill", keys: { mediflow: ["F10", "End", "Mod+Enter"], marg: ["End", "Mod+Enter", "Ctrl+W"] }, hint: true },
  { id: "pos.taxBreakup", scope: "pos", group: G_POS, label: "Tax (GST) breakup", keys: { mediflow: ["Alt+T"], marg: ["F10", "Alt+T"] }, hint: true },
  { id: "pos.register", scope: "pos", group: G_POS, label: "Cash register (shift)", keys: { mediflow: ["F4", "Shift+F4"], marg: ["Shift+F4"] } },
  { id: "pos.undo", scope: "pos", group: G_POS, label: "Undo last cart change", keys: both("Alt+Backspace") },
  { id: "pos.undoZ", scope: "pos", group: G_POS, label: "Undo last cart change (outside text fields)", keys: both("Mod+Z"), inInput: false },

  // ── POS: handled inside the search box and cart (documented only) ──
  { id: "pos.search.move", scope: "pos", group: G_CART, label: "Move through search results", keys: both("Up", "Down"), displayOnly: true },
  { id: "pos.search.add", scope: "pos", group: G_CART, label: "Add highlighted batch", keys: both("Enter"), displayOnly: true },
  { id: "pos.search.substitutes", scope: "pos", group: G_CART, label: "Substitutes (same salt) for highlighted item", keys: both("F7"), displayOnly: true },
  { id: "pos.search.promise", scope: "pos", group: G_CART, label: "Promise order for item in results", keys: both("*"), displayOnly: true },
  { id: "pos.cart.rows", scope: "pos", group: G_CART, label: "Move between cart rows", keys: both("Up", "Down"), displayOnly: true },
  { id: "pos.cart.qty", scope: "pos", group: G_CART, label: "Quantity +1 / −1", keys: both("+", "-"), displayOnly: true },
  { id: "pos.cart.remove", scope: "pos", group: G_CART, label: "Remove highlighted line", keys: both("Del"), displayOnly: true },
  { id: "pos.cart.next", scope: "pos", group: G_CART, label: "Next field (pack → loose → search)", keys: both("Enter"), displayOnly: true },

  // ── POS payment dialog (modal) ──
  { id: "pay.complete", scope: "pos-payment", group: G_PAY, label: "Complete sale", keys: { mediflow: ["F10", "Mod+Enter"], marg: ["Mod+Enter", "Ctrl+W", "End"] } },
  { id: "pay.upiQr", scope: "pos-payment", group: G_PAY, label: "Show / hide UPI QR", keys: both("U", "Alt+U") },

  // ── Cash register ──
  { id: "register.open", scope: "register", group: G_REG, label: "Open shift", keys: both("F4"), inInput: false, hint: true },
  { id: "register.close", scope: "register", group: G_REG, label: "Close shift (Z-report)", keys: both("F8"), inInput: false, hint: true },
  { id: "register.xReport", scope: "register", group: G_REG, label: "Print X-report", keys: both("Alt+P", "Ctrl+P"), inInput: false, hint: true },

  // ── Vouchers (Marg's voucher-type keys) ──
  { id: "vch.journal", scope: "vouchers", group: G_VCH, label: "Journal", keys: both("F4"), hint: true },
  { id: "vch.debit", scope: "vouchers", group: G_VCH, label: "Debit note", keys: both("F5"), hint: true },
  { id: "vch.credit", scope: "vouchers", group: G_VCH, label: "Credit note", keys: both("F6"), hint: true },
  { id: "vch.contra", scope: "vouchers", group: G_VCH, label: "Contra", keys: both("F7"), hint: true },

  // ── Every list / report screen (Marg's report grammar) ──
  { id: "list.dateRange", scope: "list", group: G_LIST, label: "Date range", keys: both("F2") },
  { id: "list.export", scope: "list", group: G_LIST, label: "Export (or print) this list", keys: both("Alt+P", "Ctrl+Y") },
  { id: "list.filter", scope: "list", group: G_LIST, label: "Filter / search this list", keys: both("F10") },

  // ── Purchase entry (GRN) ──
  { id: "grn.addLine", scope: "grn", group: G_GRN, label: "Add line", keys: both("F2"), hint: true },
  { id: "grn.import", scope: "grn", group: G_GRN, label: "Import distributor bill (CSV / PDF / photo)", keys: both("Ctrl+O"), hint: true },
  { id: "grn.save", scope: "grn", group: G_GRN, label: "Post purchase", keys: { mediflow: ["Mod+Enter", "End"], marg: ["End", "Mod+Enter", "Ctrl+W"] }, hint: true },
  { id: "grn.nextField", scope: "grn", group: G_GRN, label: "Next field (last field adds a line)", keys: both("Enter"), displayOnly: true },

  // ── Sales & invoices list ──
  { id: "sales.down", scope: "sales-list", group: G_SALES, label: "Next bill", keys: both("Down"), inInput: false },
  { id: "sales.up", scope: "sales-list", group: G_SALES, label: "Previous bill", keys: both("Up"), inInput: false },
  { id: "sales.open", scope: "sales-list", group: G_SALES, label: "Open selected bill", keys: both("Enter"), displayOnly: true },
  { id: "sales.print", scope: "sales-list", group: G_SALES, label: "Reprint selected bill", keys: both("F10") },

  // ── Item master ──
  { id: "inv.new", scope: "inventory", group: G_INV, label: "New item", keys: both("F2"), permission: "medicine.manage" },
  { id: "inv.batches", scope: "inventory", group: G_INV, label: "Batches & stock", keys: both("F4") },
  { id: "inv.stocktake", scope: "inventory", group: G_INV, label: "New stock count (stocktake)", keys: both("Insert"), permission: "inventory.adjust" },

  // ── Sale detail and return ──
  { id: "sale.cancel", scope: "sale-detail", group: G_SALE, label: "Cancel bill (same day)", keys: both("Alt+C") },
  { id: "sale.return", scope: "sale-detail", group: G_SALE, label: "Sale return", keys: both("Alt+R") },
  { id: "return.save", scope: "sale-return", group: G_SALE, label: "Save return", keys: both("Alt+S", "Mod+Enter") },
];

/** Profile-specific chord strings of an action. */
export function keysFor(action: KeyAction, profile: ShortcutProfile): string[] {
  return action.keys[profile];
}

export function findAction(id: string, registry: readonly KeyAction[] = KEY_ACTIONS): KeyAction | undefined {
  return registry.find((a) => a.id === id);
}

/** Exported for the cheat sheet / keybar: groups used, in declaration order. */
export function groupsInOrder(actions: readonly KeyAction[]): string[] {
  const seen: string[] = [];
  for (const a of actions) if (!seen.includes(a.group)) seen.push(a.group);
  return seen;
}
