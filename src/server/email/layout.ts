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

const BADGE_STYLES: Record<EmailBadgeTone, { accent: string }> = {
  brand: { accent: "#0f766e" },
  info: { accent: "#2563eb" },
  success: { accent: "#059669" },
  warning: { accent: "#d97706" },
  danger: { accent: "#dc2626" },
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
  const safeBrandContext = opts.brandContext ? escapeHtml(opts.brandContext) : "";
  const safeFooterNote = opts.footerNote
    ? escapeHtml(opts.footerNote)
    : "Sent from your MediFlow pharmacy workspace.";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <div style="max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#f8fafc;mso-hide:all;">
    ${safePreheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="580" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:580px;">
          <!-- Header -->
          <tr>
            <td style="padding:0 4px 14px 4px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" style="vertical-align:middle;font-size:16px;font-weight:700;letter-spacing:-0.02em;color:#0f172a;">
                    <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background-color:#0f766e;margin-right:8px;vertical-align:middle;"></span>MediFlow
                  </td>
                  ${
                    safeBrandContext
                      ? `<td align="right" style="vertical-align:middle;font-size:12px;font-weight:500;color:#64748b;">
                          ${safeBrandContext}
                        </td>`
                      : ""
                  }
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Card -->
          <tr>
            <td style="background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:30px 28px;">
              ${
                opts.badge
                  ? `<div style="margin:0 0 6px 0;font-size:12px;font-weight:600;color:${badgeStyle.accent};">
                      ${escapeHtml(opts.badge)}
                    </div>`
                  : ""
              }
              <h1 style="margin:0 0 6px 0;font-size:21px;line-height:1.3;font-weight:700;color:#0f172a;letter-spacing:-0.015em;">
                ${safeTitle}
              </h1>
              ${
                safeSubtitle
                  ? `<p style="margin:0 0 20px 0;font-size:14px;line-height:1.55;color:#475569;">${safeSubtitle}</p>`
                  : `<div style="height:12px;"></div>`
              }

              ${opts.bodyHtml}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 8px 0 8px;text-align:left;">
              <p style="margin:0 0 4px 0;font-size:12px;line-height:1.5;color:#64748b;">
                ${safeFooterNote}
              </p>
              <p style="margin:0;font-size:11.5px;line-height:1.5;color:#94a3b8;">
                MediFlow &middot; Pharmacy Operations &amp; GST Accounting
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
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 16px 0;">
    <tr>
      <td align="left">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td align="center" bgcolor="#0f766e" style="border-radius:7px;">
              <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 20px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:7px;background-color:#0f766e;">
                ${safeLabel}
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding-top:10px;font-size:11.5px;line-height:1.5;color:#64748b;word-break:break-all;">
        Or open this link: <a href="${safeUrl}" style="color:#0f766e;text-decoration:underline;">${safeUrl}</a>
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
        <td style="padding:9px 14px;font-size:13px;color:#475569;${
          idx > 0 ? "border-top:1px solid #f1f5f9;" : ""
        }">${escapeHtml(r.label)}</td>
        <td align="right" style="padding:9px 14px;font-size:13.5px;color:#0f172a;font-variant-numeric:tabular-nums;${
          r.bold ? "font-weight:700;" : "font-weight:500;"
        }${idx > 0 ? "border-top:1px solid #f1f5f9;" : ""}">${escapeHtml(r.value)}</td>
      </tr>`,
    )
    .join("");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;">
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
        `<th align="${h.align ?? "left"}" style="padding:9px 12px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:11.5px;font-weight:600;color:#475569;">${escapeHtml(h.label)}</th>`,
    )
    .join("");

  const trs = rows
    .map((cells, rowIdx) => {
      const tds = cells
        .map(
          (cell, colIdx) =>
            `<td align="${headers[colIdx]?.align ?? "left"}" style="padding:9px 12px;font-size:12.5px;color:#1e293b;font-variant-numeric:tabular-nums;${
              rowIdx > 0 ? "border-top:1px solid #f1f5f9;" : ""
            }">${escapeHtml(cell)}</td>`,
        )
        .join("");
      return `<tr>${tds}</tr>`;
    })
    .join("");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;overflow:hidden;">
    <thead><tr>${ths}</tr></thead>
    <tbody>${trs}</tbody>
  </table>`;
}

export function renderCallout(
  tone: "info" | "success" | "warning" | "danger",
  title: string,
  message: string,
): string {
  const palette: Record<
    "info" | "success" | "warning" | "danger",
    { bg: string; border: string; title: string; text: string }
  > = {
    info: { bg: "#f8fafc", border: "#e2e8f0", title: "#0f172a", text: "#475569" },
    success: { bg: "#f0fdf4", border: "#bbf7d0", title: "#166534", text: "#15803d" },
    warning: { bg: "#fffbeb", border: "#fde68a", title: "#92400e", text: "#b45309" },
    danger: { bg: "#fef2f2", border: "#fecaca", title: "#991b1b", text: "#b91c1c" },
  };
  const c = palette[tone];
  return `<div style="margin:16px 0;padding:12px 14px;background-color:${c.bg};border:1px solid ${c.border};border-radius:8px;">
    <div style="font-size:13px;font-weight:600;color:${c.title};margin-bottom:3px;">${escapeHtml(title)}</div>
    <div style="font-size:12.5px;line-height:1.5;color:${c.text};">${escapeHtml(message)}</div>
  </div>`;
}

export function renderBulletList(items: Array<{ title: string; detail: string }>): string {
  const rows = items
    .map(
      (item, idx) => `<tr>
        <td valign="top" width="22" style="padding:${idx === 0 ? "0" : "10px"} 8px 0 0;font-size:12.5px;font-weight:600;color:#64748b;font-variant-numeric:tabular-nums;">
          ${idx + 1}.
        </td>
        <td valign="top" style="padding:${idx === 0 ? "0" : "10px"} 0 0 0;">
          <div style="font-size:13px;font-weight:600;color:#0f172a;">${escapeHtml(item.title)}</div>
          <div style="font-size:12.5px;line-height:1.5;color:#475569;margin-top:2px;">${escapeHtml(item.detail)}</div>
        </td>
      </tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0;">${rows}</table>`;
}
