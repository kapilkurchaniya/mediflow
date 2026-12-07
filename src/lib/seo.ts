const DEFAULT_PUBLIC_SITE_URL = "https://mediflowww.vercel.app";

export const SITE_NAME = "MediFlow";
export const SITE_TITLE = "MediFlow — Pharmacy Operating System";
export const SITE_DESCRIPTION =
  "Offline-first pharmacy POS billing, FEFO batch & expiry inventory, GST purchases, Schedule H/H1/X compliance, and double-entry accounting for modern Indian pharmacies.";

export const SITE_KEYWORDS = [
  "pharmacy software India",
  "pharmacy billing software",
  "pharmacy POS software",
  "medical store billing software",
  "chemist shop software",
  "GST pharmacy software",
  "Schedule H1 register software",
  "FEFO batch inventory management",
  "pharmacy accounting software",
  "offline pharmacy POS",
  "MediFlow",
];

export function getPublicSiteUrl(): string {
  const explicit =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  return DEFAULT_PUBLIC_SITE_URL;
}
