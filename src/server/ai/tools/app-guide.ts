import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { can, type AuthCtx } from "@/server/rbac";
import { KEY_ACTIONS, type KeyAction, type ShortcutProfile } from "@/lib/keyboard/registry";
import { parseChord, formatChord } from "@/lib/keyboard/keys";
import { HELP_ARTICLES, type HelpArticle } from "@/server/domain/help/catalog";
import { PALETTE_NAV_ITEMS } from "@/app/components/nav";
import type { MediFlowAiTool } from "../types";

export type AppGuideCategory = "all" | "shortcuts" | "navigation" | "ui-controls" | "guides";

export interface AppUiControlEntry {
  id: string;
  title: string;
  category: string;
  summary: string;
  shortcuts: { mediflow: string[]; marg: string[] };
  uiPath: string;
  whereAvailable: string;
  closeAction?: string;
  keywords: string[];
}

export interface ExtraRouteEntry {
  href: string;
  label: string;
  description: string;
  group: string;
  keywords: string[];
}

export const APP_UI_CONTROLS: AppUiControlEntry[] = [
  {
    id: "ui.calculator",
    title: "Counter Calculator",
    category: "System & Utilities",
    summary:
      "Floating arithmetic calculator for quick counter math, percentages (e.g. 120 * 3 - 10%), and copying results.",
    shortcuts: { mediflow: ["F12", "Alt+F12"], marg: ["F12", "Alt+F12"] },
    uiPath:
      "Click the 'Search or jump to…' search bar in the top header (or press Ctrl+K / ⌘K) to open the Command Palette, then select 'Open Counter Calculator' (or type 'calculator' / 'calc').",
    whereAvailable: "Anywhere in the Dashboard (including while other modals are open)",
    closeAction: "Press Esc or F12 again, or click the × button / backdrop.",
    keywords: [
      "calculator",
      "calc",
      "counter calculator",
      "math",
      "arithmetic",
      "percentage",
      "f12",
      "alt+f12",
    ],
  },
  {
    id: "ui.palette",
    title: "Command Palette (Quick Search & Actions)",
    category: "System & Utilities",
    summary:
      "Instant search across all MediFlow screens, reports, settings, and quick actions (Counter Calculator, Keyboard Shortcuts, Ask MediFlow AI, Sidebar toggle, Help Center). Supports Marg aliases like control room, self format, brk/exp, godown, tally, jv, contra, pdc, challan.",
    shortcuts: { mediflow: ["Ctrl+K / ⌘K"], marg: ["Ctrl+J", "Ctrl+K / ⌘K"] },
    uiPath: "Click the 'Search or jump to…' search bar in the top header bar.",
    whereAvailable: "Anywhere in the Dashboard (including inside modals)",
    closeAction: "Press Esc or click outside the dialog.",
    keywords: [
      "command palette",
      "search",
      "jump",
      "quick actions",
      "ctrl+k",
      "cmd+k",
      "ctrl+j",
      "menu",
      "navigate",
    ],
  },
  {
    id: "ui.shortcuts",
    title: "Keyboard Shortcuts Cheat Sheet",
    category: "System & Utilities",
    summary:
      "Displays all current-screen and global hotkeys, lets you preview MediFlow vs Classic (Marg-style) keymaps, and includes a Print Strip button.",
    shortcuts: { mediflow: ["?", "Ctrl+F1", "Alt+F1"], marg: ["?", "Ctrl+F1", "Alt+F1"] },
    uiPath:
      "Click the '?' (Help) icon button in the top-right header bar, or open Command Palette -> 'Keyboard shortcuts cheat sheet'.",
    whereAvailable: "Anywhere in the Dashboard (including inside modals)",
    closeAction: "Press Esc, click 'Got it', or click ×.",
    keywords: [
      "keyboard",
      "shortcuts",
      "hotkeys",
      "keybinds",
      "cheat sheet",
      "ctrl+f1",
      "alt+f1",
      "help icon",
      "marg keys",
    ],
  },
  {
    id: "ui.ai",
    title: "Ask MediFlow AI Assistant",
    category: "AI & Assistance",
    summary:
      "Interactive AI copilot for live store queries (sales, stock, purchases), drug interactions, POS cart staging, draft POs, GSTR-2B explanations, web search, and in-app guidance.",
    shortcuts: { mediflow: ["Ctrl+J / ⌘J"], marg: ["Ctrl+Shift+J / ⌘⇧J"] },
    uiPath:
      "Click the floating 'Ask MediFlow' pill (draggable anywhere on the screen), or open Command Palette -> 'Ask MediFlow AI Assistant'.",
    whereAvailable: "Anywhere in the Dashboard (requires 'ai.use' permission)",
    closeAction: "Press Esc or click the × button in the assistant header.",
    keywords: [
      "ai",
      "copilot",
      "assistant",
      "ask mediflow",
      "voice",
      "mic",
      "ctrl+j",
      "ctrl+shift+j",
    ],
  },
  {
    id: "ui.storeSwitcher",
    title: "Switch Store / Branch",
    category: "Store & Workspace",
    summary: "Switch active pharmacy retail branch or central warehouse context.",
    shortcuts: { mediflow: ["Ctrl+Shift+S / ⌘⇧S"], marg: ["F1", "Ctrl+Shift+S / ⌘⇧S"] },
    uiPath:
      "Click the active Store / Warehouse card at the top of the left sidebar (just below the MediFlow logo).",
    whereAvailable: "Anywhere in the Dashboard",
    closeAction: "Press Esc or select a store.",
    keywords: ["switch store", "branch", "warehouse", "store switcher", "f1", "ctrl+shift+s"],
  },
  {
    id: "ui.sidebar",
    title: "Collapse / Expand Sidebar (Focus Mode)",
    category: "Workspace Layout",
    summary:
      "Toggle the left navigation sidebar between full labels and compact icon-only mode for more counter workspace.",
    shortcuts: { mediflow: ["Ctrl+B / ⌘B"], marg: ["Ctrl+B / ⌘B"] },
    uiPath:
      "Click the sidebar toggle icon next to the MediFlow logo at the top-left of the sidebar, or open Command Palette -> 'Toggle sidebar collapse'.",
    whereAvailable: "Anywhere on Desktop Dashboard",
    keywords: ["sidebar", "collapse", "expand", "focus mode", "menu", "ctrl+b"],
  },
  {
    id: "ui.notifications",
    title: "Notification Bell (Live Store Alerts)",
    category: "Alerts & Monitoring",
    summary:
      "Shows live alerts for medicines at/below Min Alert Qty, near-expiry batches, Customer Udhaar dues, PDC cheques due within 3 days, offline sync conflicts, and Promise Orders back in stock.",
    shortcuts: { mediflow: [], marg: [] },
    uiPath: "Click the Bell icon in the top-right header bar (between the '?' icon and 'New bill').",
    whereAvailable: "Top Header Bar across Dashboard",
    keywords: ["notification", "bell", "alerts", "low stock alert", "min alert qty", "expiry alert"],
  },
  {
    id: "ui.newBill",
    title: "New POS Bill (Retail Counter Terminal)",
    category: "Billing & POS",
    summary:
      "Opens the high-speed POS counter billing terminal for barcode/GS1 QR scanning, FEFO batch picking, hold/recall, split tender, Dynamic UPI QR, and thermal/A4 printing.",
    shortcuts: { mediflow: ["F2", "Alt+N", "Alt+A"], marg: ["F2", "Alt+N", "Alt+A"] },
    uiPath:
      "Click the primary 'New bill' button in the top-right header bar, or click 'New bill' in the left sidebar (warehouse stores show 'Transfer stock' instead).",
    whereAvailable: "Anywhere in Retail Stores",
    keywords: ["new bill", "pos", "counter", "billing", "sale", "f2", "alt+n", "checkout", "invoice"],
  },
  {
    id: "ui.posPayment",
    title: "POS Payment Modal & Dynamic UPI QR",
    category: "Billing & POS",
    summary:
      "Split payment across Cash, UPI, Card, Loyalty Points, or Credit (Udhaar), and toggle a Dynamic UPI QR code for the exact payable amount.",
    shortcuts: {
      mediflow: ["F8 (open payment)", "U or Alt+U (UPI QR)", "F10 / Ctrl+Enter (complete)"],
      marg: ["F8 (open payment)", "U or Alt+U (UPI QR)", "Ctrl+Enter / Ctrl+W / End (complete)"],
    },
    uiPath:
      "On POS (/dashboard/sales/pos), press F8 or click Payment / Checkout, then press U or click the UPI QR button inside the payment dialog.",
    whereAvailable: "POS Counter (/dashboard/sales/pos)",
    keywords: ["payment", "split tender", "upi", "qr", "card", "cash", "credit", "udhaar", "f8", "f10"],
  },
  {
    id: "ui.controlRoomPrefs",
    title: "Shortcut Preset (MediFlow vs Classic/Marg) & Feature Tooltips",
    category: "Settings & Preferences",
    summary:
      "Switch the store between MediFlow default shortcuts and Classic (Marg-style) shortcuts, or toggle global hover Feature Tooltips.",
    shortcuts: { mediflow: [], marg: [] },
    uiPath:
      "Go to Settings (/dashboard/settings) -> Control Room (/dashboard/settings/control-room) for 'Shortcut preset', or Settings -> 'Feature Tooltips' toggle.",
    whereAvailable: "Settings > Control Room & Settings",
    keywords: ["marg", "classic", "shortcut preset", "keybind preset", "tooltips", "control room", "settings"],
  },
  {
    id: "ui.tdsCalculator",
    title: "Income Tax TDS Deduction Calculator",
    category: "GST & Tax",
    summary:
      "Computes TDS deductions under sections 194Q, 194H, 194C, and 194J (automatically applying the higher non-PAN TDS rate when 'Has PAN' is unchecked).",
    shortcuts: { mediflow: [], marg: [] },
    uiPath: "Go to GST & Tax > Composition & TDS (/dashboard/gst/ims-and-tax) in the left sidebar.",
    whereAvailable: "GST & Tax > Composition & TDS",
    keywords: ["tds", "tds calculator", "194q", "194h", "194c", "194j", "pan", "tax calculator"],
  },
  {
    id: "ui.userManual",
    title: "Help Center & Printable User Manual",
    category: "Help & Documentation",
    summary:
      "Browse step-by-step SOP task guides in Help Center or open and print the complete multi-chapter User Manual.",
    shortcuts: { mediflow: [], marg: [] },
    uiPath:
      "Click 'Help Center' in the left sidebar (/dashboard/help), or open Command Palette -> 'Help Center & SOP Task Guides'. Click 'Complete User Manual' (/dashboard/help/manual) for the printable manual.",
    whereAvailable: "Left Sidebar > Help Center",
    keywords: ["help", "manual", "user manual", "sop", "guide", "documentation", "print manual"],
  },
];

export const EXTRA_APP_ROUTES: ExtraRouteEntry[] = [
  {
    href: "/dashboard/help/manual",
    label: "Complete Printable User Manual",
    description: "Full multi-chapter pharmacy operations user manual with print button",
    group: "help",
    keywords: ["manual", "user manual", "handbook", "print", "sop", "guide"],
  },
  {
    href: "/dashboard/settings/control-room",
    label: "Settings › Control Room",
    description: "Store policies: below-cost guard, DPCO MRP guard, negative stock, shortcut preset (MediFlow/Marg), bill language",
    group: "settings",
    keywords: ["control room", "policies", "dpco", "below cost", "negative stock", "shortcut preset", "marg", "language"],
  },
  {
    href: "/dashboard/settings/email",
    label: "Settings › Email & SMTP",
    description: "Configure custom SMTP, test email, Daily Owner Digest, auto-email receipts, and delivery logs",
    group: "settings",
    keywords: ["email", "smtp", "digest", "pdf invoice", "delivery logs", "mail"],
  },
  {
    href: "/dashboard/settings/profile",
    label: "Settings › My Profile & Security",
    description: "Update profile name, change password, verify email, or link Google account",
    group: "settings",
    keywords: ["profile", "password", "google", "verify email", "account"],
  },
  {
    href: "/dashboard/settings/gst",
    label: "Settings › GST & Tax Config",
    description: "Configure store GSTIN, state code, composition scheme, and tax preferences",
    group: "settings",
    keywords: ["gst", "gstin", "state code", "composition", "tax settings"],
  },
  {
    href: "/dashboard/settings/loyalty",
    label: "Settings › Loyalty Program",
    description: "Configure customer loyalty earn rate, point redemption value, and minimum bill threshold",
    group: "settings",
    keywords: ["loyalty", "points", "rewards", "redeem"],
  },
  {
    href: "/dashboard/settings/medical-reps",
    label: "Settings › Medical Reps (MR)",
    description: "Manage medical representatives and doctor referral commission rates",
    group: "settings",
    keywords: ["medical rep", "mr", "commission", "referral"],
  },
  {
    href: "/dashboard/settings/schemes",
    label: "Settings › Trade Schemes",
    description: "Manage distributor & retail free-quantity / discount trade schemes",
    group: "settings",
    keywords: ["schemes", "free qty", "trade scheme", "discount"],
  },
  {
    href: "/dashboard/settings/sms",
    label: "Settings › SMS Settings",
    description: "Configure SMS gateway templates and transactional SMS alerts",
    group: "settings",
    keywords: ["sms", "text message", "templates"],
  },
  {
    href: "/dashboard/settings/whatsapp",
    label: "Settings › WhatsApp Settings",
    description: "Configure WhatsApp Cloud API or Desktop sharing for bills, reminders, and udhaar alerts",
    group: "settings",
    keywords: ["whatsapp", "meta", "cloud api", "receipt", "templates"],
  },
  {
    href: "/dashboard/settings/api-keys",
    label: "Settings › API Keys",
    description: "Manage external integration API keys for inbound order APIs",
    group: "settings",
    keywords: ["api", "keys", "webhook", "orders"],
  },
  {
    href: "/dashboard/settings/privacy",
    label: "Settings › Privacy & DPDP",
    description: "Patient consent, data export, and DPDP privacy settings",
    group: "settings",
    keywords: ["privacy", "dpdp", "consent", "gdpr"],
  },
  {
    href: "/dashboard/sales/promise-orders",
    label: "Sales › Promise Orders",
    description: "Track customer shortage/backorder requests and notify via WhatsApp when stock arrives",
    group: "operations",
    keywords: ["promise order", "shortage", "backorder", "out of stock"],
  },
  {
    href: "/dashboard/reports/expiry",
    label: "Reports › Expiry Report",
    description: "View batches expiring soon and near-expiry stock exposure",
    group: "reports",
    keywords: ["expiry", "expiring", "near expiry", "batches"],
  },
  {
    href: "/dashboard/reports/expiry-redistribution",
    label: "Reports › Expiry Redistribution",
    description: "Identify slow-moving near-expiry batches to transfer to higher-velocity branches",
    group: "reports",
    keywords: ["expiry redistribution", "transfer", "slow moving", "branch"],
  },
];

const STOP_WORDS = new Set([
  "how",
  "to",
  "do",
  "i",
  "we",
  "you",
  "can",
  "the",
  "a",
  "an",
  "in",
  "on",
  "of",
  "for",
  "is",
  "are",
  "what",
  "where",
  "which",
  "when",
  "why",
  "open",
  "use",
  "using",
  "find",
  "get",
  "show",
  "mediflow",
  "app",
  "does",
  "work",
  "button",
  "keybind",
  "key",
  "shortcut",
  "press",
  "click",
  "option",
  "feature",
  "please",
  "tell",
  "me",
  "help",
  "guide",
]);

function tokenizeQuery(query: string): string[] {
  const cleaned = query
    .toLowerCase()
    .replace(/[^a-z0-9+\-_/\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const meaningful = cleaned.filter((t) => !STOP_WORDS.has(t));
  // If every word was a stop word (e.g. "where is shortcuts"), fall back to all non-trivial tokens
  return meaningful.length > 0 ? meaningful : cleaned.filter((t) => t.length >= 2);
}

function scoreText(haystack: string, fullQuery: string, tokens: string[], weight = 1): number {
  const hay = haystack.toLowerCase();
  let score = 0;
  if (fullQuery && hay.includes(fullQuery)) {
    score += 10 * weight;
  }
  for (const tok of tokens) {
    if (hay.includes(tok)) {
      score += 3 * weight;
    }
  }
  return score;
}

function formatChordLabel(raw: string): string {
  try {
    const parsed = parseChord(raw);
    const std = formatChord(parsed, false);
    if (parsed.mod) {
      const mac = formatChord(parsed, true);
      return `${std} / ${mac}`;
    }
    return std;
  } catch {
    return raw;
  }
}

function formatActionKeys(action: KeyAction) {
  return {
    mediflow: action.keys.mediflow.map(formatChordLabel),
    marg: action.keys.marg.map(formatChordLabel),
  };
}

export interface SearchAppKnowledgeOptions {
  query: string;
  category?: AppGuideCategory;
  shortcutProfile?: ShortcutProfile;
  permissions?: ReadonlySet<string>;
}

export function searchAppKnowledge({
  query,
  category = "all",
  shortcutProfile = "mediflow",
  permissions,
}: SearchAppKnowledgeOptions) {
  const fullQuery = query.toLowerCase().trim();
  const tokens = tokenizeQuery(query);
  const canUse = (perm?: string) => !perm || !permissions || permissions.has(perm as never);

  const uiControls =
    category === "all" || category === "ui-controls" || category === "shortcuts"
      ? APP_UI_CONTROLS.map((ctrl) => {
          const score =
            scoreText(ctrl.title, fullQuery, tokens, 3) +
            scoreText(ctrl.keywords.join(" "), fullQuery, tokens, 2.5) +
            scoreText(`${ctrl.summary} ${ctrl.uiPath}`, fullQuery, tokens, 1);
          return { ctrl, score };
        })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 6)
          .map(({ ctrl }) => ({
            title: ctrl.title,
            category: ctrl.category,
            summary: ctrl.summary,
            activeShortcut: ctrl.shortcuts[shortcutProfile],
            allShortcuts: ctrl.shortcuts,
            uiPath: ctrl.uiPath,
            whereAvailable: ctrl.whereAvailable,
            closeAction: ctrl.closeAction,
          }))
      : [];

  const shortcuts =
    category === "all" || category === "shortcuts"
      ? KEY_ACTIONS.map((action) => {
          const formatted = formatActionKeys(action);
          const hay = `${action.id} ${action.label} ${action.group} ${action.scope} ${formatted.mediflow.join(" ")} ${formatted.marg.join(" ")}`;
          const score =
            scoreText(action.label, fullQuery, tokens, 3) +
            scoreText(`${action.group} ${action.scope} ${action.id}`, fullQuery, tokens, 1.5) +
            scoreText(hay, fullQuery, tokens, 1);
          return { action, formatted, score };
        })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 12)
          .map(({ action, formatted }) => ({
            id: action.id,
            label: action.label,
            group: action.group,
            scope: action.scope,
            activeKeys: formatted[shortcutProfile],
            mediflowKeys: formatted.mediflow,
            margClassicKeys: formatted.marg,
            allowedForCurrentUser: canUse(action.permission),
            requiredPermission: action.permission ?? null,
          }))
      : [];

  const navCandidates = [
    ...PALETTE_NAV_ITEMS.map((item) => ({
      href: item.href,
      label: item.label,
      description: item.description ?? "",
      group: item.group,
      shortcut: item.shortcut ?? null,
      permission: item.permission as string | undefined,
      keywords: "",
    })),
    ...EXTRA_APP_ROUTES.map((r) => ({
      href: r.href,
      label: r.label,
      description: r.description,
      group: r.group,
      shortcut: null as string | null,
      permission: undefined as string | undefined,
      keywords: r.keywords.join(" "),
    })),
  ];

  const navigation =
    category === "all" || category === "navigation"
      ? navCandidates
          .map((item) => {
            const score =
              scoreText(item.label, fullQuery, tokens, 3) +
              scoreText(item.keywords, fullQuery, tokens, 2.5) +
              scoreText(`${item.description} ${item.href} ${item.group}`, fullQuery, tokens, 1);
            return { item, score };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 8)
          .map(({ item }) => ({
            label: item.label,
            route: item.href,
            description: item.description,
            section: item.group,
            shortcut: item.shortcut,
            allowedForCurrentUser: canUse(item.permission),
            requiredPermission: item.permission ?? null,
          }))
      : [];

  const guides =
    category === "all" || category === "guides"
      ? HELP_ARTICLES.map((article: HelpArticle) => {
          const stepsText = article.steps
            .map((s) => `${s.title} ${s.content} ${s.shortcutKey ?? ""} ${s.tip ?? ""} ${s.callout ?? ""}`)
            .join(" ");
          const faqsText = article.faqs.map((f) => `${f.q} ${f.a}`).join(" ");
          const score =
            scoreText(article.title, fullQuery, tokens, 3) +
            scoreText(article.keywords.join(" "), fullQuery, tokens, 2.5) +
            scoreText(article.summary, fullQuery, tokens, 1.5) +
            scoreText(`${stepsText} ${faqsText}`, fullQuery, tokens, 0.8);
          return { article, score };
        })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
          .map(({ article }) => ({
            slug: article.slug,
            title: article.title,
            summary: article.summary,
            category: article.category,
            targetRole: article.targetRole,
            actionRoute: article.actionRoute ?? null,
            actionLabel: article.actionLabel ?? null,
            helpUrl: `/dashboard/help/${article.slug}`,
            steps: article.steps.map((s) => ({
              title: s.title,
              content: s.content,
              shortcutKey: s.shortcutKey ?? null,
              tip: s.tip ?? null,
            })),
            faqs: article.faqs,
          }))
      : [];

  return {
    query: query.trim(),
    activeShortcutProfile: shortcutProfile,
    uiControls,
    shortcuts,
    navigation,
    guides,
    helpCenterRoute: "/dashboard/help",
    userManualRoute: "/dashboard/help/manual",
  };
}

async function resolveStoreShortcutProfile(ctx: AuthCtx): Promise<ShortcutProfile> {
  if (!ctx.storeId) return "mediflow";
  try {
    const [store] = await db
      .select({ settings: schema.stores.settings })
      .from(schema.stores)
      .where(eq(schema.stores.id, ctx.storeId))
      .limit(1);
    const preset = (store?.settings as { shortcutPreset?: unknown } | null | undefined)?.shortcutPreset;
    return preset === "marg" ? "marg" : "mediflow";
  } catch {
    return "mediflow";
  }
}

export const appGuideTool: MediFlowAiTool<{
  query: string;
  category?: AppGuideCategory;
}> = {
  name: "search_app_guide",
  description:
    "Search MediFlow's built-in app knowledge base (UI buttons & controls, keyboard shortcuts for both MediFlow & Classic/Marg presets, dashboard navigation routes, and step-by-step SOP Help guides). ALWAYS call this tool whenever the user asks how to open a feature, what keybind or button to press, where a screen/setting is located, or how to perform any workflow in MediFlow.",
  permission: "ai.use",
  isWriteAction: false,
  inputSchema: z.object({
    query: z
      .string()
      .min(1)
      .describe(
        "Topic, feature, button, screen, or shortcut to look up (e.g., 'calculator', 'keyboard shortcuts', 'hold bill', 'GSTR-2B', 'command palette', 'offline mode')"
      ),
    category: z
      .enum(["all", "shortcuts", "navigation", "ui-controls", "guides"])
      .optional()
      .describe("Optional filter for results (defaults to 'all')"),
  }),
  execute: async (ctx, { query, category = "all" }) => {
    const shortcutProfile = await resolveStoreShortcutProfile(ctx);
    return searchAppKnowledge({
      query,
      category,
      shortcutProfile,
      permissions: ctx.permissions,
    });
  },
};
