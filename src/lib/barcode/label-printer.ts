export interface LabelPrintItem {
  storeName: string;
  medicineName: string;
  batchNo: string;
  expiryDate: string; // YYYY-MM-DD or MM/YY
  mrpPaise: number;
  barcode: string;
  copies?: number;
}

// Standard Code-128 bar/space module patterns (values 0..106)
const CODE128_PATTERNS: readonly string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131",
  "211412", // 103: Start A
  "211214", // 104: Start B
  "211232", // 105: Start C
  "2331112", // 106: Stop
];

/** Encodes printable ASCII text into Code-128B alternating bar/space module widths. */
export function encodeCode128B(rawText: string): number[] {
  const clean = (rawText || "000000")
    .split("")
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code <= 126 ? code : 63; // '?' fallback for non-ASCII
    });

  const START_B = 104;
  const STOP = 106;
  let checksum = START_B;
  const codes = [START_B];

  clean.forEach((ascii, idx) => {
    const val = ascii - 32;
    codes.push(val);
    checksum += val * (idx + 1);
  });

  codes.push(checksum % 103);
  codes.push(STOP);

  const widths: number[] = [];
  for (const c of codes) {
    const pattern = CODE128_PATTERNS[c] ?? CODE128_PATTERNS[0];
    for (let i = 0; i < pattern.length; i++) {
      widths.push(Number(pattern[i]));
    }
  }
  return widths;
}

/** Generates a crisp vector Code-128B SVG string suitable for thermal and laser printing. */
export function generateCode128Svg(
  text: string,
  opts?: { height?: number; barWidth?: number },
): string {
  const height = opts?.height ?? 36;
  const barWidth = opts?.barWidth ?? 1.5;
  const widths = encodeCode128B(text);
  const totalModules = widths.reduce((sum, w) => sum + w, 0);
  const quiet = 6;
  const svgWidth = (totalModules + quiet * 2) * barWidth;

  let x = quiet * barWidth;
  const rects: string[] = [];
  for (let i = 0; i < widths.length; i++) {
    const w = widths[i] * barWidth;
    if (i % 2 === 0) {
      rects.push(`<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="${height}" fill="#000"/>`);
    }
    x += w;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgWidth.toFixed(2)} ${height}" width="100%" height="${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Barcode ${escapeHtml(text)}">${rects.join("")}</svg>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates a print-ready HTML document containing `copies` 50mm x 25mm stickers
 * for browser printing or Save-as-PDF without needing raw .prn utilities.
 */
export function generateLabelPrintHtml(item: LabelPrintItem): string {
  const copies = Math.min(100, Math.max(1, Math.round(item.copies ?? 1)));
  const mrpRs = (item.mrpPaise / 100).toFixed(2);
  const barcodeValue = item.barcode || item.batchNo;
  const svg = generateCode128Svg(barcodeValue, { height: 32, barWidth: 1.4 });

  const stickerHtml = `
    <div class="sticker">
      <div class="store">${escapeHtml(item.storeName.slice(0, 28))}</div>
      <div class="med">${escapeHtml(item.medicineName.slice(0, 32))}</div>
      <div class="meta">B:${escapeHtml(item.batchNo)} &nbsp; EXP:${escapeHtml(item.expiryDate)}</div>
      <div class="mrp">MRP ₹${mrpRs}</div>
      <div class="barcode">${svg}</div>
      <div class="code">${escapeHtml(barcodeValue)}</div>
    </div>
  `;

  const stickers = Array.from({ length: copies }, () => stickerHtml).join("\n");

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Barcode Labels - ${escapeHtml(item.batchNo)}</title>
  <style>
    @page { size: 50mm 25mm; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
    .sticker {
      width: 50mm;
      height: 25mm;
      padding: 1.5mm 2.2mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      page-break-after: always;
      break-after: page;
      overflow: hidden;
    }
    .sticker:last-child { page-break-after: auto; break-after: auto; }
    .store { font-size: 7pt; font-weight: 600; color: #333; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .med { font-size: 8.5pt; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .meta { font-size: 6.8pt; font-family: monospace; }
    .mrp { font-size: 8.5pt; font-weight: 700; }
    .barcode { width: 100%; height: 7.5mm; display: flex; align-items: center; }
    .barcode svg { width: 100%; height: 100%; }
    .code { font-size: 6.5pt; font-family: monospace; text-align: center; letter-spacing: 0.4px; }
    @media screen {
      body { padding: 12px; display: flex; flex-wrap: wrap; gap: 8px; background: #f3f4f6; }
      .sticker { background: #fff; border: 1px dashed #9ca3af; page-break-after: auto; }
    }
  </style>
</head>
<body>
  ${stickers}
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;
}

/**
 * Generates TSPL2 commands for TSC / thermal barcode label printers (50mm x 25mm sticker) (B9/J3).
 */
export function generateTsplLabel(item: LabelPrintItem): string {
  const mrpRs = (item.mrpPaise / 100).toFixed(2);
  const safeName = item.medicineName.replace(/"/g, "'").slice(0, 28);
  const safeStore = item.storeName.replace(/"/g, "'").slice(0, 24);
  const safeBatch = item.batchNo.replace(/"/g, "'").slice(0, 16);
  const copies = Math.max(1, item.copies ?? 1);

  return [
    "SIZE 50 mm, 25 mm",
    "GAP 2 mm, 0 mm",
    "DIRECTION 1",
    "CLS",
    `TEXT 16,12,"1",0,1,1,"${safeStore}"`,
    `TEXT 16,32,"2",0,1,1,"${safeName}"`,
    `TEXT 16,60,"1",0,1,1,"B:${safeBatch} EXP:${item.expiryDate}"`,
    `TEXT 16,80,"2",0,1,1,"MRP Rs.${mrpRs}"`,
    `BARCODE 16,110,"128",48,1,0,2,2,"${item.barcode}"`,
    `PRINT 1,${copies}`,
    "",
  ].join("\n");
}

/**
 * Generates ZPL II commands for Zebra / ZPL label printers (B9/J3).
 */
export function generateZplLabel(item: LabelPrintItem): string {
  const mrpRs = (item.mrpPaise / 100).toFixed(2);
  const safeName = item.medicineName.replace(/\^|~/g, "").slice(0, 28);
  const safeStore = item.storeName.replace(/\^|~/g, "").slice(0, 24);
  const copies = Math.max(1, item.copies ?? 1);

  return [
    "^XA",
    `^FO20,15^A0N,18,18^FD${safeStore}^FS`,
    `^FO20,38^A0N,22,22^FD${safeName}^FS`,
    `^FO20,66^A0N,18,18^FDB:${item.batchNo} EXP:${item.expiryDate}^FS`,
    `^FO20,88^A0N,22,22^FDMRP Rs.${mrpRs}^FS`,
    `^FO20,116^BY2^BCN,48,Y,N,N^FD${item.barcode}^FS`,
    `^PQ${copies}`,
    "^XZ",
    "",
  ].join("\n");
}
