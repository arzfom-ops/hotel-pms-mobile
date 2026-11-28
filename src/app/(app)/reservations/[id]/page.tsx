import { notFound, redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { getFolio } from "@/lib/data";
import { can } from "@/lib/permissions";
import { FolioClient } from "./folio-client";

export const dynamic = "force-dynamic";

export default async function FolioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const viewer = await requireViewer();
  if (
    !can(viewer.permissions, "today") &&
    !can(viewer.permissions, "finance") &&
    !can(viewer.permissions, "rooms")
  ) {
    redirect("/dashboard");
  }

  const [{ id }, query] = await Promise.all([params, searchParams]);
  const folio = await getFolio(viewer, id);
  if (!folio) notFound();

  return <FolioClient folio={folio} permissions={viewer.permissions} created={query.created === "1"} />;
}
