import { createSupabaseServerClient } from "@/lib/supabase/server";

export const GUEST_ID_BUCKET = "guest-ids";
export const GUEST_ID_MAX_BYTES = 500 * 1024;

type StorageClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

const DATA_URL_PATTERN = /^data:(image\/(?:jpeg|jpg|webp));base64,(.*)$/i;

export interface DecodedImage {
  bytes: Uint8Array;
  contentType: "image/jpeg" | "image/webp";
}

/** Decode a data URL (or bare base64 string) and enforce the bucket's 500 KB cap. */
export function decodeGuestIdImage(raw: string): DecodedImage | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = DATA_URL_PATTERN.exec(trimmed);
  const base64 = (match ? match[2] : trimmed).replace(/\s/g, "");
  if (!base64) return null;

  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0 || buffer.length > GUEST_ID_MAX_BYTES) return null;

  return {
    bytes: new Uint8Array(buffer),
    contentType: match && match[1].toLowerCase() === "image/webp" ? "image/webp" : "image/jpeg",
  };
}

/**
 * Store a compressed KTP photo at `{property_id}/{guest_id}.jpg` in the private
 * bucket and record the object path on the guest. Upsert keeps a re-scan cheap.
 */
export async function saveGuestIdCard(
  supabase: StorageClient,
  propertyId: string,
  guestId: string,
  base64: string,
): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const decoded = decodeGuestIdImage(base64);
  if (!decoded) {
    return { ok: false, message: "Foto KTP tidak valid atau melebihi 500 KB." };
  }

  const path = `${propertyId}/${guestId}.jpg`;
  const { error: uploadError } = await supabase.storage.from(GUEST_ID_BUCKET).upload(path, decoded.bytes, {
    contentType: decoded.contentType,
    upsert: true,
    cacheControl: "3600",
  });
  if (uploadError) {
    return { ok: false, message: `Foto KTP gagal diunggah: ${uploadError.message}` };
  }

  const { error: updateError } = await supabase
    .from("guests")
    .update({ id_card_path: path })
    .eq("id", guestId)
    .eq("property_id", propertyId);
  if (updateError) {
    return { ok: false, message: `Foto KTP terunggah, path gagal disimpan: ${updateError.message}` };
  }

  return { ok: true, path };
}
