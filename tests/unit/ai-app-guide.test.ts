import { describe, it, expect } from "vitest";
import { searchAppKnowledge, appGuideTool } from "@/server/ai/tools/app-guide";
import type { Permission } from "@/lib/permissions";

describe("MediFlow AI App Guide Tool (search_app_guide)", () => {
  it("declares non-write tool gated only by ai.use", () => {
    expect(appGuideTool.name).toBe("search_app_guide");
    expect(appGuideTool.isWriteAction).toBe(false);
    expect(appGuideTool.permission).toBe("ai.use");
  });

  it("answers how to open the Counter Calculator with keybinds and UI button path", () => {
    const res = searchAppKnowledge({
      query: "how does the calculator open in mediflow",
      shortcutProfile: "mediflow",
    });

    const calcControl = res.uiControls.find((c) => c.title === "Counter Calculator");
    expect(calcControl).toBeDefined();
    expect(calcControl?.activeShortcut).toEqual(["F12", "Alt+F12"]);
    expect(calcControl?.uiPath).toContain("Command Palette");
    expect(calcControl?.uiPath).toContain("Open Counter Calculator");

    const calcShortcut = res.shortcuts.find((s) => s.id === "global.calculator");
    expect(calcShortcut).toBeDefined();
    expect(calcShortcut?.mediflowKeys).toEqual(["F12", "Alt+F12"]);
    expect(calcShortcut?.margClassicKeys).toEqual(["F12", "Alt+F12"]);
  });

  it("adapts active shortcuts for Classic (Marg) vs MediFlow profiles", () => {
    const mediflowRes = searchAppKnowledge({
      query: "save complete bill",
      category: "shortcuts",
      shortcutProfile: "mediflow",
    });
    const margRes = searchAppKnowledge({
      query: "save complete bill",
      category: "shortcuts",
      shortcutProfile: "marg",
    });

    const mfSave = mediflowRes.shortcuts.find((s) => s.id === "pos.save");
    const margSave = margRes.shortcuts.find((s) => s.id === "pos.save");
    expect(mfSave?.activeKeys).toContain("F10");
    expect(margSave?.activeKeys).not.toContain("F10");
    expect(margSave?.activeKeys).toContain("End");
  });

  it("finds navigation routes and Help Center guides for operational questions", () => {
    const gstRes = searchAppKnowledge({
      query: "where do I reconcile GSTR-2B",
      shortcutProfile: "mediflow",
    });
    expect(gstRes.navigation.some((n) => n.route === "/dashboard/gst/gstr2b")).toBe(true);
    expect(gstRes.guides.some((g) => g.slug === "gst-filing")).toBe(true);

    const emailRes = searchAppKnowledge({
      query: "custom smtp pdf invoice email settings",
      shortcutProfile: "mediflow",
    });
    expect(emailRes.navigation.some((n) => n.route === "/dashboard/settings/email")).toBe(true);
    expect(emailRes.guides.some((g) => g.slug === "email-smtp-and-automated-alerts")).toBe(true);
  });

  it("flags permission requirements on restricted shortcuts and routes", () => {
    const cashierPerms = new Set<Permission>(["ai.use", "sale.create", "sale.view"]);
    const res = searchAppKnowledge({
      query: "vouchers journal contra",
      shortcutProfile: "mediflow",
      permissions: cashierPerms,
    });

    const voucherNav = res.navigation.find((n) => n.route === "/dashboard/accounting/vouchers");
    expect(voucherNav).toBeDefined();
    expect(voucherNav?.allowedForCurrentUser).toBe(false);
    expect(voucherNav?.requiredPermission).toBe("accounting.post");
  });
});
