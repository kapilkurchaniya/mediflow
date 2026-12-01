/**
 * Neutralize spreadsheet formula injection (CSV/Excel/Sheets) by prefixing
 * leading formula trigger characters with a single quote, and RFC-4180 quote.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '""';
  }
  const str = String(value);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}
