import { requireModule, requireViewer } from "@/lib/auth";
import { getRooms } from "@/lib/data";
import { RoomsClient } from "./rooms-client";

export const dynamic = "force-dynamic";

export default async function RoomsPage() {
  const viewer = await requireViewer();
  requireModule(viewer, "rooms");
  const data = await getRooms(viewer);
  return <RoomsClient data={data} permissions={viewer.permissions} property={viewer.property} />;
}
