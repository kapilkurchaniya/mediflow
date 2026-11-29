import { listApiKeys } from "@/app/actions/api-keys";
import { requirePagePermission } from "@/server/rbac";
import { ApiKeysClient } from "./ApiKeysClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "API Keys — MediFlow Settings",
  description: "Manage machine-to-machine API keys for external integrations.",
};

export default async function ApiKeysPage() {
  await requirePagePermission("settings.manage");
  const keys = await listApiKeys();
  return <ApiKeysClient initialKeys={keys} />;
}
