export const DEFAULT_CUSTOMER_CREDIT_LIMIT_RUPEES = 500;
export const DEFAULT_CUSTOMER_CREDIT_LIMIT_PAISE = DEFAULT_CUSTOMER_CREDIT_LIMIT_RUPEES * 100;

/**
 * Parses a rupee string from customer forms into integer paise.
 * Blank/missing values return `fallbackPaise` (default ₹500 on create, ₹0 on explicit edit).
 */
export function parseCreditLimitRupeesToPaise(
  raw: string | null | undefined,
  fallbackPaise: number = DEFAULT_CUSTOMER_CREDIT_LIMIT_PAISE,
): number {
  if (raw === null || raw === undefined || raw.trim() === "") {
    return fallbackPaise;
  }
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num < 0) {
    return 0;
  }
  return Math.round(num * 100);
}
