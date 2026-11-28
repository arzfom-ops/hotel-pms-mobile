import { requireModule, requireViewer } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { SettingsClient } from "./settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const viewer = await requireViewer();
  requireModule(viewer, "settings");
  const data = await getSettings(viewer);
  return (
    <SettingsClient
      data={data}
      permissions={viewer.permissions}
      isDemo={viewer.isDemo}
    />
  );
}
