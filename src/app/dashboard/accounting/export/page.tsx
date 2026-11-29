import { requirePagePermission } from "@/server/rbac";
import { CaExportClient } from "./CaExportClient";

export const metadata = {
  title: "CA Month-End Pack | MediFlow",
};

export default async function CaExportPage() {
  await requirePagePermission("report.export");
  return <CaExportClient />;
}
