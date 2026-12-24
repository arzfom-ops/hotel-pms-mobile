"use server";

import { GUEST_ID_BUCKET } from "@/lib/guest-id";
import { actionContext } from "./_context";

export interface IdCardUrlResult {
  ok: boolean;
  url?: string;
  message?: string;
}

/** Short-lived (300s) signed URL for the private KTP object of one guest. */
export async function getGuestIdCardUrl(guestId: string): Promise<IdCardUrlResult> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const { data: guest } = await supabase
    .from("guests")
    .select("id, id_card_path")
    .eq("id", guestId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!guest?.id_card_path) {
    return { ok: false, message: "Belum ada foto KTP tersimpan untuk tamu ini." };
  }

  const { data, error } = await supabase.storage
    .from(GUEST_ID_BUCKET)
    .createSignedUrl(guest.id_card_path as string, 300);
  if (error || !data?.signedUrl) {
    return { ok: false, message: `Gagal membuka foto KTP: ${error?.message ?? "unknown"}` };
  }

  return { ok: true, url: data.signedUrl, message: "Tautan KTP berlaku 5 menit." };
}
