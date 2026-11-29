"use client";

import { Printer } from "lucide-react";

export function PrintRegisterButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="flex items-center bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-semibold text-sm shadow-sm transition-all cursor-pointer"
    >
      <Printer className="w-4 h-4 mr-1.5" /> Print Register
    </button>
  );
}
