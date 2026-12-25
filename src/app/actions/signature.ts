"use server";

import {
  GUEST_SIGNATURE_BUCKET,
  SIGNATURE_SIGNED_URL_TTL_SECONDS,
  SIGNATURE_TOKEN_TTL_MINUTES,
  decodeSignaturePng,
  signaturePathFor,
} from "@/lib/signature";
import { actionContext } from "./_context";

export interface SignatureActionResult {
  ok: boolean;
  message?: string;
}

export interface SignatureTokenResult extends SignatureActionResult {
  token?: string;
  expiresAt?: string;
}

export interface SignatureStatusResult extends SignatureActionResult {
  signedAt?: string | null;
  signaturePath?: string | null;
  expiresAt?: string | null;
}

export interface SignatureUrlResult extends SignatureActionResult {
  url?: string;
  signedAt?: string | null;
}

/**
 * Stores the signature captured on the receptionist tablet. RLS keeps the
 * object inside the property folder; the reservation is stamped in the same
 * request so checkIn() can verify it.
 */
export async function saveCheckInSignature(
  reservationId: string,
  signatureDataUrl: string,
): Promise<SignatureActionResult> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  if (!reservationId) return { ok: false, message: "Reservasi tidak ditemukan." };

  const { data: reservation } = await supabase
    .from("reservations")
    .select("id, status, signature_path")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservation) return { ok: false, message: "Reservasi tidak ditemukan." };
  if (reservation.status !== "CONFIRMED") {
    return { ok: false, message: "Tanda tangan hanya dapat diisi sebelum Check-In." };
  }

  const bytes = decodeSignaturePng(signatureDataUrl);
  if (!bytes) {
    return { ok: false, message: "Tanda tangan tidak valid atau melebihi 200 KB." };
  }

  const path = signaturePathFor(viewer.property.id, reservationId);
  const { error: uploadError } = await supabase.storage
    .from(GUEST_SIGNATURE_BUCKET)
    .upload(path, bytes, { contentType: "image/png", upsert: true, cacheControl: "60" });
  if (uploadError) {
    return { ok: false, message: `Tanda tangan gagal diunggah: ${uploadError.message}` };
  }

  const { error: updateError } = await supabase
    .from("reservations")
    .update({
      signature_path: path,
      signed_at: new Date().toISOString(),
      signature_token: null,
      signature_token_expires_at: null,
    })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (updateError) {
    return { ok: false, message: `Tanda tangan terunggah, reservasi gagal diperbarui: ${updateError.message}` };
  }

  return { ok: true, message: "Tanda tangan tamu tersimpan." };
}

/** Creates (or rotates) the 15-minute QR token for the public signing page. */
export async function createSignatureToken(reservationId: string): Promise<SignatureTokenResult> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const { data: reservation } = await supabase
    .from("reservations")
    .select("id, status, signed_at")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservation) return { ok: false, message: "Reservasi tidak ditemukan." };
  if (reservation.status !== "CONFIRMED") {
    return { ok: false, message: "QR tanda tangan hanya untuk reservasi yang belum check-in." };
  }

  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SIGNATURE_TOKEN_TTL_MINUTES * 60_000).toISOString();
  const { error } = await supabase
    .from("reservations")
    .update({ signature_token: token, signature_token_expires_at: expiresAt })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  return { ok: true, token, expiresAt, message: "QR berlaku 15 menit." };
}

/** Lightweight poll used by the modal while the guest signs on their phone. */
export async function getSignatureStatus(reservationId: string): Promise<SignatureStatusResult> {
  const ctx = await actionContext();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const { data: reservation } = await supabase
    .from("reservations")
    .select("signature_path, signed_at, signature_token_expires_at")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservation) return { ok: false, message: "Reservasi tidak ditemukan." };

  return {
    ok: true,
    signaturePath: (reservation.signature_path as string | null) ?? null,
    signedAt: (reservation.signed_at as string | null) ?? null,
    expiresAt: (reservation.signature_token_expires_at as string | null) ?? null,
  };
}

/** Short-lived (300s) signed URL for the private signature object. */
export async function getGuestSignatureUrl(reservationId: string): Promise<SignatureUrlResult> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const { data: reservation } = await supabase
    .from("reservations")
    .select("signature_path, signed_at")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservation?.signature_path) {
    return { ok: false, message: "Belum ada tanda tangan tersimpan untuk reservasi ini." };
  }

  const { data, error } = await supabase.storage
    .from(GUEST_SIGNATURE_BUCKET)
    .createSignedUrl(reservation.signature_path as string, SIGNATURE_SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) {
    return { ok: false, message: `Gagal membuka tanda tangan: ${error?.message ?? "unknown"}` };
  }

  return {
    ok: true,
    url: data.signedUrl,
    signedAt: (reservation.signed_at as string | null) ?? null,
    message: "Tautan tanda tangan berlaku 5 menit.",
  };
}
