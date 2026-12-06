"use client";

/**
 * The one and only window keydown listener for shortcuts.
 *
 * Screens declare where they are with `useKeyScope("pos")` and attach behaviour with
 * `useKeyAction("pos.save", handler)`. The provider resolves each key press against the registry
 * (dispatcher.ts) and runs exactly one handler, so two screens can never both react to one key.
 *
 * Element-level onKeyDown handlers (search box arrows, cart +/-) still run first: React handles
 * them before the event bubbles to window, and anything they `preventDefault()` is skipped here.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { resolveCandidates, type ActiveScope } from "./dispatcher";
import { formatChord, isTypingTarget, parseChord } from "./keys";
import { findAction, type KeyAction, type ShortcutProfile, type ShortcutScope } from "./registry";

/** Return `false` to decline the key (the next matching action, if any, gets it). */
export type KeyHandler = (e: KeyboardEvent, action: KeyAction) => void | boolean;

interface KeyboardContextValue {
  profile: ShortcutProfile;
  isMac: boolean;
  permissions: ReadonlySet<string>;
  pushScope: (scope: ShortcutScope) => () => void;
  addHandler: (id: string, handler: React.RefObject<KeyHandler>) => () => void;
}

const KeyboardContext = createContext<KeyboardContextValue | null>(null);
const ActiveScopesContext = createContext<readonly ActiveScope[]>([]);

function subscribeNothing() {
  return () => {};
}
function getIsMac() {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent;
  return /mac|iphone|ipad/i.test(platform);
}

/** A wedge barcode scanner types a whole code in a few ms; ignore plain keys that arrive that fast. */
const SCANNER_GAP_MS = 35;

export function KeyboardProvider({
  profile,
  permissions,
  children,
}: {
  profile: ShortcutProfile;
  permissions: ReadonlySet<string>;
  children: React.ReactNode;
}) {
  const isMac = useSyncExternalStore(subscribeNothing, getIsMac, () => false);
  const [activeScopes, setActiveScopes] = useState<ActiveScope[]>([]);
  const scopesRef = useRef<ActiveScope[]>([]);
  const orderRef = useRef(0);
  const handlersRef = useRef(new Map<string, Array<React.RefObject<KeyHandler>>>());
  const ctxRef = useRef({ profile, permissions });
  useEffect(() => {
    ctxRef.current = { profile, permissions };
  }, [profile, permissions]);

  const pushScope = useCallback((scope: ShortcutScope) => {
    const entry: ActiveScope = { scope, order: ++orderRef.current };
    scopesRef.current = [...scopesRef.current, entry];
    setActiveScopes(scopesRef.current);
    return () => {
      scopesRef.current = scopesRef.current.filter((s) => s !== entry);
      setActiveScopes(scopesRef.current);
    };
  }, []);

  const addHandler = useCallback((id: string, handler: React.RefObject<KeyHandler>) => {
    const map = handlersRef.current;
    map.set(id, [...(map.get(id) ?? []), handler]);
    return () => {
      const list = (map.get(id) ?? []).filter((h) => h !== handler);
      if (list.length) map.set(id, list);
      else map.delete(id);
    };
  }, []);

  useEffect(() => {
    let lastPlainAt = 0;

    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;

      const plain = !e.ctrlKey && !e.altKey && !e.metaKey && e.key.length === 1;
      const now = e.timeStamp || performance.now();
      if (plain) {
        const fast = now - lastPlainAt < SCANNER_GAP_MS;
        lastPlainAt = now;
        if (fast) return;
      }

      const target = e.target;
      const typing = isTypingTarget(target) || isTypingTarget(document.activeElement);
      const { profile: p, permissions: perms } = ctxRef.current;
      const candidates = resolveCandidates(e, {
        activeScopes: scopesRef.current,
        profile: p,
        permissions: perms,
        typing,
      });
      if (candidates.length === 0) return;

      // Enter / Space on a focused button or link belong to that control.
      const tag = (target as HTMLElement | null)?.tagName;
      if ((e.key === "Enter" || e.key === " ") && !e.ctrlKey && !e.metaKey && !e.altKey && (tag === "BUTTON" || tag === "A")) {
        return;
      }

      for (const action of candidates) {
        if (e.repeat && !/^Arrow/.test(e.key)) {
          // Holding a key must not toggle a dialog 30 times a second, but still swallow it.
          if (handlersRef.current.get(action.id)?.length) {
            e.preventDefault();
            return;
          }
          continue;
        }
        const list = handlersRef.current.get(action.id);
        const handler = list?.[list.length - 1]?.current;
        if (!handler) continue;
        const result = handler(e, action);
        if (result === false) continue;
        e.preventDefault();
        return;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const value = useMemo(
    () => ({ profile, isMac, permissions, pushScope, addHandler }),
    [profile, isMac, permissions, pushScope, addHandler],
  );

  return (
    <KeyboardContext.Provider value={value}>
      <ActiveScopesContext.Provider value={activeScopes}>
        {children}
      </ActiveScopesContext.Provider>
    </KeyboardContext.Provider>
  );
}

function useKeyboardContext(): KeyboardContextValue {
  const ctx = useContext(KeyboardContext);
  if (!ctx) throw new Error("Keyboard hooks must be used inside <KeyboardProvider>");
  return ctx;
}

/** Mark a screen (or an open modal) as active while this component is mounted. */
export function useKeyScope(scope: ShortcutScope, enabled = true): void {
  const { pushScope } = useKeyboardContext();
  useEffect(() => {
    if (!enabled) return;
    return pushScope(scope);
  }, [scope, enabled, pushScope]);
}

/** Run `handler` when the key(s) bound to `actionId` are pressed and this scope wins. */
export function useKeyAction(actionId: string, handler: KeyHandler, enabled = true): void {
  const { addHandler } = useKeyboardContext();
  const ref = useRef<KeyHandler>(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    if (!enabled) return;
    if (process.env.NODE_ENV !== "production" && !findAction(actionId)) {
      console.warn(`[keyboard] useKeyAction("${actionId}"): no such action in the registry`);
    }
    return addHandler(actionId, ref);
  }, [actionId, enabled, addHandler]);
}

/** Profile, platform and active scopes, plus helpers to show key labels. */
export function useKeyboard() {
  const ctx = useKeyboardContext();
  const activeScopes = useContext(ActiveScopesContext);
  const { profile, isMac } = ctx;
  /** All key labels of an action in the given (default: active) profile, e.g. ["F10", "End"]. */
  const labelsFor = useCallback(
    (actionOrId: KeyAction | string, p: ShortcutProfile = profile): string[] => {
      const action = typeof actionOrId === "string" ? findAction(actionOrId) : actionOrId;
      if (!action) return [];
      return action.keys[p].map((k) => formatChord(parseChord(k), isMac));
    },
    [profile, isMac],
  );
  return useMemo(
    () => ({ ...ctx, activeScopes, labelsFor }),
    [ctx, activeScopes, labelsFor],
  );
}

/** Like useKeyboard, but returns null outside a provider (for components also used elsewhere). */
export function useOptionalKeyboard() {
  const ctx = useContext(KeyboardContext);
  const activeScopes = useContext(ActiveScopesContext);
  return useMemo(
    () => (ctx ? { ...ctx, activeScopes } : null),
    [ctx, activeScopes],
  );
}
