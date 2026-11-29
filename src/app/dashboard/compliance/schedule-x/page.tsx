import React from "react";
import { getComplianceOverview, getDispensingLogs } from "@/app/actions/compliance";
import { ComplianceRegisterView } from "../ComplianceRegisterView";
import { requirePagePermission } from "@/server/rbac";

export const metadata = {
  title: "Schedule X Register | MediFlow",
  description: "Statutory inspection register for Schedule X psychotropic substances under Drugs and Cosmetics Rules.",
};

export default async function ScheduleXPage() {
  await requirePagePermission("report.view");
  const [stats, logs] = await Promise.all([
    getComplianceOverview(),
    getDispensingLogs({ registerType: "schedule_x", limit: 100 }),
  ]);

  return (
    <ComplianceRegisterView
      initialStats={stats}
      initialLogs={logs}
      defaultRegister="schedule_x"
    />
  );
}
