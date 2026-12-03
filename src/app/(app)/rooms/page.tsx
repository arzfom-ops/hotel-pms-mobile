import { requireModule, requireViewer } from "@/lib/auth";
import { getDashboard, getRooms } from "@/lib/data";
import { RoomsClient } from "./rooms-client";

export const dynamic = "force-dynamic";

export default async function RoomsPage() {
  const viewer = await requireViewer();
  requireModule(viewer, "rooms");
  const [data, bookingData] = await Promise.all([getRooms(viewer), getDashboard(viewer)]);
  return (
    <RoomsClient
      data={data}
      permissions={viewer.permissions}
      property={viewer.property}
      bookingData={bookingData}
    />
  );
}
