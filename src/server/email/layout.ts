/**
 * src/server/email/layout.ts
 *
 * Email-client-safe HTML layout & UI primitives for MediFlow transactional emails.
 * Uses table-based 600px layout + inline styles for Gmail, Outlook, Apple Mail & mobile.
 */

export function escapeHtml(value: unknown): string {
  const str = value == null ? "" : String(value);
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatEmailINR(paise: number): string {
  const rupees = (Number.isFinite(paise) ? paise : 0) / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export type EmailBadgeTone = "brand" | "info" | "success" | "warning" | "danger";

const BADGE_STYLES: Record<EmailBadgeTone, { bg: string; border: string; text: string }> = {
  brand: { bg: "#eefaf5", border: "#ade3cc", text: "#115e48" },
  info: { bg: "#eff6ff", border: "#bfdbfe", text: "#1d4ed8" },
  success: { bg: "#ecfdf5", border: "#a7f3d0", text: "#047857" },
  warning: { bg: "#fffbeb", border: "#fde68a", text: "#b45309" },
  danger: { bg: "#fef2f2", border: "#fecaca", text: "#b91c1c" },
};

export interface EmailLayoutOptions {
  preheader: string;
  badge?: string;
  badgeTone?: EmailBadgeTone;
  title: string;
  subtitle?: string;
  bodyHtml: string;
  brandContext?: string;
  footerNote?: string;
}

export function renderEmailLayout(opts: EmailLayoutOptions): string {
  const badgeStyle = BADGE_STYLES[opts.badgeTone ?? "brand"];
  const safePreheader = escapeHtml(opts.preheader);
  const safeTitle = escapeHtml(opts.title);
  const safeSubtitle = opts.subtitle ? escapeHtml(opts.subtitle) : "";
  const safeBrandContext = opts.brandContext ? escapeHtml(opts.brandContext) : "Pharmacy Operating System";
  const safeFooterNote = opts.footerNote
    ? escapeHtml(opts.footerNote)
    : "Sent automatically by MediFlow · Billing, Inventory, GST & Accounting for Modern Indian Pharmacies.";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f7f8fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#14171d;-webkit-font-smoothing:antialiased;">
  <!-- Hidden inbox preview text -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${safePreheader}</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f7f8fa;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
          <!-- Header -->
          <tr>
            <td style="padding:0 4px 16px 4px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" style="vertical-align:middle;">
                    <span style="display:inline-block;background-color:#137657;color:#ffffff;font-weight:700;font-size:15px;letter-spacing:-0.01em;padding:6px 12px;border-radius:8px;">MediFlow</span>
                  </td>
                  <td align="right" style="vertical-align:middle;font-size:12px;color:#6b7280;">
                    ${safeBrandContext}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Card -->
          <tr>
            <td style="background-color:#ffffff;border:1px solid #e7e9ee;border-radius:14px;padding:32px 28px;">
              ${
                opts.badge
                  ? `<div style="margin-bottom:14px;">
                      <span style="display:inline-block;background-color:${badgeStyle.bg};border:1px solid ${badgeStyle.border};color:${badgeStyle.text};font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;padding:4px 10px;border-radius:999px;">
                        ${escapeHtml(opts.badge)}
                      </span>
                    </div>`
                  : ""
              }
              <h1 style="margin:0 0 8px 0;font-size:22px;line-height:1.3;font-weight:700;color:#14171d;letter-spacing:-0.01em;">
                ${safeTitle}
              </h1>
              ${
                safeSubtitle
                  ? `<p style="margin:0 0 22px 0;font-size:14px;line-height:1.55;color:#4b5260;">${safeSubtitle}</p>`
                  : `<div style="height:14px;"></div>`
              }

              ${opts.bodyHtml}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 8px 0 8px;text-align:center;">
              <p style="margin:0 0 6px 0;font-size:12px;line-height:1.5;color:#6b7280;">
                ${safeFooterNote}
              </p>
              <p style="margin:0;font-size:11px;color:#9aa1ae;">
                Please do not share one-time security links with anyone.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderPrimaryButton(label: string, url: string): string {
  const safeLabel = escapeHtml(label);
  const safeUrl = escapeHtml(url);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
    <tr>
      <td align="center" bgcolor="#137657" style="border-radius:8px;">
        <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;background-color:#137657;">
          ${safeLabel}
        </a>
      </td>
    </tr>
  </table>`;
}

export function renderKeyValueCard(
  rows: Array<{ label: string; value: string; bold?: boolean }>,
): string {
  const body = rows
    .map(
      (r, idx) => `<tr>
        <td style="padding:9px 14px;font-size:13px;color:#6b7280;${
          idx > 0 ? "border-top:1px solid #eff1f4;" : ""
        }">${escapeHtml(r.label)}</td>
        <td align="right" style="padding:9px 14px;font-size:13px;color:#14171d;font-variant-numeric:tabular-nums;${
          r.bold ? "font-weight:700;" : "font-weight:500;"
        }${idx > 0 ? "border-top:1px solid #eff1f4;" : ""}">${escapeHtml(r.value)}</td>
      </tr>`,
    )
    .join("");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;background-color:#fcfcfd;border:1px solid #e7e9ee;border-radius:10px;border-collapse:separate;">
    ${body}
  </table>`;
}

export function renderDataTable(
  headers: Array<{ label: string; align?: "left" | "right" | "center" }>,
  rows: string[][],
): string {
  const ths = headers
    .map(
      (h) =>
        `<th align="${h.align ?? "left"}" style="padding:9px 10px;background-color:#f7f8fa;border-bottom:1px solid #e7e9ee;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;">${escapeHtml(h.label)}</th>`,
    )
    .join("");

  const trs = rows
    .map((cells, rowIdx) => {
      const tds = cells
        .map(
          (cell, colIdx) =>
            `<td align="${headers[colIdx]?.align ?? "left"}" style="padding:9px 10px;font-size:12.5px;color:#22262f;font-variant-numeric:tabular-nums;${
              rowIdx > 0 ? "border-top:1px solid #eff1f4;" : ""
            }">${escapeHtml(cell)}</td>`,
        )
        .join("");
      return `<tr>${tds}</tr>`;
    })
    .join("");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;border:1px solid #e7e9ee;border-radius:10px;border-collapse:separate;overflow:hidden;">
    <thead><tr>${ths}</tr></thead>
    <tbody>${trs}</tbody>
  </table>`;
}

export function renderCallout(
  tone: "info" | "success" | "warning" | "danger",
  title: string,
  message: string,
): string {
  const palette: Record<"info" | "success" | "warning" | "danger", { bg: string; border: string; title: string; text: string }> = {
    info: { bg: "#eff6ff", border: "#bfdbfe", title: "#1e40af", text: "#1e3a8a" },
    success: { bg: "#ecfdf5", border: "#a7f3d0", title: "#065f46", text: "#047857" },
    warning: { bg: "#fffbeb", border: "#fde68a", title: "#92400e", text: "#b45309" },
    danger: { bg: "#fef2f2", border: "#fecaca", title: "#991b1b", text: "#b91c1c" },
  };
  const c = palette[tone];
  return `<div style="margin:18px 0;padding:12px 14px;background-color:${c.bg};border:1px solid ${c.border};border-radius:10px;">
    <div style="font-size:13px;font-weight:700;color:${c.title};margin-bottom:4px;">${escapeHtml(title)}</div>
    <div style="font-size:12.5px;line-height:1.5;color:${c.text};">${escapeHtml(message)}</div>
  </div>`;
}

export function renderBulletList(items: Array<{ title: string; detail: string }>): string {
  const rows = items
    .map(
      (item, idx) => `<tr>
        <td valign="top" width="24" style="padding:${idx === 0 ? "0" : "10px"} 8px 0 0;">
          <span style="display:inline-block;width:20px;height:20px;line-height:20px;text-align:center;border-radius:999px;background-color:#eefaf5;border:1px solid #ade3cc;color:#137657;font-size:11px;font-weight:700;">${idx + 1}</span>
        </td>
        <td valign="top" style="padding:${idx === 0 ? "0" : "10px"} 0 0 0;">
          <div style="font-size:13.5px;font-weight:600;color:#14171d;">${escapeHtml(item.title)}</div>
          <div style="font-size:12.5px;line-height:1.5;color:#4b5260;margin-top:2px;">${escapeHtml(item.detail)}</div>
        </td>
      </tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;">${rows}</table>`;
}
