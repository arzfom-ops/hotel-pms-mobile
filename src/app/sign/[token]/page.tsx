import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CheckCircle2, Clock3, ShieldAlert } from "lucide-react";
import { GuestSignClient } from "@/components/signatures/guest-sign-client";
import { resolveHouseRules } from "@/lib/house-rules";
import { createSupabaseAnonClient } from "@/lib/supabase/anon";
import type { SignatureSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tanda Tangan Check-In — Hotel PMS",
  description: "Halaman tanda tangan digital untuk check-in tamu.",
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SignatureRequest {
  reservation_id: string;
  property_name: string;
  guest_name: string;
  room_number: string | null;
  room_type: string | null;
  check_in: string;
  check_out: string;
  nights: number;
  total_amount: number;
  ota: boolean;
  already_signed: boolean;
  /** Custom property rules; null keeps the six built-in hospitality defaults. */
  house_rules: string[] | null;
}

async function loadSignatureRequest(token: string): Promise<SignatureRequest | null> {
  const supabase = createSupabaseAnonClient();
  if (!supabase) return null;

  const { data, error } = await supabase.rpc("get_signature_request", { p_token: token });
  if (error || !data) return null;

  const row = data as Partial<SignatureRequest>;
  if (!row.reservation_id || !row.guest_name || !row.property_name) return null;

  return {
    reservation_id: row.reservation_id,
    property_name: row.property_name,
    guest_name: row.guest_name,
    room_number: row.room_number ?? null,
    room_type: row.room_type ?? null,
    check_in: row.check_in ?? "",
    check_out: row.check_out ?? "",
    nights: Number(row.nights ?? 0),
    total_amount: Number(row.total_amount ?? 0),
    ota: Boolean(row.ota),
    already_signed: Boolean(row.already_signed),
    house_rules: Array.isArray(row.house_rules) ? row.house_rules : null,
  };
}

export default async function GuestSignPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const request = UUID_PATTERN.test(token) ? await loadSignatureRequest(token) : null;

  return (
    <div className="min-h-dvh bg-surface-container-low px-margin-mobile py-space-lg">
      <main className="mx-auto w-full max-w-[430px]">
        {request ? (
          request.already_signed ? (
            <StatusCard
              icon={<CheckCircle2 className="h-8 w-8 text-tertiary" strokeWidth={2} />}
              tone="bg-tertiary-fixed"
              title="Tanda tangan sudah diterima"
              message="Reservasi ini sudah ditandatangani. Silakan kembalikan perangkat ke resepsionis."
            />
          ) : (
            <GuestSignClient
              token={token}
              summary={
                {
                  propertyName: request.property_name,
                  guestName: request.guest_name,
                  roomNumber: request.room_number ?? "—",
                  roomType: request.room_type ?? "—",
                  checkIn: request.check_in,
                  checkOut: request.check_out,
                  nights: request.nights,
                  totalAmount: request.total_amount,
                  ota: request.ota,
                  houseRules: resolveHouseRules(request.house_rules),
                } satisfies SignatureSummary
              }
            />
          )
        ) : (
          <StatusCard
            icon={<Clock3 className="h-8 w-8 text-error" strokeWidth={2} />}
            tone="bg-error-container"
            title="Link tidak valid atau kedaluwarsa"
            message="Minta resepsionis membuat QR tanda tangan baru. Tautan hanya berlaku 15 menit."
          />
        )}

        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-label-sm text-outline">
          <ShieldAlert className="h-3.5 w-3.5" />
          Halaman aman — data hanya dipakai untuk registrasi check-in.
        </p>
      </main>
    </div>
  );
}

function StatusCard({
  icon,
  tone,
  title,
  message,
}: {
  icon: ReactNode;
  tone: string;
  title: string;
  message: string;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-surface-container-lowest p-space-lg text-center shadow-md">
      <span className={`flex h-14 w-14 items-center justify-center rounded-full ${tone}`}>{icon}</span>
      <h1 className="text-headline-sm text-on-surface">{title}</h1>
      <p className="text-body-md text-on-surface-variant">{message}</p>
    </div>
  );
}
