"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
} from "lucide-react";
import {
  resendEmailLogAction,
  saveEmailSettingsAction,
  sendTestEmailAction,
} from "@/app/actions/email-settings";

interface EmailLogRow {
  id: string;
  toEmail: string;
  subject: string;
  template: string;
  status: string;
  messageId: string | null;
  error: string | null;
  createdAt: Date | string;
}

interface InitialData {
  smtpConfigured: boolean;
  tenantName: string;
  tenantEmail: string;
  config: {
    autoReceipt: boolean;
    autoPo: boolean;
    autoShiftZReport: boolean;
    autoOwnerDigest: boolean;
    replyToEmail: string;
    isCustomSmtpActive: boolean;
    customSmtpHost: string;
    customSmtpPort: number;
    customSmtpSecure: boolean;
    customSmtpUser: string;
    customSmtpFrom: string;
    hasCustomSmtpPass: boolean;
  };
  logs: EmailLogRow[];
}

export function EmailSettingsClient({ initialData }: { initialData: InitialData }) {
  const router = useRouter();
  const [autoReceipt, setAutoReceipt] = useState(initialData.config.autoReceipt);
  const [autoPo, setAutoPo] = useState(initialData.config.autoPo);
  const [autoShiftZReport, setAutoShiftZReport] = useState(initialData.config.autoShiftZReport);
  const [autoOwnerDigest, setAutoOwnerDigest] = useState(initialData.config.autoOwnerDigest);
  const [replyToEmail, setReplyToEmail] = useState(
    initialData.config.replyToEmail || initialData.tenantEmail,
  );

  const [isCustomSmtpActive, setIsCustomSmtpActive] = useState(
    initialData.config.isCustomSmtpActive,
  );
  const [customSmtpHost, setCustomSmtpHost] = useState(initialData.config.customSmtpHost);
  const [customSmtpPort, setCustomSmtpPort] = useState(String(initialData.config.customSmtpPort));
  const [customSmtpSecure, setCustomSmtpSecure] = useState(initialData.config.customSmtpSecure);
  const [customSmtpUser, setCustomSmtpUser] = useState(initialData.config.customSmtpUser);
  const [customSmtpPass, setCustomSmtpPass] = useState("");
  const [customSmtpFrom, setCustomSmtpFrom] = useState(initialData.config.customSmtpFrom);

  const [saving, setSaving] = useState(false);
  const [testEmail, setTestEmail] = useState(initialData.tenantEmail);
  const [testing, setTesting] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const res = await saveEmailSettingsAction({
      autoReceipt,
      autoPo,
      autoShiftZReport,
      autoOwnerDigest,
      replyToEmail,
      isCustomSmtpActive,
      customSmtpHost,
      customSmtpPort: parseInt(customSmtpPort || "587", 10) || 587,
      customSmtpSecure,
      customSmtpUser,
      customSmtpPass: customSmtpPass || undefined,
      customSmtpFrom,
    });
    setSaving(false);
    if (!res.success) {
      setNotice({ type: "err", text: res.error || "Failed to save email settings" });
      return;
    }
    setCustomSmtpPass("");
    setNotice({ type: "ok", text: "Email settings saved." });
    router.refresh();
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmail.trim()) return;
    setTesting(true);
    setNotice(null);
    const res = await sendTestEmailAction(testEmail);
    setTesting(false);
    if (!res.success) {
      setNotice({ type: "err", text: res.error || "Test email failed" });
      return;
    }
    setNotice({
      type: "ok",
      text:
        res.mode === "preview"
          ? `Test email logged in preview mode (configure SMTP_HOST or Custom SMTP to deliver live).`
          : `Test email sent to ${testEmail.trim()}.`,
    });
    router.refresh();
  };

  const handleResend = async (logId: string) => {
    setResendingId(logId);
    setNotice(null);
    const res = await resendEmailLogAction(logId);
    setResendingId(null);
    if (!res.success) {
      setNotice({ type: "err", text: res.error || "Resend failed" });
      return;
    }
    setNotice({ type: "ok", text: "Email resent." });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={
            notice.type === "err"
              ? "alert-error"
              : "flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800"
          }
        >
          {notice.type === "err" ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleSave} className="lg:col-span-2 space-y-6">
          {/* Automation Toggles */}
          <div className="card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-ink-150 pb-3">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-brand-600" />
                <h2 className="text-[14px] font-semibold text-ink-900">Automated Email Triggers</h2>
              </div>
              <span
                className={`badge ${
                  initialData.smtpConfigured || isCustomSmtpActive ? "badge-success" : "badge-warning"
                }`}
              >
                {isCustomSmtpActive
                  ? "Custom SMTP Active"
                  : initialData.smtpConfigured
                    ? "Platform SMTP Active"
                    : "Preview Mode (No SMTP)"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  label: "Auto-email Customer GST Receipts",
                  hint: "Attach PDF + 90-day link when customer has an email.",
                  checked: autoReceipt,
                  onChange: setAutoReceipt,
                },
                {
                  label: "Auto-email Supplier Purchase Orders",
                  hint: "Send itemized PO + PDF when marked Sent.",
                  checked: autoPo,
                  onChange: setAutoPo,
                },
                {
                  label: "Email Shift Z-Report on Close",
                  hint: "Send cash tally & variance report to owner email.",
                  checked: autoShiftZReport,
                  onChange: setAutoShiftZReport,
                },
                {
                  label: "Daily Store Alerts Digest",
                  hint: "Morning summary of low stock, expiry & Udhaar.",
                  checked: autoOwnerDigest,
                  onChange: setAutoOwnerDigest,
                },
              ].map((item) => (
                <label
                  key={item.label}
                  className="flex items-start gap-2.5 rounded-lg border border-ink-150 p-3 hover:bg-ink-50/50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.onChange(e.target.checked)}
                    className="checkbox mt-0.5"
                  />
                  <div>
                    <div className="text-[13px] font-medium text-ink-900">{item.label}</div>
                    <div className="text-[11.5px] text-ink-500 mt-0.5">{item.hint}</div>
                  </div>
                </label>
              ))}
            </div>

            <div>
              <label className="label" htmlFor="reply-to-email">
                Default Reply-To Email
              </label>
              <input
                id="reply-to-email"
                type="email"
                value={replyToEmail}
                onChange={(e) => setReplyToEmail(e.target.value)}
                placeholder="pharmacy@example.com"
                className="input max-w-md"
              />
              <p className="hint">
                Replies from customers and suppliers will go directly to this address.
              </p>
            </div>
          </div>

          {/* Optional Custom SMTP */}
          <div className="card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-ink-150 pb-3">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-ink-600" />
                <div>
                  <h2 className="text-[14px] font-semibold text-ink-900">Custom Store SMTP (Optional)</h2>
                  <p className="text-[12px] text-ink-500">
                    Override the platform mailer with your own Gmail / Google Workspace / Zoho SMTP.
                  </p>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-ink-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isCustomSmtpActive}
                  onChange={(e) => setIsCustomSmtpActive(e.target.checked)}
                  className="checkbox"
                />
                Enable
              </label>
            </div>

            {isCustomSmtpActive && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">SMTP Host</label>
                  <input
                    type="text"
                    value={customSmtpHost}
                    onChange={(e) => setCustomSmtpHost(e.target.value)}
                    placeholder="smtp.gmail.com"
                    className="input"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label">Port</label>
                    <input
                      type="number"
                      value={customSmtpPort}
                      onChange={(e) => setCustomSmtpPort(e.target.value)}
                      className="input font-mono"
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 text-xs text-ink-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={customSmtpSecure}
                        onChange={(e) => setCustomSmtpSecure(e.target.checked)}
                        className="checkbox"
                      />
                      SSL/TLS (465)
                    </label>
                  </div>
                </div>
                <div>
                  <label className="label">SMTP Username</label>
                  <input
                    type="text"
                    value={customSmtpUser}
                    onChange={(e) => setCustomSmtpUser(e.target.value)}
                    placeholder="you@gmail.com"
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">
                    SMTP Password / App Password{" "}
                    {initialData.config.hasCustomSmtpPass && (
                      <span className="text-emerald-600 font-normal">(saved)</span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={customSmtpPass}
                    onChange={(e) => setCustomSmtpPass(e.target.value)}
                    placeholder={
                      initialData.config.hasCustomSmtpPass ? "Leave blank to keep existing" : "App Password"
                    }
                    className="input"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">Sender From Header</label>
                  <input
                    type="text"
                    value={customSmtpFrom}
                    onChange={(e) => setCustomSmtpFrom(e.target.value)}
                    placeholder='City Medicos <you@gmail.com>'
                    className="input"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Passwords are encrypted at rest with AES-256-GCM.
              </span>
              <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                {saving ? "Saving..." : "Save Email Settings"}
              </button>
            </div>
          </div>
        </form>

        {/* Send Test Email Card */}
        <div className="space-y-6">
          <form onSubmit={handleSendTest} className="card p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-ink-150 pb-3">
              <Send className="h-4 w-4 text-brand-600" />
              <div>
                <h2 className="text-[14px] font-semibold text-ink-900">Send Test Email</h2>
                <p className="text-[12px] text-ink-500">Verify live SMTP &amp; email layout</p>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="test-email-to">
                Recipient Email
              </label>
              <input
                id="test-email-to"
                type="email"
                required
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="owner@pharmacy.in"
                className="input"
              />
            </div>
            <button type="submit" disabled={testing} className="btn btn-secondary w-full">
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {testing ? "Sending..." : "Send Test Email"}
            </button>
          </form>
        </div>
      </div>

      {/* Delivery Logs */}
      <div className="card overflow-hidden">
        <div className="card-header">
          <h2 className="card-title">Recent Email Delivery Log</h2>
          <span className="text-xs text-ink-500">Last {initialData.logs.length} outbound emails</span>
        </div>
        {initialData.logs.length > 0 ? (
          <div className="table-scroll-container">
            <table className="data-table min-w-[760px]">
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Subject</th>
                  <th>Template</th>
                  <th>Status</th>
                  <th>Sent At</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {initialData.logs.map((log) => (
                  <tr key={log.id}>
                    <td className="font-mono text-xs text-ink-800">{log.toEmail}</td>
                    <td>
                      <div className="text-xs font-medium text-ink-900 truncate max-w-[260px]" title={log.subject}>
                        {log.subject}
                      </div>
                      {log.error && (
                        <div className="text-[11px] text-red-600 truncate max-w-[260px]" title={log.error}>
                          {log.error}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className="badge badge-neutral font-mono text-[10.5px]">{log.template}</span>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          log.status === "sent"
                            ? "badge-success"
                            : log.status === "failed"
                              ? "badge-danger"
                              : "badge-warning"
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="text-xs text-ink-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString("en-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        disabled={resendingId === log.id}
                        onClick={() => void handleResend(log.id)}
                        className="btn btn-ghost btn-xs"
                      >
                        <RefreshCw className={`h-3 w-3 ${resendingId === log.id ? "animate-spin" : ""}`} />
                        Resend
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-sm text-ink-500">
            No emails logged yet. Send a test email above to verify delivery.
          </div>
        )}
      </div>
    </div>
  );
}
