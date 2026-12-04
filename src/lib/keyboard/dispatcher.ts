/**
 * Pure key → action resolution. The React provider (KeyboardProvider.tsx) feeds it real events;
 * unit tests feed it plain objects.
 */

import {
  hasCommandModifier,
  isNonTypingKey,
  matchChord,
  parseChord,
  type KeyChord,
  type KeyEventLike,
} from "./keys";
import {
  KEY_ACTIONS,
  MODAL_SCOPES,
  SCOPE_RANK,
  type KeyAction,
  type ShortcutProfile,
  type ShortcutScope,
} from "./registry";

export interface ActiveScope {
  scope: ShortcutScope;
  /** Push order; newer entries win ties within the same rank. */
  order: number;
}

export interface ResolveContext {
  activeScopes: readonly ActiveScope[];
  profile: ShortcutProfile;
  permissions: ReadonlySet<string>;
  /** True when the focused element accepts text. */
  typing: boolean;
  registry?: readonly KeyAction[];
}

const chordCache = new Map<string, KeyChord>();
function chord(s: string): KeyChord {
  let c = chordCache.get(s);
  if (!c) {
    c = parseChord(s);
    chordCache.set(s, c);
  }
  return c;
}

/** Whether a chord of this action may fire while a text field has focus. */
export function firesWhileTyping(action: KeyAction, c: KeyChord): boolean {
  if (action.inInput !== undefined) return action.inInput;
  return hasCommandModifier(c) || isNonTypingKey(c);
}

function actionMatches(action: KeyAction, evt: KeyEventLike, ctx: ResolveContext): boolean {
  if (action.displayOnly) return false;
  if (action.permission && !ctx.permissions.has(action.permission)) return false;
  for (const k of action.keys[ctx.profile]) {
    const c = chord(k);
    if (!matchChord(evt, c)) continue;
    if (ctx.typing && !firesWhileTyping(action, c)) continue;
    return true;
  }
  return false;
}

/**
 * Every action this key press could trigger, best first. The provider runs the first one that has
 * a registered handler, so a screen whose handler is not mounted falls through to global.
 *
 * Order: active scopes by rank (modal 100 > screen 50 > list 30), newest first within a rank.
 * A modal scope stops the walk: after it only global actions marked `allowInModal` are considered.
 * Global comes last.
 */
export function resolveCandidates(evt: KeyEventLike, ctx: ResolveContext): KeyAction[] {
  const registry = ctx.registry ?? KEY_ACTIONS;
  const scopes = [...ctx.activeScopes]
    .filter((s) => s.scope !== "global")
    .sort((a, b) => SCOPE_RANK[b.scope] - SCOPE_RANK[a.scope] || b.order - a.order);

  const out: KeyAction[] = [];
  const seenScopes = new Set<ShortcutScope>();
  let blocked = false;
  for (const s of scopes) {
    if (seenScopes.has(s.scope)) continue;
    seenScopes.add(s.scope);
    for (const a of registry) {
      if (a.scope === s.scope && actionMatches(a, evt, ctx)) out.push(a);
    }
    if (MODAL_SCOPES.has(s.scope)) {
      blocked = true;
      break;
    }
  }
  for (const a of registry) {
    if (a.scope !== "global") continue;
    if (blocked && !a.allowInModal) continue;
    if (actionMatches(a, evt, ctx)) out.push(a);
  }
  return out;
}

/** The best action for this key press, or null. */
export function resolveAction(evt: KeyEventLike, ctx: ResolveContext): KeyAction | null {
  return resolveCandidates(evt, ctx)[0] ?? null;
}

/**
 * Bindings that collide inside one scope for one profile. Same chord in two different scopes is
 * fine: the higher-ranked scope wins by design.
 */
export function findConflicts(
  registry: readonly KeyAction[] = KEY_ACTIONS,
): Array<{ profile: ShortcutProfile; scope: ShortcutScope; chord: string; ids: string[] }> {
  const out: Array<{ profile: ShortcutProfile; scope: ShortcutScope; chord: string; ids: string[] }> = [];
  for (const profile of ["mediflow", "marg"] as const) {
    const seen = new Map<string, string[]>();
    for (const a of registry) {
      if (a.displayOnly) continue;
      for (const k of a.keys[profile]) {
        const c = chord(k);
        // Mod+X overlaps both Ctrl+X and Cmd+X.
        const variants = c.mod
          ? [{ ...c, mod: false, ctrl: true }, { ...c, mod: false, meta: true }]
          : [c];
        for (const v of variants) {
          const key = `${a.scope}::${chordKey(v)}`;
          const ids = seen.get(key) ?? [];
          if (!ids.includes(a.id)) ids.push(a.id);
          seen.set(key, ids);
        }
      }
    }
    for (const [key, ids] of seen) {
      if (ids.length > 1) {
        const [scope, c] = key.split("::") as [ShortcutScope, string];
        out.push({ profile, scope, chord: c, ids });
      }
    }
  }
  return out;
}

function chordKey(c: KeyChord): string {
  return [c.ctrl ? "ctrl" : "", c.meta ? "meta" : "", c.alt ? "alt" : "", c.shift && !c.symbol ? "shift" : "", c.symbol ? `sym:${c.symbol}` : c.code]
    .filter(Boolean)
    .join("+");
}
