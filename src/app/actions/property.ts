"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { DEMO_MESSAGE, type ActionState } from "./_context";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Switches the branch every module reads. The RPC verifies an active membership
 * and rewrites the legacy `staff` row, so Today, Rooms, Finance, Reports and
 * Settings all follow the selection after a single router.refresh().
 */
export async function switchActiveProperty(propertyId: string): Promise<ActionState> {
  if (!isSupabaseConfigured()) return { ok: false, message: DEMO_MESSAGE };

  const viewer = await getViewer();
  if (!viewer) return { ok: false, message: "Sesi berakhir. Silakan login ulang." };
  if (viewer.isDemo) return { ok: false, message: DEMO_MESSAGE };
  if (!UUID_PATTERN.test(propertyId)) return { ok: false, message: "Properti tidak ditemukan." };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("switch_active_property", { p_property_id: propertyId });
  if (error) {
    return {
      ok: false,
      message: error.message.includes("FORBIDDEN")
        ? "Anda tidak punya akses aktif ke properti ini."
        : error.message,
    };
  }

  const name = (data as { name?: string } | null)?.name ?? "properti";
  revalidatePath("/", "layout");
  return { ok: true, message: `Beralih ke ${name}.` };
}
