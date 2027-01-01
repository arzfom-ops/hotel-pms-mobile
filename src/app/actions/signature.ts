"use server";

import {
  GUEST_SIGNATURE_BUCKET,
  SIGNATURE_SIGNED_URL_TTL_SECONDS,
  SIGNATURE_TOKEN_TTL_MINUTES,
  decodeSignaturePng,
  signaturePathFor,
} from "@/lib/signature";
import { getViewer } from "@/lib/auth";
import { createDemoDataset } from "@/lib/demo-data";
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

export interface RepeaterSignatureResult extends SignatureActionResult {
  signaturePath?: string | null;
  signedAt?: string | null;
  sourceReservationId?: string | null;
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

interface LatestSignatureRow {
  reservation_id?: string | null;
  signature_path?: string | null;
  signed_at?: string | null;
}

/**
 * Repeater guest: the signature already on file for this guest, read through
 * get_guest_latest_signature() so the property boundary is enforced in SQL.
 * Returns ok:false with no path when nothing is stored yet.
 */
export async function getRepeaterSignature(
  reservationId: string,
): Promise<RepeaterSignatureResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, message: "Sesi berakhir. Silakan login ulang." };

  // Demo Mode never touches Supabase: the seeded dataset answers the lookup so
  // the repeater card stays explorable without a database.
  if (viewer.isDemo) {
    const dataset = createDemoDataset();
    const current = dataset.reservations.find((reservation) => reservation.id === reservationId);
    if (!current || current.status !== "CONFIRMED") return { ok: true, signaturePath: null };
    const latest = dataset.reservations
      .filter(
        (reservation) =>
          reservation.guest_id === current.guest_id &&
          reservation.id !== current.id &&
          Boolean(reservation.signature_path),
      )
      .sort((a, b) => (b.signed_at ?? "").localeCompare(a.signed_at ?? ""))[0];
    if (!latest) return { ok: true, signaturePath: null };
    return {
      ok: true,
      signaturePath: latest.signature_path,
      signedAt: latest.signed_at,
      sourceReservationId: latest.id,
    };
  }

  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase } = ctx;

  const { data: reservation } = await supabase
    .from("reservations")
    .select("id, status, guest_id")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservation) return { ok: false, message: "Reservasi tidak ditemukan." };
  if (reservation.status !== "CONFIRMED") {
    return { ok: false, message: "Tanda tangan tersimpan hanya untuk reservasi yang belum check-in." };
  }
  if (!reservation.guest_id) return { ok: true, signaturePath: null };

  const { data, error } = await supabase.rpc("get_guest_latest_signature", {
    p_guest_id: reservation.guest_id,
  });
  if (error) {
    // A database that has not applied migration 0023 simply has no repeater
    // card: the desk falls back to a fresh signature.
    return { ok: false, message: error.message };
  }

  const row = (data ?? null) as LatestSignatureRow | null;
  if (!row?.signature_path || !row.reservation_id) return { ok: true, signaturePath: null };
  if (row.reservation_id === reservationId) return { ok: true, signaturePath: null };

  return {
    ok: true,
    signaturePath: row.signature_path,
    signedAt: row.signed_at ?? null,
    sourceReservationId: row.reservation_id,
  };
}

/**
 * Repeater check-in: copies the stored signature_path onto this reservation
 * instead of uploading a second PNG, and records which staff verified the
 * physical ID. The original reservation keeps its own signature untouched.
 */
export async function reuseCheckInSignature(
  reservationId: string,
): Promise<SignatureActionResult> {
  const ctx = await actionContext("fo.actions");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  if (!reservationId) return { ok: false, message: "Reservasi tidak ditemukan." };

  const { data: reservation } = await supabase
    .from("reservations")
    .select("id, status, guest_id, signature_path")
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!reservation) return { ok: false, message: "Reservasi tidak ditemukan." };
  if (reservation.status !== "CONFIRMED") {
    return { ok: false, message: "Tanda tangan hanya dapat diisi sebelum Check-In." };
  }
  if (!reservation.guest_id) {
    return { ok: false, message: "Tamu belum tersimpan — tidak ada tanda tangan untuk dipakai ulang." };
  }

  const { data, error } = await supabase.rpc("get_guest_latest_signature", {
    p_guest_id: reservation.guest_id,
  });
  if (error) return { ok: false, message: error.message };

  const row = (data ?? null) as LatestSignatureRow | null;
  if (!row?.signature_path || !row.reservation_id) {
    return { ok: false, message: "Belum ada tanda tangan tersimpan untuk tamu ini." };
  }

  const { error: updateError } = await supabase
    .from("reservations")
    .update({
      signature_path: row.signature_path,
      signed_at: new Date().toISOString(),
      signature_reused_from: row.reservation_id,
      signature_verified_by: viewer.staff.id,
      signature_token: null,
      signature_token_expires_at: null,
    })
    .eq("id", reservationId)
    .eq("property_id", viewer.property.id);
  if (updateError) return { ok: false, message: updateError.message };

  return { ok: true, message: "TTD tersimpan dipakai ulang. Tidak ada file baru yang diunggah." };
}
