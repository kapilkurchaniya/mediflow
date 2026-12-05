import { describe, expect, it } from "vitest";
import {
  addCompositionChip,
  formatCompositionChips,
  parseCompositionChips,
  searchSaltSuggestions,
} from "@/lib/pharma-compositions";

describe("Pharma Composition Dictionary & Multi-Salt Helpers", () => {
  it("parses and formats multi-salt FDC strings cleanly", () => {
    const chips = parseCompositionChips("Amoxycillin 500mg +  Clavulanic Acid 125mg + ");
    expect(chips).toEqual(["Amoxycillin 500mg", "Clavulanic Acid 125mg"]);
    expect(formatCompositionChips(chips)).toBe("Amoxycillin 500mg + Clavulanic Acid 125mg");
  });

  it("prevents case-insensitive duplicate chips", () => {
    const first = addCompositionChip(["Paracetamol 500mg"], "paracetamol 500mg");
    expect(first).toEqual(["Paracetamol 500mg"]);

    const second = addCompositionChip(first, "Aceclofenac 100mg");
    expect(second).toEqual(["Paracetamol 500mg", "Aceclofenac 100mg"]);
  });

  it("resolves common aliases to canonical salt names", () => {
    const pcm = searchSaltSuggestions("pcm");
    expect(pcm[0]?.salt).toBe("Paracetamol");
    expect(pcm[0]?.matchedAlias).toBe("pcm");

    const amox = searchSaltSuggestions("amoxicillin");
    expect(amox[0]?.salt).toBe("Amoxycillin");

    const vitd = searchSaltSuggestions("vit d3");
    expect(vitd[0]?.salt).toBe("Cholecalciferol (Vitamin D3)");
  });

  it("includes tenant custom salts when searching", () => {
    const res = searchSaltSuggestions("ashwa", ["Ashwagandha 500mg"]);
    expect(res.some((s) => s.salt === "Ashwagandha 500mg" && s.isCustom)).toBe(true);
  });
});
