import { requireModule, requireViewer } from "@/lib/auth";
import { getDashboard } from "@/lib/data";
import { DashboardClient } from "./dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const viewer = await requireViewer();
  requireModule(viewer, "today");
  const [data, params] = await Promise.all([getDashboard(viewer), searchParams]);
  return (
    <DashboardClient
      data={data}
      permissions={viewer.permissions}
      initialBookingOpen={params.new === "1"}
    />
  );
}
