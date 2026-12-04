import { describe, expect, it } from "vitest";
import {
  KEY_ACTIONS,
  findConflicts,
  formatChord,
  isTypingTarget,
  matchChord,
  parseChord,
  resolveAction,
  resolveCandidates,
  type ActiveScope,
  type KeyChord,
  type KeyEventLike,
  type ResolveContext,
  type ShortcutProfile,
  type ShortcutScope,
} from "@/lib/keyboard/keymap-registry";
import { HELP_ARTICLES } from "@/server/domain/help/catalog";
import { summarizeGstByRate } from "@/app/dashboard/sales/pos/_state/taxBreakup";

const ALL_PERMS = new Set([
  "sale.create", "sale.view", "purchase.create", "medicine.view", "accounting.view",
  "accounting.post", "settings.manage", "cost.view", "ai.use", "medicine.manage", "inventory.adjust",
]);

function scopes(...s: ShortcutScope[]): ActiveScope[] {
  return s.map((scope, i) => ({ scope, order: i + 1 }));
}

function ctx(over: Partial<ResolveContext> = {}): ResolveContext {
  return { activeScopes: [], profile: "mediflow", permissions: ALL_PERMS, typing: false, ...over };
}

function ev(key: string, code: string, mods: Partial<KeyEventLike> = {}): KeyEventLike {
  return { key, code, ...mods };
}

describe("keys: parse / match / format", () => {
  it("matches Alt+P on the physical key even when macOS Option types π", () => {
    expect(matchChord(ev("π", "KeyP", { altKey: true }), parseChord("Alt+P"))).toBe(true);
  });

  it("Mod accepts Ctrl or Cmd but not both, and Ctrl means physical Ctrl only", () => {
    const mod = parseChord("Mod+K");
    expect(matchChord(ev("k", "KeyK", { ctrlKey: true }), mod)).toBe(true);
    expect(matchChord(ev("k", "KeyK", { metaKey: true }), mod)).toBe(true);
    expect(matchChord(ev("k", "KeyK", { metaKey: true, ctrlKey: true }), mod)).toBe(false);
    expect(matchChord(ev("w", "KeyW", { metaKey: true }), parseChord("Ctrl+W"))).toBe(false);
  });

  it("rejects extra modifiers", () => {
    expect(matchChord(ev("k", "KeyK", { ctrlKey: true, shiftKey: true }), parseChord("Mod+K"))).toBe(false);
    expect(matchChord(ev("F10", "F10", { altKey: true }), parseChord("F10"))).toBe(false);
  });

  it("matches symbols by typed character and ignores Shift for them", () => {
    expect(matchChord(ev("?", "Slash", { shiftKey: true }), parseChord("?"))).toBe(true);
    expect(matchChord(ev("/", "Slash"), parseChord("/"))).toBe(true);
    expect(matchChord(ev("?", "Slash", { shiftKey: true }), parseChord("/"))).toBe(false);
  });

  it("falls back to `key` when a synthetic event has no code", () => {
    expect(matchChord({ key: "p", altKey: true }, parseChord("Alt+P"))).toBe(true);
  });

  it("formats per platform", () => {
    expect(formatChord(parseChord("Mod+Shift+S"))).toBe("Ctrl+Shift+S");
    expect(formatChord(parseChord("Mod+Shift+S"), true)).toBe("⇧⌘S");
    expect(formatChord(parseChord("Alt+P"), true)).toBe("⌥P");
    expect(formatChord(parseChord("Esc"))).toBe("Esc");
  });

  it("throws on unknown keys so registry typos fail", () => {
    expect(() => parseChord("Ctrl+Banana")).toThrow();
    expect(() => parseChord("Hyper+K")).toThrow();
  });

  it("detects typing targets", () => {
    expect(isTypingTarget({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(isTypingTarget({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(isTypingTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe("dispatcher: scope priority", () => {
  const F2 = ev("F2", "F2");
  const altP = ev("p", "KeyP", { altKey: true });

  it("F2 opens POS from anywhere but means New bill inside POS", () => {
    expect(resolveAction(F2, ctx())?.id).toBe("global.pos");
    expect(resolveAction(F2, ctx({ activeScopes: scopes("pos") }))?.id).toBe("pos.newBill");
  });

  it("Alt+P on the cash register prints the X-report instead of opening a purchase", () => {
    expect(resolveAction(altP, ctx())?.id).toBe("global.purchase.new");
    expect(resolveAction(altP, ctx({ activeScopes: scopes("register") }))?.id).toBe("register.xReport");
  });

  it("a modal blocks screen keys but lets the calculator, palette and cheat sheet through", () => {
    const c = ctx({ activeScopes: scopes("pos", "modal") });
    expect(resolveAction(ev("F6", "F6"), c)).toBeNull();
    expect(resolveAction(F2, c)).toBeNull();
    expect(resolveAction(ev("F12", "F12"), c)?.id).toBe("global.calculator");
    expect(resolveAction(ev("k", "KeyK", { ctrlKey: true }), c)?.id).toBe("global.palette");
  });

  it("the payment dialog completes the sale on F10 (MediFlow) and toggles QR on U", () => {
    const c = ctx({ activeScopes: scopes("pos", "pos-payment") });
    expect(resolveAction(ev("F10", "F10"), c)?.id).toBe("pay.complete");
    expect(resolveAction(ev("u", "KeyU"), c)?.id).toBe("pay.upiQr");
    expect(resolveAction(ev("F6", "F6"), c)).toBeNull();
  });

  it("a newer modal wins over an older one of the same rank", () => {
    const c = ctx({ activeScopes: scopes("pos", "pos-payment", "modal") });
    expect(resolveAction(ev("F10", "F10"), c)).toBeNull();
  });
});

describe("dispatcher: profiles", () => {
  const F10 = ev("F10", "F10");
  const pos = scopes("pos");

  it("F10 saves in MediFlow but only shows the tax breakup in Marg Classic", () => {
    expect(resolveAction(F10, ctx({ activeScopes: pos }))?.id).toBe("pos.save");
    expect(resolveAction(F10, ctx({ activeScopes: pos, profile: "marg" }))?.id).toBe("pos.taxBreakup");
  });

  it("Ctrl+W saves only in Marg Classic", () => {
    const w = ev("w", "KeyW", { ctrlKey: true });
    expect(resolveAction(w, ctx({ activeScopes: pos }))).toBeNull();
    expect(resolveAction(w, ctx({ activeScopes: pos, profile: "marg" }))?.id).toBe("pos.save");
  });

  it("Ctrl+J is the palette in Marg Classic and the AI assistant in MediFlow", () => {
    const j = ev("j", "KeyJ", { ctrlKey: true });
    expect(resolveAction(j, ctx())?.id).toBe("global.ai");
    expect(resolveAction(j, ctx({ profile: "marg" }))?.id).toBe("global.palette");
  });

  it("F4 opens the register in MediFlow and is kept free in Marg Classic", () => {
    expect(resolveAction(ev("F4", "F4"), ctx({ activeScopes: pos }))?.id).toBe("pos.register");
    expect(resolveAction(ev("F4", "F4"), ctx({ activeScopes: pos, profile: "marg" }))).toBeNull();
    expect(resolveAction(ev("F4", "F4", { shiftKey: true }), ctx({ activeScopes: pos, profile: "marg" }))?.id).toBe("pos.register");
  });
});

describe("dispatcher: typing and permissions", () => {
  it("plain keys are ignored while typing; F-keys and Ctrl/Alt chords still work", () => {
    const pos = scopes("pos");
    expect(resolveAction(ev("/", "Slash"), ctx({ activeScopes: pos, typing: true }))).toBeNull();
    expect(resolveAction(ev("?", "Slash", { shiftKey: true }), ctx({ typing: true }))).toBeNull();
    expect(resolveAction(ev("End", "End"), ctx({ activeScopes: pos, typing: true }))).toBeNull();
    expect(resolveAction(ev("F3", "F3"), ctx({ activeScopes: pos, typing: true }))?.id).toBe("pos.search");
    expect(resolveAction(ev("Enter", "Enter", { ctrlKey: true }), ctx({ activeScopes: pos, typing: true }))?.id).toBe("pos.save");
  });

  it("Ctrl+Z undoes a cart change only outside text fields (text undo keeps working)", () => {
    const z = ev("z", "KeyZ", { ctrlKey: true });
    expect(resolveAction(z, ctx({ activeScopes: scopes("pos") }))?.id).toBe("pos.undoZ");
    expect(resolveAction(z, ctx({ activeScopes: scopes("pos"), typing: true }))).toBeNull();
  });

  it("register keys never fire inside a text field", () => {
    expect(resolveAction(ev("F4", "F4"), ctx({ activeScopes: scopes("register"), typing: true }))?.id).not.toBe("register.open");
  });

  it("permission-gated keys do nothing without the permission", () => {
    const altV = ev("v", "KeyV", { altKey: true });
    expect(resolveAction(altV, ctx())?.id).toBe("global.vouchers");
    expect(resolveAction(ev("v", "KeyV", { altKey: true }), ctx({ permissions: new Set() }))).toBeNull();
  });

  it("display-only entries are never dispatched", () => {
    expect(resolveAction(ev("ArrowDown", "ArrowDown"), ctx({ activeScopes: scopes("pos") }))).toBeNull();
  });
});

describe("registry integrity", () => {
  it("every chord string parses", () => {
    for (const a of KEY_ACTIONS) {
      for (const p of ["mediflow", "marg"] as ShortcutProfile[]) {
        for (const k of a.keys[p]) expect(() => parseChord(k), `${a.id}: ${k}`).not.toThrow();
      }
    }
  });

  it("has unique ids and labels", () => {
    const ids = KEY_ACTIONS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of KEY_ACTIONS) expect(a.label.trim().length).toBeGreaterThan(0);
  });

  it("has no two actions on the same key in the same scope, in either profile", () => {
    expect(findConflicts()).toEqual([]);
  });

  it("every key named in the Help Center is a real binding", () => {
    // "Cmd+K" in prose means Mod+K; compare on the parsed chord.
    const norm = (c: KeyChord) => {
      const ctrlish = Boolean(c.ctrl || c.meta || c.mod);
      return `${ctrlish}|${Boolean(c.alt)}|${Boolean(c.shift && !c.symbol)}|${c.symbol ?? c.code}`;
    };
    const bound = new Set<string>();
    for (const a of KEY_ACTIONS) {
      for (const p of ["mediflow", "marg"] as ShortcutProfile[]) for (const k of a.keys[p]) bound.add(norm(parseChord(k)));
    }
    const missing: string[] = [];
    for (const article of HELP_ARTICLES) {
      for (const step of article.steps ?? []) {
        if (!step.shortcutKey) continue;
        for (const part of step.shortcutKey.split(" / ")) {
          if (!bound.has(norm(parseChord(part)))) missing.push(`${article.slug}: ${part}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

describe("dispatcher: list, purchase, item master and sales list screens", () => {
  it("list screens: F2 date range, Alt+P export, F10 filter — and Alt+P stays New purchase elsewhere", () => {
    const list = ctx({ activeScopes: scopes("list") });
    expect(resolveAction(ev("F2", "F2"), list)?.id).toBe("list.dateRange");
    expect(resolveAction(ev("p", "KeyP", { altKey: true }), list)?.id).toBe("list.export");
    expect(resolveAction(ev("y", "KeyY", { ctrlKey: true }), list)?.id).toBe("list.export");
    expect(resolveAction(ev("F10", "F10"), list)?.id).toBe("list.filter");
  });

  it("a screen scope beats the list scope mounted on the same page", () => {
    const c = ctx({ activeScopes: scopes("inventory", "list") });
    expect(resolveAction(ev("F2", "F2"), c)?.id).toBe("inv.new");
    expect(resolveAction(ev("F10", "F10"), c)?.id).toBe("list.filter");
  });

  it("purchase entry: F2 adds a line, Ctrl+O imports, End saves outside fields, Ctrl+W only in Classic", () => {
    const grn = scopes("grn");
    expect(resolveAction(ev("F2", "F2"), ctx({ activeScopes: grn }))?.id).toBe("grn.addLine");
    expect(resolveAction(ev("o", "KeyO", { ctrlKey: true }), ctx({ activeScopes: grn }))?.id).toBe("grn.import");
    expect(resolveAction(ev("End", "End"), ctx({ activeScopes: grn }))?.id).toBe("grn.save");
    expect(resolveAction(ev("End", "End"), ctx({ activeScopes: grn, typing: true }))).toBeNull();
    expect(resolveAction(ev("w", "KeyW", { ctrlKey: true }), ctx({ activeScopes: grn }))).toBeNull();
    expect(resolveAction(ev("w", "KeyW", { ctrlKey: true }), ctx({ activeScopes: grn, profile: "marg" }))?.id).toBe("grn.save");
  });

  it("sales list: arrows move rows (not while typing); F10 reprints, falling back to the list filter", () => {
    const c = ctx({ activeScopes: scopes("sales-list", "list") });
    expect(resolveAction(ev("ArrowDown", "ArrowDown"), c)?.id).toBe("sales.down");
    expect(resolveAction(ev("ArrowDown", "ArrowDown"), { ...c, typing: true })).toBeNull();
    const f10 = resolveCandidates(ev("F10", "F10"), c).map((a) => a.id);
    expect(f10).toEqual(["sales.print", "list.filter"]);
  });

  it("item master keys respect permissions", () => {
    const c = ctx({ activeScopes: scopes("inventory"), permissions: new Set(["medicine.view"]) });
    expect(resolveAction(ev("F2", "F2"), c)?.id).toBe("global.pos");
    expect(resolveAction(ev("Insert", "Insert"), c)).toBeNull();
    expect(resolveAction(ev("F4", "F4"), c)?.id).toBe("inv.batches");
  });
});

describe("POS tax breakup", () => {
  it("groups bill lines by GST rate", () => {
    const line = (taxable: number, cgst: number) => ({ taxable, cgst, sgst: cgst, igst: 0, tax: cgst * 2, total: taxable + cgst * 2 });
    const rows = summarizeGstByRate([line(10000, 600), line(5000, 300), line(2000, 50)], [1200, 1200, 500]);
    expect(rows).toEqual([
      { gstRateBp: 500, lines: 1, taxable: 2000, cgst: 50, sgst: 50, igst: 0, total: 2100 },
      { gstRateBp: 1200, lines: 2, taxable: 15000, cgst: 900, sgst: 900, igst: 0, total: 16800 },
    ]);
  });
});
