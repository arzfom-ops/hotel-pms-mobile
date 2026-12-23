import { requireModule, requireViewer } from "@/lib/auth";
import { getDashboard } from "@/lib/data";
import { toPublicProperty } from "@/lib/property";
import { todayInTz } from "@/lib/format";
import type { DashboardFilters } from "@/lib/selectors";
import { DashboardClient, type DashboardTabKey } from "./dashboard-client";

export const dynamic = "force-dynamic";

const TABS: DashboardTabKey[] = ["arrivals", "inHouse", "departures", "dirty"];

function isoDateOr(value: string | undefined, fallback: string): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    return value;
  }
  return fallback;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    new?: string;
    tab?: string;
    arrival?: string;
    inhouse?: string;
    departure?: string;
    upcoming?: string;
  }>;
}) {
  const [viewer, params] = await Promise.all([requireViewer(), searchParams]);
  requireModule(viewer, "today");

  const today = viewer.property.current_business_date || todayInTz(viewer.property.timezone);
  const filters: DashboardFilters = {
    arrivals: {
      date: isoDateOr(params.arrival, today),
      upcoming: params.upcoming === "1",
    },
    inHouse: { date: isoDateOr(params.inhouse, today) },
    departures: { date: isoDateOr(params.departure, today) },
  };
  const initialTab = TABS.find((tab) => tab === params.tab) ?? "arrivals";

  const data = await getDashboard(viewer, filters);
  return (
    <DashboardClient
      data={{ ...data, property: toPublicProperty(data.property) }}
      permissions={viewer.permissions}
      initialBookingOpen={params.new === "1"}
      initialTab={initialTab}
    />
  );
}
