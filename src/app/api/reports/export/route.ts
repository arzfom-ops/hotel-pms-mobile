import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { getReport } from "@/lib/data";
import { can } from "@/lib/permissions";
import { REPORT_MODULES, reportFileName, reportToCsv } from "@/lib/csv";
import { addDays, todayInTz } from "@/lib/format";
import type { ReportModule } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await getViewer();
  if (!viewer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(viewer.permissions, "reports.export")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const today = todayInTz(viewer.property.timezone);
  const moduleParam = url.searchParams.get("module") ?? "occupancy";
  const reportModule = (REPORT_MODULES.find((item) => item.key === moduleParam)?.key ??
    "occupancy") as ReportModule;
  const from = url.searchParams.get("from") ?? addDays(today, -29);
  const to = url.searchParams.get("to") ?? today;

  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(from) || !datePattern.test(to) || to < from) {
    return NextResponse.json({ error: "Invalid date range" }, { status: 400 });
  }

  try {
    const report = await getReport(viewer, reportModule, from, to);
    return new NextResponse(reportToCsv(report), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${reportFileName(reportModule, from, to)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to build report" },
      { status: 500 },
    );
  }
}
