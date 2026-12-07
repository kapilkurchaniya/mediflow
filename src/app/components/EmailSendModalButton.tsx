"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Loader2, Mail, Send, X } from "lucide-react";
import { useKeyScope } from "@/lib/keyboard/KeyboardProvider";

export function EmailSendModalButton({
  buttonLabel = "Email",
  buttonClassName = "btn btn-secondary",
  title,
  description,
  defaultEmail = "",
  onSend,
}: {
  buttonLabel?: string;
  buttonClassName?: string;
  title: string;
  description?: string;
  defaultEmail?: string;
  onSend: (email: string) => Promise<{ success: boolean; mode?: string; error?: string }>;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={buttonClassName}
        title={title}
      >
        <Mail className="h-4 w-4 shrink-0" />
        <span>{buttonLabel}</span>
      </button>

      {isOpen && typeof document !== "undefined" && (
        <EmailSendDialog
          title={title}
          description={description}
          defaultEmail={defaultEmail}
          onSend={onSend}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

function EmailSendDialog({
  title,
  description,
  defaultEmail,
  onSend,
  onClose,
}: {
  title: string;
  description?: string;
  defaultEmail: string;
  onSend: (email: string) => Promise<{ success: boolean; mode?: string; error?: string }>;
  onClose: () => void;
}) {
  useKeyScope("modal", true);
  const [email, setEmail] = useState(defaultEmail);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSending(true);
    setError(null);
    setSentMessage(null);
    try {
      const res = await onSend(email.trim());
      if (!res.success) {
        setError(res.error || "Failed to send email");
      } else {
        setSentMessage(
          res.mode === "preview"
            ? `Email prepared for ${email.trim()} (SMTP preview logged).`
            : `Email sent to ${email.trim()}.`,
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to send email");
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !sending) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="card w-full max-w-md overflow-hidden shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-ink-150 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-ink-900">{title}</h3>
            {description && <p className="text-xs text-ink-500 mt-0.5">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="alert-error text-xs">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {sentMessage && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{sentMessage}</span>
            </div>
          )}

          <div>
            <label className="label" htmlFor="manual-email-recipient">
              Recipient Email
            </label>
            <input
              id="manual-email-recipient"
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="input"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn btn-ghost btn-sm" disabled={sending}>
              {sentMessage ? "Done" : "Cancel"}
            </button>
            <button type="submit" disabled={sending} className="btn btn-primary btn-sm">
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {sending ? "Sending..." : "Send Email"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
