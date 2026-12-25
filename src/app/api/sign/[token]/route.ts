import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  GUEST_SIGNATURE_BUCKET,
  GUEST_SIGNATURE_MAX_BYTES,
  decodeSignaturePng,
  signaturePathFor,
} from "@/lib/signature";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 200 KB of PNG is ~273 KB of base64; anything larger is rejected before decoding.
const MAX_PAYLOAD_LENGTH = Math.ceil(GUEST_SIGNATURE_MAX_BYTES * 1.4);

function fail(message: string, status: number) {
  return NextResponse.json({ ok: false, message }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Public guest signing endpoint. The QR token is the only credential, so every
 * field is re-validated here and again inside complete_guest_signature().
 */
export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!UUID_PATTERN.test(token)) {
    return fail("Link tanda tangan tidak valid.", 404);
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return fail("Layanan tanda tangan belum dikonfigurasi. Hubungi resepsionis.", 503);
  }

  const body = (await request.json().catch(() => null)) as { signature?: unknown } | null;
  const rawSignature = body?.signature;
  if (typeof rawSignature !== "string" || rawSignature.length > MAX_PAYLOAD_LENGTH) {
    return fail("Tanda tangan tidak valid atau melebihi 200 KB.", 400);
  }

  const bytes = decodeSignaturePng(rawSignature);
  if (!bytes) {
    return fail("Tanda tangan tidak valid atau melebihi 200 KB.", 400);
  }

  const { data: reservation, error: lookupError } = await admin
    .from("reservations")
    .select("id, property_id, status, signature_token_expires_at")
    .eq("signature_token", token)
    .maybeSingle();

  if (lookupError) {
    return fail("Tanda tangan gagal diproses. Coba lagi.", 500);
  }
  if (!reservation) {
    return fail("Link tanda tangan tidak valid atau sudah dipakai.", 404);
  }
  if (reservation.status !== "CONFIRMED") {
    return fail("Reservasi ini tidak dapat ditandatangani lagi.", 409);
  }
  const expiresAt = reservation.signature_token_expires_at
    ? new Date(reservation.signature_token_expires_at as string).getTime()
    : 0;
  if (expiresAt <= Date.now()) {
    return fail("Link tanda tangan sudah kedaluwarsa. Minta QR baru ke resepsionis.", 410);
  }

  const path = signaturePathFor(reservation.property_id as string, reservation.id as string);
  const { error: uploadError } = await admin.storage
    .from(GUEST_SIGNATURE_BUCKET)
    .upload(path, bytes, { contentType: "image/png", upsert: true, cacheControl: "60" });
  if (uploadError) {
    return fail("Tanda tangan gagal diunggah. Coba lagi.", 500);
  }

  const { data: completed, error: rpcError } = await admin.rpc("complete_guest_signature", {
    p_token: token,
    p_signature_path: path,
  });

  if (rpcError || !(completed as { ok?: boolean } | null)?.ok) {
    // Keep the object: a concurrent request may have just completed with the
    // same deterministic path, and deleting it would erase that valid signature.
    return fail("Link tanda tangan tidak valid atau sudah kedaluwarsa.", 409);
  }

  return NextResponse.json(
    { ok: true, message: "Tanda tangan berhasil disimpan." },
    { headers: { "Cache-Control": "no-store" } },
  );
}
