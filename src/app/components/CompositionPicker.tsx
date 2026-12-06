"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, Plus, Search, X } from "lucide-react";

const EMPTY_SALTS: readonly string[] = [];
import {
  addCompositionChip,
  formatCompositionChips,
  parseCompositionChips,
  searchSaltSuggestions,
} from "@/lib/pharma-compositions";
import { checkCdscoBannedFdc } from "@/lib/regulatory/banned-fdc";

export interface CompositionPickerProps {
  /** Controlled joined composition value (e.g. "Paracetamol 500mg + Aceclofenac 100mg"). */
  value?: string;
  /** Uncontrolled initial value when used inside <form action={...}>. */
  defaultValue?: string;
  /** Optional hidden input name for native FormData submission (e.g. "genericName"). */
  name?: string;
  id?: string;
  onChange?: (joinedValue: string) => void;
  /** Optional medicine brand name for live CDSCO banned-FDC checking. */
  medicineName?: string;
  /** Extra store-specific salts for autocomplete. */
  extraSalts?: readonly string[];
  /** Suppress the built-in CDSCO warning banner when parent renders its own action banner. */
  hideFdcWarning?: boolean;
  placeholder?: string;
  helperText?: string;
}

export function CompositionPicker({
  value,
  defaultValue = "",
  name = "genericName",
  id = "composition-picker-input",
  onChange,
  medicineName,
  extraSalts = EMPTY_SALTS,
  hideFdcWarning = false,
  placeholder = "Search salt (e.g. Paracetamol, PCM, Aceclofenac 100mg) & press Enter...",
  helperText,
}: CompositionPickerProps) {
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentValue = isControlled ? value : internalValue;

  const chips = useMemo(() => parseCompositionChips(currentValue), [currentValue]);
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingText, setEditingText] = useState("");
  const [dropdownRect, setDropdownRect] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputWrapperRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(
    () => searchSaltSuggestions(query, extraSalts, 8),
    [query, extraSalts],
  );

  const hasCustomOption =
    Boolean(query.trim()) &&
    !suggestions.some((s) => s.salt.toLowerCase() === query.trim().toLowerCase());
  const totalNavigable = suggestions.length + (hasCustomOption ? 1 : 0);
  const activeIndex =
    totalNavigable > 0 ? Math.min(Math.max(0, highlightedIndex), totalNavigable - 1) : -1;

  const fdcCheck = useMemo(() => {
    if (chips.length < 2 && !medicineName) return { banned: false };
    return checkCdscoBannedFdc({
      name: medicineName,
      genericName: currentValue,
    });
  }, [chips.length, currentValue, medicineName]);

  const updateDropdownPosition = useCallback(() => {
    const el = inputWrapperRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 200 && spaceAbove > spaceBelow;
    const maxHeight = Math.min(256, Math.max(140, openUp ? spaceAbove : spaceBelow));
    setDropdownRect({
      left: rect.left,
      width: rect.width,
      top: openUp ? undefined : rect.bottom + 4,
      bottom: openUp ? window.innerHeight - rect.top + 4 : undefined,
      maxHeight,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updateDropdownPosition();
    const onScrollOrResize = () => updateDropdownPosition();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [isOpen, updateDropdownPosition, chips.length]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const commitChips = (nextChips: string[]) => {
    const joined = formatCompositionChips(nextChips);
    if (!isControlled) {
      setInternalValue(joined);
    }
    onChange?.(joined);
  };

  const handleAddChip = (chipLabel: string) => {
    const next = addCompositionChip(chips, chipLabel);
    commitChips(next);
    setQuery("");
    setHighlightedIndex(0);
    setIsOpen(true);
    // Keep focus so user can immediately type and chain the next salt
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const handleRemoveChip = (index: number, refocus = true) => {
    const next = chips.filter((_, idx) => idx !== index);
    commitChips(next);
    if (refocus) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const handleSaveChipEdit = (index: number, refocus = false) => {
    const trimmed = editingText.replace(/\s+/g, " ").trim();
    if (!trimmed) {
      handleRemoveChip(index, refocus);
    } else {
      const next = chips.map((c, idx) => (idx === index ? trimmed : c));
      commitChips(next);
    }
    setEditingIndex(null);
    setEditingText("");
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
      } else if (totalNavigable > 0) {
        setHighlightedIndex((prev) => (prev + 1) % totalNavigable);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(Math.max(0, totalNavigable - 1));
      } else if (totalNavigable > 0) {
        setHighlightedIndex((prev) => (prev - 1 + totalNavigable) % totalNavigable);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (isOpen && activeIndex >= 0 && activeIndex < suggestions.length && query.trim()) {
        handleAddChip(suggestions[activeIndex].salt);
      } else if (query.trim()) {
        handleAddChip(query);
      }
    } else if (e.key === "Backspace" && !query && chips.length > 0) {
      e.preventDefault();
      handleRemoveChip(chips.length - 1);
    } else if (e.key === "Escape") {
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
      }
    }
  };

  return (
    <div ref={containerRef} className="space-y-1.5 relative">
      {name && <input type="hidden" name={name} value={currentValue} />}

      {/* Selected composition chips */}
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pb-0.5">
          {chips.map((chip, idx) =>
            editingIndex === idx ? (
              <div
                key={`${chip}-${idx}`}
                className="inline-flex items-center gap-1 rounded-full border border-brand-400 bg-brand-50 px-2 py-0.5"
              >
                <input
                  type="text"
                  autoFocus
                  value={editingText}
                  onChange={(e) => setEditingText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSaveChipEdit(idx, true);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      setEditingIndex(null);
                    }
                  }}
                  onBlur={() => handleSaveChipEdit(idx, false)}
                  className="bg-transparent text-xs font-medium text-brand-900 focus:outline-none w-36"
                />
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSaveChipEdit(idx);
                  }}
                  className="text-brand-700 hover:text-brand-900"
                  aria-label="Save salt"
                >
                  <Check className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <span
                key={`${chip}-${idx}`}
                className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50/80 px-2.5 py-0.5 text-xs font-medium text-brand-900"
              >
                <button
                  type="button"
                  onClick={() => {
                    setEditingIndex(idx);
                    setEditingText(chip);
                  }}
                  title="Click to edit strength or formulation (e.g. 500mg SR)"
                  className="hover:underline text-left"
                >
                  {chip}
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveChip(idx)}
                  className="rounded-full p-0.5 text-brand-600 hover:bg-brand-100 hover:text-brand-900"
                  aria-label={`Remove ${chip}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ),
          )}
        </div>
      )}

      {/* Search & Add input */}
      <div ref={inputWrapperRef} className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-400" />
        <input
          ref={inputRef}
          id={id}
          type="text"
          value={query}
          onFocus={() => {
            updateDropdownPosition();
            setIsOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlightedIndex(0);
            setIsOpen(true);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          className="input pl-8 pr-20 text-xs sm:text-sm"
        />
        {query.trim() && (
          <button
            type="button"
            onClick={() => handleAddChip(query)}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 btn btn-secondary btn-xs !h-7 inline-flex items-center gap-1"
          >
            <Plus className="h-3 w-3" /> Add
          </button>
        )}

        {/* Suggestions Dropdown (portaled so modals/scroll containers never clip it) */}
        {isOpen &&
          dropdownRect &&
          typeof document !== "undefined" &&
          (suggestions.length > 0 || hasCustomOption) &&
          createPortal(
            <div
              ref={dropdownRef}
              style={{
                position: "fixed",
                left: `${dropdownRect.left}px`,
                width: `${dropdownRect.width}px`,
                top: dropdownRect.top !== undefined ? `${dropdownRect.top}px` : undefined,
                bottom: dropdownRect.bottom !== undefined ? `${dropdownRect.bottom}px` : undefined,
                maxHeight: `${dropdownRect.maxHeight}px`,
                zIndex: 9998,
              }}
              className="overflow-y-auto rounded-xl border border-ink-200 bg-white shadow-xl divide-y divide-ink-100"
            >
              {suggestions.map((s, idx) => (
                <div
                  key={s.salt}
                  className={`px-3 py-2 space-y-1.5 ${
                    activeIndex === idx ? "bg-brand-50/70" : "hover:bg-ink-50/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleAddChip(s.salt);
                      }}
                      className="text-left text-xs font-semibold text-ink-900 hover:text-brand-700 flex items-center gap-1.5"
                    >
                      <span>{s.salt}</span>
                      {s.matchedAlias && (
                        <span className="text-[10.5px] font-normal text-ink-500">
                          (alias: {s.matchedAlias})
                        </span>
                      )}
                    </button>
                    <span className="text-[10px] text-ink-400 shrink-0">{s.category}</span>
                  </div>

                  {s.commonStrengths.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {s.commonStrengths.map((str) => (
                        <button
                          key={str}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleAddChip(`${s.salt} ${str}`);
                          }}
                          className="rounded-md border border-ink-200 bg-white px-1.5 py-0.5 text-[10.5px] font-mono text-ink-700 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-800 transition-colors"
                        >
                          + {str}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {hasCustomOption && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleAddChip(query);
                  }}
                  className={`w-full px-3 py-2 text-left text-xs font-medium text-brand-700 flex items-center gap-1.5 ${
                    activeIndex === suggestions.length ? "bg-brand-50" : "hover:bg-brand-50"
                  }`}
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span>Add custom composition &ldquo;{query.trim()}&rdquo;</span>
                </button>
              )}
            </div>,
            document.body,
          )}
      </div>

      {/* Live CDSCO Banned FDC Warning */}
      {!hideFdcWarning && fdcCheck.banned && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11.5px] text-rose-800 flex items-start gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
          <span>{fdcCheck.reason}</span>
        </div>
      )}

      <p className="text-[11px] text-ink-500">
        {helperText ??
          "Pick a salt & strength or type custom (e.g. Metformin 500mg SR) and press Enter. Add as many salts as needed; click any chip to edit."}
      </p>
    </div>
  );
}
