"use client";

import React from "react";
import { useKeyboard } from "@/lib/keyboard/KeyboardProvider";
import { KEY_ACTIONS, MODAL_SCOPES, SCOPE_RANK } from "@/lib/keyboard/registry";

/**
 * F-key bar for the current screen. Shows the `hint` actions of the highest-ranked screen scope
 * that is mounted, in the store's keyboard profile. Generated from the registry, so it always
 * matches what the keys do.
 */
export function LiveKeybar() {
  const { activeScopes, profile, labelsFor } = useKeyboard();

  const screen = [...activeScopes]
    .filter((s) => s.scope !== "global" && !MODAL_SCOPES.has(s.scope))
    .sort((a, b) => SCOPE_RANK[b.scope] - SCOPE_RANK[a.scope] || b.order - a.order)[0]?.scope;

  const items = screen
    ? KEY_ACTIONS.filter((a) => a.scope === screen && a.hint && !a.displayOnly && a.keys[profile].length > 0)
    : [];
  if (items.length === 0) return null;

  return (
    <div className="hidden lg:flex flex-wrap items-center gap-3 px-4 py-2 rounded-xl bg-ink-900 text-ink-100 text-[11px] font-mono shadow-xs">
      <span className="text-brand-300 font-bold uppercase tracking-wider">
        {profile === "marg" ? "Classic keys" : "MediFlow keys"}
      </span>
      <span className="text-ink-600">|</span>
      {items.map((item) => (
        <span key={item.id} className="inline-flex items-center gap-1.5">
          <kbd className="px-1.5 py-0.5 rounded bg-ink-800 border border-ink-700 text-white font-semibold">
            {labelsFor(item).join(" / ")}
          </kbd>
          <span className="text-ink-300">{item.label}</span>
        </span>
      ))}
      <span className="text-ink-500 ml-auto">? all keys</span>
    </div>
  );
}
