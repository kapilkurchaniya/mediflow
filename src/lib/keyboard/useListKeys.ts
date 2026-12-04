"use client";

import { useKeyAction, useKeyScope } from "./KeyboardProvider";

/**
 * Focus the screen's filter: the first field inside an element marked `data-key-filter`, else the
 * page's search box. Returns false when the screen has no filter, so the key falls through.
 */
export function focusScreenFilter(): boolean | void {
  const root = document.querySelector("main") ?? document.body;
  const field =
    root.querySelector<HTMLElement>("[data-key-filter] input:not([type=hidden]), [data-key-filter] select") ??
    root.querySelector<HTMLElement>('input[type="search"]');
  if (!field) return false;
  field.focus();
  if (field instanceof HTMLInputElement) field.select();
}

/**
 * Shared keys for list and report screens (scope "list"): F2 date range, Alt+P / Ctrl+Y export or
 * print, F10 filter. Components that own one of these features call this hook with their handler;
 * screen scopes (POS, register…) outrank "list", so their own F2 / Alt+P still win.
 */
export function useListKeys(handlers: {
  onDateRange?: () => boolean | void;
  onExport?: () => boolean | void;
}) {
  useKeyScope("list");
  useKeyAction("list.filter", () => focusScreenFilter());
  useKeyAction("list.dateRange", () => (handlers.onDateRange ? handlers.onDateRange() : false), Boolean(handlers.onDateRange));
  useKeyAction("list.export", () => (handlers.onExport ? handlers.onExport() : false), Boolean(handlers.onExport));
}
