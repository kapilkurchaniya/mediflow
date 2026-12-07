"use client";

import React from "react";
import { Printer } from "lucide-react";

export function PrintManualButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-primary-700 transition-colors print:hidden"
    >
      <Printer className="h-3.5 w-3.5" />
      Print / Save Manual PDF
    </button>
  );
}
