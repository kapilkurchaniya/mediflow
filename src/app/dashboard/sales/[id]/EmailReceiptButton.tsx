"use client";

import { emailSaleReceiptAction } from "@/app/actions/sales";
import { EmailSendModalButton } from "@/app/components/EmailSendModalButton";

export function EmailReceiptButton({
  saleId,
  invoiceNo,
  defaultEmail = "",
}: {
  saleId: string;
  invoiceNo?: string | null;
  defaultEmail?: string;
}) {
  return (
    <EmailSendModalButton
      buttonLabel="Email Receipt"
      buttonClassName="btn btn-secondary"
      title={`Email Invoice ${invoiceNo || ""}`}
      description="Sends a branded GST summary + PDF attachment."
      defaultEmail={defaultEmail}
      onSend={(email) => emailSaleReceiptAction({ saleId, email })}
    />
  );
}
