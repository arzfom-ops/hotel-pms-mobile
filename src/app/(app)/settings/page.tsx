import { requireModule, requireViewer } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { getPropertyTeam } from "@/lib/team";
import { SettingsClient } from "./settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const viewer = await requireViewer();
  requireModule(viewer, "settings");
  const data = await getSettings(viewer);
  const team = await getPropertyTeam(viewer, data.staff);
  return (
    <SettingsClient
      data={data}
      team={team}
      permissions={viewer.permissions}
      isDemo={viewer.isDemo}
    />
  );
}
