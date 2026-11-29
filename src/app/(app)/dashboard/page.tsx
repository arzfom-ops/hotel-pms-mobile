import { requireModule, requireViewer } from "@/lib/auth";
import { getDashboard } from "@/lib/data";
import { DashboardClient } from "./dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const [viewer, params] = await Promise.all([requireViewer(), searchParams]);
  requireModule(viewer, "today");
  const data = await getDashboard(viewer);
  return (
    <DashboardClient
      data={data}
      permissions={viewer.permissions}
      initialBookingOpen={params.new === "1"}
    />
  );
}
