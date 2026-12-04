"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Printer, Tag, X } from "lucide-react";
import {
  encodeCode128B,
  generateLabelPrintHtml,
  generateTsplLabel,
  generateZplLabel,
} from "@/lib/barcode/label-printer";

export function PrintBarcodeLabelButton({
  storeName,
  medicineName,
  batchNo,
  expiryDate,
  mrpPaise,
  barcode,
}: {
  storeName: string;
  medicineName: string;
  batchNo: string;
  expiryDate: string;
  mrpPaise: number;
  barcode: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [copies, setCopies] = useState<number>(1);
  const effectiveBarcode = barcode || batchNo;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const safeCopies = Math.min(100, Math.max(1, Number.isFinite(copies) ? Math.round(copies) : 1));
  const mrpRs = (mrpPaise / 100).toFixed(2);

  const previewSvg = useMemo(() => {
    const widths = encodeCode128B(effectiveBarcode);
    const barWidth = 1.6;
    const height = 38;
    const quiet = 6;
    const totalModules = widths.reduce((sum, w) => sum + w, 0);
    const svgWidth = (totalModules + quiet * 2) * barWidth;

    const rects: { x: number; w: number }[] = [];
    let x = quiet * barWidth;
    for (let i = 0; i < widths.length; i++) {
      const w = widths[i] * barWidth;
      if (i % 2 === 0) rects.push({ x, w });
      x += w;
    }
    return { svgWidth, height, rects };
  }, [effectiveBarcode]);

  function downloadText(content: string, filename: string) {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleBrowserPrint() {
    const html = generateLabelPrintHtml({
      storeName,
      medicineName,
      batchNo,
      expiryDate,
      mrpPaise,
      barcode: effectiveBarcode,
      copies: safeCopies,
    });
    const printWin = window.open("", "_blank", "width=640,height=480");
    if (!printWin) return;
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  }

  function handleDownloadTspl() {
    const tspl = generateTsplLabel({
      storeName,
      medicineName,
      batchNo,
      expiryDate,
      mrpPaise,
      barcode: effectiveBarcode,
      copies: safeCopies,
    });
    downloadText(tspl, `Label_${batchNo}.prn`);
  }

  function handleDownloadZpl() {
    const zpl = generateZplLabel({
      storeName,
      medicineName,
      batchNo,
      expiryDate,
      mrpPaise,
      barcode: effectiveBarcode,
      copies: safeCopies,
    });
    downloadText(zpl, `Label_${batchNo}.zpl`);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="btn btn-xs btn-ghost text-ink-600 hover:text-brand-700"
        title="Preview, print, or download barcode label (Browser / TSPL / ZPL)"
      >
        <Tag className="w-3.5 h-3.5" /> Label
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in duration-150 text-left"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="barcode-label-modal-title"
              className="card w-full max-w-md shadow-xl animate-in zoom-in-95 duration-150 overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-ink-150 px-5 py-4">
                <div>
                  <h3 id="barcode-label-modal-title" className="text-base font-semibold text-ink-900">
                    Print Barcode Sticker
                  </h3>
                  <p className="text-xs text-ink-500">50 mm × 25 mm pharmacy batch &amp; MRP label</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="rounded-md p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {/* Live Sticker Preview */}
                <div className="rounded-xl bg-ink-50 border border-ink-150 p-4 flex justify-center">
                  <div className="w-[260px] rounded-md border border-dashed border-ink-300 bg-white px-3 py-2.5 shadow-2xs space-y-1 text-ink-900">
                    <div className="text-[10px] font-semibold text-ink-500 truncate">
                      {storeName}
                    </div>
                    <div className="text-xs font-bold truncate">{medicineName}</div>
                    <div className="text-[10px] font-mono text-ink-700">
                      B:{batchNo} · EXP:{expiryDate}
                    </div>
                    <div className="text-xs font-bold num">MRP ₹{mrpRs}</div>
                    <div className="pt-0.5">
                      <svg
                        viewBox={`0 0 ${previewSvg.svgWidth.toFixed(2)} ${previewSvg.height}`}
                        className="w-full h-9"
                        preserveAspectRatio="xMidYMid meet"
                        role="img"
                        aria-label={`Barcode ${effectiveBarcode}`}
                      >
                        {previewSvg.rects.map((r, idx) => (
                          <rect
                            key={idx}
                            x={r.x.toFixed(2)}
                            y="0"
                            width={r.w.toFixed(2)}
                            height={previewSvg.height}
                            fill="#000"
                          />
                        ))}
                      </svg>
                      <div className="text-[10px] font-mono text-center text-ink-600 tracking-wider">
                        {effectiveBarcode}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Copies selector */}
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="label-copies" className="text-xs font-medium text-ink-700">
                    Number of stickers
                  </label>
                  <input
                    id="label-copies"
                    type="number"
                    min={1}
                    max={100}
                    value={copies}
                    onChange={(e) => setCopies(Number.parseInt(e.target.value, 10) || 1)}
                    className="input input-sm w-24 text-right num"
                  />
                </div>

                {/* Actions */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleBrowserPrint}
                    className="btn btn-primary w-full justify-center text-xs"
                  >
                    <Printer className="w-4 h-4" />
                    Print / Save as PDF ({safeCopies} {safeCopies === 1 ? "sticker" : "stickers"})
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadTspl}
                      className="btn btn-secondary justify-center text-xs"
                      title="Raw TSPL2 file for TSC thermal label printers"
                    >
                      <Download className="w-3.5 h-3.5" />
                      TSC (.prn)
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadZpl}
                      className="btn btn-secondary justify-center text-xs"
                      title="Raw ZPL II file for Zebra thermal label printers"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Zebra (.zpl)
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
