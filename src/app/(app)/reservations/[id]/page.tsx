import { notFound, redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { getFolio } from "@/lib/data";
import { can } from "@/lib/permissions";
import { toPublicProperty } from "@/lib/property";
import { FolioClient } from "./folio-client";

export const dynamic = "force-dynamic";

export default async function FolioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; checkin?: string }>;
}) {
  const [viewer, { id }, query] = await Promise.all([requireViewer(), params, searchParams]);
  if (
    !can(viewer.permissions, "today") &&
    !can(viewer.permissions, "finance") &&
    !can(viewer.permissions, "rooms")
  ) {
    redirect("/dashboard");
  }

  const folio = await getFolio(viewer, id);
  if (!folio) notFound();

  return (
    <FolioClient
      folio={{ ...folio, property: toPublicProperty(folio.property) }}
      permissions={viewer.permissions}
      isOwner={viewer.role.is_system_owner}
      created={query.created === "1"}
      checkin={query.checkin === "1"}
    />
  );
}
