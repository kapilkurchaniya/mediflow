/**
 * Pure key-chord parsing, matching and formatting. No DOM access, so it runs in unit tests.
 *
 * Chord strings look like "Alt+P", "Mod+K", "Ctrl+Shift+S", "Shift+F4", "F10", "End", "/", "?".
 * - Letters, digits, F-keys and named keys match on the PHYSICAL key (`KeyboardEvent.code`), so
 *   Option+P on macOS (which types "π") and non-English layouts still trigger Alt+P.
 * - Symbols ("/", "?", "*", "+", "-", "`", "~") match on the typed character (`KeyboardEvent.key`),
 *   because they sit on different physical keys per layout. Shift is ignored for symbols.
 * - "Mod" means Ctrl or Cmd (either). It is shown as ⌘ on macOS and Ctrl elsewhere.
 * - "Ctrl" means the physical Ctrl key only (Marg operators press Ctrl on every OS).
 */

export interface KeyChord {
  /** Physical key code, e.g. "KeyP", "F10", "Enter". Empty when `symbol` is set. */
  code: string;
  /** Typed character for symbol chords, e.g. "/" or "*". */
  symbol?: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
  /** Ctrl OR Cmd. */
  mod?: boolean;
}

/** The subset of KeyboardEvent the matcher needs (lets tests pass plain objects). */
export interface KeyEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}

const NAMED_KEYS: Record<string, string> = {
  enter: "Enter",
  return: "Enter",
  esc: "Escape",
  escape: "Escape",
  insert: "Insert",
  ins: "Insert",
  end: "End",
  home: "Home",
  delete: "Delete",
  del: "Delete",
  backspace: "Backspace",
  tab: "Tab",
  space: "Space",
  pageup: "PageUp",
  pagedown: "PageDown",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
};

const SYMBOLS = new Set(["/", "?", "*", "+", "-", "`", "~", "=", ".", ","]);

/** Parse one chord string. Throws on an unknown key so registry typos fail loudly in tests. */
export function parseChord(input: string): KeyChord {
  const raw = input.trim();
  // "+" on its own (or "Ctrl++") is the plus key, not a separator.
  const parts = raw === "+" ? ["+"] : raw.endsWith("++") ? [...raw.slice(0, -2).split("+"), "+"] : raw.split("+");
  const chord: KeyChord = { code: "" };
  const keyPart = parts.pop()?.trim() ?? "";
  for (const p of parts) {
    const m = p.trim().toLowerCase();
    if (m === "ctrl" || m === "control") chord.ctrl = true;
    else if (m === "alt" || m === "option" || m === "opt") chord.alt = true;
    else if (m === "shift") chord.shift = true;
    else if (m === "mod") chord.mod = true;
    else if (m === "cmd" || m === "meta") chord.meta = true;
    else throw new Error(`Unknown modifier "${p}" in chord "${input}"`);
  }
  if (!keyPart) throw new Error(`Empty key in chord "${input}"`);

  if (SYMBOLS.has(keyPart)) {
    chord.symbol = keyPart;
    return chord;
  }
  if (/^[a-z]$/i.test(keyPart)) {
    chord.code = `Key${keyPart.toUpperCase()}`;
    return chord;
  }
  if (/^[0-9]$/.test(keyPart)) {
    chord.code = `Digit${keyPart}`;
    return chord;
  }
  if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(keyPart)) {
    chord.code = keyPart.toUpperCase();
    return chord;
  }
  const named = NAMED_KEYS[keyPart.toLowerCase()];
  if (named) {
    chord.code = named;
    return chord;
  }
  throw new Error(`Unknown key "${keyPart}" in chord "${input}"`);
}

/** Derive a physical code from `key` for synthetic events that carry no `code`. */
function fallbackCode(key: string): string {
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  if (key === " ") return "Space";
  return key;
}

/** True when the event is exactly this chord (no extra modifiers). */
export function matchChord(evt: KeyEventLike, chord: KeyChord): boolean {
  const ctrl = Boolean(evt.ctrlKey);
  const meta = Boolean(evt.metaKey);
  const alt = Boolean(evt.altKey);
  const shift = Boolean(evt.shiftKey);

  if (chord.mod) {
    if (!(ctrl || meta) || (ctrl && meta)) return false;
    if (chord.ctrl && !ctrl) return false;
    if (chord.meta && !meta) return false;
  } else {
    if (ctrl !== Boolean(chord.ctrl)) return false;
    if (meta !== Boolean(chord.meta)) return false;
  }
  if (alt !== Boolean(chord.alt)) return false;

  if (chord.symbol) {
    // Shift is part of typing "?" / "*" / "+" on most layouts, so it is not compared.
    return evt.key === chord.symbol;
  }
  if (shift !== Boolean(chord.shift)) return false;
  const code = evt.code || fallbackCode(evt.key);
  return code === chord.code;
}

/** True when the chord uses Ctrl / Alt / Cmd (safe to fire while a text field has focus). */
export function hasCommandModifier(chord: KeyChord): boolean {
  return Boolean(chord.ctrl || chord.alt || chord.meta || chord.mod);
}

/** True for F1–F24 and Escape: keys that never type text. */
export function isNonTypingKey(chord: KeyChord): boolean {
  return /^F\d+$/.test(chord.code) || chord.code === "Escape";
}

const CODE_LABELS: Record<string, string> = {
  Enter: "Enter",
  Escape: "Esc",
  Insert: "Insert",
  End: "End",
  Home: "Home",
  Delete: "Del",
  Backspace: "Backspace",
  Tab: "Tab",
  Space: "Space",
  PageUp: "PgUp",
  PageDown: "PgDn",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

function keyLabel(chord: KeyChord): string {
  if (chord.symbol) return chord.symbol;
  if (chord.code.startsWith("Key")) return chord.code.slice(3);
  if (chord.code.startsWith("Digit")) return chord.code.slice(5);
  return CODE_LABELS[chord.code] ?? chord.code;
}

/** Human label for a chord. macOS gets ⌃ ⌥ ⇧ ⌘ symbols, others get "Ctrl+Alt+…". */
export function formatChord(chord: KeyChord, isMac = false): string {
  const key = keyLabel(chord);
  if (isMac) {
    let s = "";
    if (chord.ctrl) s += "⌃";
    if (chord.alt) s += "⌥";
    if (chord.shift) s += "⇧";
    if (chord.meta || chord.mod) s += "⌘";
    return s + key;
  }
  const mods: string[] = [];
  if (chord.ctrl || chord.mod) mods.push("Ctrl");
  if (chord.meta) mods.push("Win");
  if (chord.alt) mods.push("Alt");
  if (chord.shift) mods.push("Shift");
  return [...mods, key].join("+");
}

/** Stable identity of a chord, used to detect conflicts. */
export function chordId(chord: KeyChord): string {
  return [
    chord.mod ? "mod" : "",
    chord.ctrl ? "ctrl" : "",
    chord.meta ? "meta" : "",
    chord.alt ? "alt" : "",
    chord.shift && !chord.symbol ? "shift" : "",
    chord.symbol ? `sym:${chord.symbol}` : chord.code,
  ]
    .filter(Boolean)
    .join("+");
}

/** True when the focused element accepts typing. Works with any object that has tagName/isContentEditable. */
export function isTypingTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as { tagName?: string; isContentEditable?: boolean; type?: string };
  if (el.isContentEditable) return true;
  const tag = (el.tagName ?? "").toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (el.type ?? "text").toLowerCase();
    return !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"].includes(type);
  }
  return false;
}
