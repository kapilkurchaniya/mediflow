"use client";

import React, { useState } from "react";
import Link from "next/link";
import { X, Keyboard, BookOpen, Printer } from "lucide-react";
import { useKeyboard } from "@/lib/keyboard/KeyboardProvider";
import {
  KEY_ACTIONS,
  MODAL_SCOPES,
  groupsInOrder,
  type KeyAction,
  type ShortcutProfile,
  type ShortcutScope,
} from "@/lib/keyboard/registry";
import { useShell } from "./ShellContext";

/**
 * Cheat sheet generated from the keymap registry: keys for the screen you are on first, then
 * global keys, then other screens. The profile toggle previews the other profile.
 */
export function ShortcutsModal() {
  const { shortcutsOpen, setShortcutsOpen, permissions } = useShell();
  const { profile: storeProfile, activeScopes, labelsFor } = useKeyboard();
  const [override, setOverride] = useState<ShortcutProfile | null>(null);
  const profile = override ?? storeProfile;
  const setProfile = (p: ShortcutProfile) => setOverride(p === storeProfile ? null : p);

  if (!shortcutsOpen) return null;

  const here = new Set<ShortcutScope>(
    activeScopes.map((s) => s.scope).filter((s) => s !== "global" && !MODAL_SCOPES.has(s)),
  );
  const visible = (a: KeyAction) => a.keys[profile].length > 0 && (!a.permission || permissions.has(a.permission));
  const sections: Array<{ title: string; actions: KeyAction[] }> = [];
  const pushGroups = (actions: KeyAction[], prefix = "") => {
    for (const g of groupsInOrder(actions)) {
      sections.push({ title: prefix + g, actions: actions.filter((a) => a.group === g) });
    }
  };
  pushGroups(KEY_ACTIONS.filter((a) => here.has(a.scope) && visible(a)));
  pushGroups(KEY_ACTIONS.filter((a) => a.scope === "global" && visible(a)));
  pushGroups(
    KEY_ACTIONS.filter((a) => a.scope !== "global" && !here.has(a.scope) && !MODAL_SCOPES.has(a.scope) && visible(a)),
    "Other screens · ",
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/40 backdrop-blur-xs animate-fade"
      onClick={() => setShortcutsOpen(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-ink-150 bg-white shadow-2xl animate-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-ink-150 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-ink-100 text-ink-800">
              <Keyboard className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-ink-900 leading-none">
                Keyboard Shortcuts
              </h2>
              <p className="mt-1 text-[12px] text-ink-500">
                Speed up counter sales and navigation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-600"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[460px] overflow-y-auto p-5 space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-ink-700 uppercase tracking-wider">
              {profile === "marg" ? "Classic (Marg-style) keys" : "MediFlow keys"}
              {profile === storeProfile && <span className="ml-1.5 text-ink-400 normal-case font-normal">(this store)</span>}
            </span>
            <div className="inline-flex rounded-lg border border-ink-200 overflow-hidden text-[11px]">
              <button
                type="button"
                onClick={() => setProfile("mediflow")}
                className={`px-2 py-0.5 ${profile === "mediflow" ? "bg-brand-600 text-white font-semibold" : "bg-white text-ink-600"}`}
              >
                MediFlow
              </button>
              <button
                type="button"
                onClick={() => setProfile("marg")}
                className={`px-2 py-0.5 ${profile === "marg" ? "bg-brand-600 text-white font-semibold" : "bg-white text-ink-600"}`}
              >
                Classic
              </button>
            </div>
          </div>

          {sections.map((section) => (
            <div key={section.title} className="space-y-2">
              <div className="text-[12px] font-semibold text-ink-700 uppercase tracking-wider">{section.title}</div>
              <div className="divide-y divide-ink-100 rounded-lg border border-ink-150 bg-ink-25/50 overflow-hidden">
                {section.actions.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 px-3.5 py-2 text-[13px]">
                    <span className="text-ink-700">{a.label}</span>
                    <span className="kbd font-mono text-[11px] shrink-0">{labelsFor(a, profile).join(" / ")}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-ink-150 bg-ink-50/70 px-5 py-3 flex items-center justify-between">
          <Link
            href="/dashboard/help"
            onClick={() => setShortcutsOpen(false)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:text-primary-700"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Looking for full task guides? Open Help Center</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn btn-ghost btn-sm"
              title="Print keyboard shortcut reference"
            >
              <Printer className="h-3.5 w-3.5" /> Print Strip
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(false)}
              className="btn btn-secondary btn-sm"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
