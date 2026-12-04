/**
 * Entry point for the keyboard system. See registry.ts (what keys exist), dispatcher.ts (which
 * action a key press triggers) and KeyboardProvider.tsx (the React hooks).
 */

import { formatChord, parseChord } from "./keys";
import { KEY_ACTIONS, type ShortcutProfile, type ShortcutScope } from "./registry";

export * from "./keys";
export * from "./registry";
export { resolveAction, resolveCandidates, findConflicts, type ActiveScope, type ResolveContext } from "./dispatcher";

/** Back-compat alias. */
export const KEYMAP_REGISTRY = KEY_ACTIONS;

/** Dispatchable actions of one scope with a display label, e.g. for the F-key bar. */
export function getBindingsForScope(scope: ShortcutScope, profile: ShortcutProfile = "mediflow", isMac = false) {
  return KEY_ACTIONS.filter((a) => a.scope === scope && !a.displayOnly && a.keys[profile].length > 0).map((a) => ({
    id: a.id,
    label: a.label,
    hint: Boolean(a.hint),
    keyLabel: a.keys[profile].map((k) => formatChord(parseChord(k), isMac)).join(" / "),
  }));
}
