import { requireModule, requireViewer } from "@/lib/auth";
import { getReport } from "@/lib/data";
import { addDays, todayInTz } from "@/lib/format";
import type { ReportModule } from "@/lib/types";
import { REPORT_MODULES } from "@/lib/csv";
import { ReportsClient } from "./reports-client";

export const dynamic = "force-dynamic";

const VALID_MODULES = REPORT_MODULES.map((item) => item.key);

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ module?: string; from?: string; to?: string }>;
}) {
  const [viewer, params] = await Promise.all([requireViewer(), searchParams]);
  requireModule(viewer, "reports");

  const today = todayInTz(viewer.property.timezone);
  const to = params.to ?? today;
  const from = params.from ?? addDays(today, -29);
  const reportModule = (VALID_MODULES.find((item) => item === params.module) ?? "occupancy") as ReportModule;

  const report = await getReport(viewer, reportModule, from, to);
  return <ReportsClient report={report} permissions={viewer.permissions} today={today} />;
}
