import { PageHeader } from "@/app/components/ui";
import { requirePagePermission } from "@/server/rbac";
import { getEmailSettingsAction } from "@/app/actions/email-settings";
import { EmailSettingsClient } from "./EmailSettingsClient";

export const metadata = { title: "Email & SMTP Settings" };

export default async function EmailSettingsPage() {
  await requirePagePermission("settings.manage");
  const initialData = await getEmailSettingsAction();

  return (
    <div className="page space-y-6">
      <PageHeader
        backHref="/dashboard/settings"
        eyebrow="Communications"
        title="Email & SMTP Settings"
        description="Control automated customer receipts, supplier POs, shift Z-Reports, custom SMTP, and delivery logs."
      />

      <EmailSettingsClient initialData={initialData} />
    </div>
  );
}
