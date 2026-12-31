import { requireModule, requireViewer } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { getManageableProperties } from "@/lib/properties";
import { getPropertyTeam } from "@/lib/team";
import { SettingsClient } from "./settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const viewer = await requireViewer();
  requireModule(viewer, "settings");
  const data = await getSettings(viewer);
  const team = await getPropertyTeam(viewer, data.staff);
  const manageableProperties = viewer.isDemo ? [] : await getManageableProperties();
  return (
    <SettingsClient
      data={data}
      team={team}
      manageableProperties={manageableProperties}
      permissions={viewer.permissions}
      isDemo={viewer.isDemo}
    />
  );
}
