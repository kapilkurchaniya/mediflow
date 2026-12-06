import type { OutboxType } from "../outbox";
import { handleWhatsAppReceipt } from "./whatsapp-receipt";
import { handleWhatsAppPaymentReminder } from "./payment-reminder";
import { handleSmsSend } from "./sms-send";
import { handleReminderSend } from "./reminder-send";
import { handleGstDocRetry } from "./gst-doc-retry";
import { handleEInvoiceGenerate } from "./einvoice-generate";
import { handleEmailSend } from "./email-send";

export const handlers: Record<
  OutboxType,
  (event: { tenantId: string; payload: Record<string, unknown> }) => Promise<void>
> = {
  "whatsapp.receipt": handleWhatsAppReceipt,
  "whatsapp.payment_reminder": handleWhatsAppPaymentReminder,
  "sms.send": handleSmsSend,
  "reminder.send": handleReminderSend,
  "gst.doc_retry": handleGstDocRetry,
  "einvoice.generate": handleEInvoiceGenerate,
  "email.send": handleEmailSend,
};
