import { requirePagePermission } from "@/server/rbac";
import { ComplianceExportClient } from "./ComplianceExportClient";

export const metadata = {
  title: "Drug Inspector Compliance Pack | MediFlow",
};

export default async function DrugInspectorExportPage() {
  await requirePagePermission("report.view");
  return <ComplianceExportClient />;
}
