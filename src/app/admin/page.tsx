import { AdminDashboard } from "./admin-client";
import { getAdminOverview, requirePlatformAdmin, type AdminOverview } from "@/lib/platform-admin";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const admin = await requirePlatformAdmin();

  let overview: AdminOverview | null = null;
  let loadError: string | null = null;

  if (!isSupabaseConfigured()) {
    loadError = "Supabase belum dikonfigurasi, jadi data partner tidak bisa dimuat.";
  } else {
    try {
      overview = await getAdminOverview();
    } catch (error) {
      loadError =
        error instanceof Error
          ? `Gagal memuat data partner: ${error.message}. Pastikan migrasi 0016_saas_platform_admin.sql sudah dijalankan.`
          : "Gagal memuat data partner.";
    }
  }

  return (
    <AdminDashboard
      adminName={admin.fullName ?? admin.email ?? "Pemilik Sistem"}
      kpi={
        overview?.kpi ?? {
          totalProperties: 0,
          activeProperties: 0,
          trialProperties: 0,
          suspendedProperties: 0,
          totalRooms: 0,
          mrr: 0,
          dueSoon: 0,
        }
      }
      properties={overview?.properties ?? []}
      loadError={loadError}
    />
  );
}
