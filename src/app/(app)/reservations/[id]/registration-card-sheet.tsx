"use client";

import { useEffect, useState } from "react";
import { IdCard, Printer, X } from "lucide-react";
import { getGuestSignatureUrl } from "@/app/actions/signature";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { isOtaReservation, OTA_RATE_LABEL } from "@/lib/ota";
import { formatBookingSource } from "@/lib/booking-sources";
import { segmentLabel } from "@/lib/segments";
import type { FolioData } from "@/lib/types";

const HOUSE_RULES = [
  "Waktu Check-In pukul 14:00 dan Check-Out pukul 12:00. Early Check-In maupun Late Check-Out mengikuti ketersediaan kamar.",
  "Late Check-Out dikenakan biaya sesuai kebijakan properti (umumnya 50% tarif kamar per malam sampai pukul 18:00 dan 100% setelah pukul 18:00).",
  "Tamu bertanggung jawab atas seluruh tagihan kamar, service charge, PB1, serta fasilitas hotel yang digunakan selama menginap.",
  "Kerusakan atau kehilangan inventaris kamar menjadi tanggung jawab tamu dan dibebankan sesuai nilai penggantian.",
  "Dilarang merokok di dalam kamar dan area tertutup, membawa barang terlarang, serta menambah penghuni kamar tanpa pencatatan resepsionis.",
  "Hotel tidak bertanggung jawab atas kehilangan barang berharga yang tidak dititipkan di front office atau safe deposit box.",
];

function Row({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2 sm:col-span-3" : undefined}>
      <dt className="text-[9px] font-semibold uppercase tracking-wide text-black/60">{label}</dt>
      <dd className="leading-snug">{value}</dd>
    </div>
  );
}

function RegistrationCardDocument({
  folio,
  signatureUrl,
}: {
  folio: FolioData;
  signatureUrl: string | null;
}) {
  const { property, reservation, guest, room, roomType } = folio;
  const ota = isOtaReservation(reservation);
  const signedAt = reservation.signed_at
    ? formatDateTime(reservation.signed_at, property.timezone)
    : null;

  return (
    <article className="w-full bg-white p-4 text-black sm:p-6">
      <header className="border-b-2 border-black pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold uppercase leading-tight">{property.name}</h1>
            {property.legal_name ? <p className="text-xs">{property.legal_name}</p> : null}
            {property.address ? <p className="text-xs">{property.address}</p> : null}
            <p className="text-xs">
              {property.phone ? `Telp/WA: ${property.phone}` : ""}
              {property.email ? ` • ${property.email}` : ""}
            </p>
          </div>
          <div className="text-right">
            <p className="text-base font-bold tracking-wide">GUEST REGISTRATION CARD</p>
            <p className="text-xs">Kartu Registrasi Tamu</p>
            <p className="font-mono text-xs">{reservation.code}</p>
            <p className="text-xs">Kamar {room?.room_number ?? "—"}</p>
          </div>
        </div>
      </header>

      <section className="mt-3 border-b border-black/30 pb-3">
        <p className="text-[10px] font-bold uppercase tracking-wider">Data Tamu</p>
        <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
          <Row label="Nama Lengkap" value={`${guest.title} ${guest.full_name}`} wide />
          <Row label="No. ID / KTP / Passport" value={guest.id_number ?? "—"} />
          <Row label="Kewarganegaraan" value={guest.nationality} />
          <Row label="Telepon / WhatsApp" value={guest.phone ?? "—"} />
          <Row label="Email" value={guest.email ?? "—"} />
          <Row label="Alamat Lengkap" value={guest.address ?? "—"} wide />
        </dl>
      </section>

      <section className="mt-3 border-b border-black/30 pb-3">
        <p className="text-[10px] font-bold uppercase tracking-wider">Detail Menginap</p>
        <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
          <Row label="Kamar / Kategori" value={`${room?.room_number ?? "—"} • ${roomType.name}`} />
          <Row label="Check-In" value={`${formatDate(reservation.check_in, property.timezone)} 14:00`} />
          <Row label="Check-Out" value={`${formatDate(reservation.check_out, property.timezone)} 12:00`} />
          <Row label="Jumlah Malam" value={`${reservation.nights} malam`} />
          <Row label="Dewasa / Anak" value={`${reservation.adults} dewasa • ${reservation.children} anak`} />
          <Row label="Rate Plan" value={reservation.rate_plan_code ?? "—"} />
          <Row label="Meal Plan" value={reservation.meal_plan_code} />
          <Row label="Market Segment" value={segmentLabel(reservation.segment)} />
          <Row
            label="Room Rate"
            value={ota ? OTA_RATE_LABEL : `${formatIDR(Number(reservation.room_rate))} / malam`}
          />
          <Row
            label="Total Menginap"
            value={ota ? OTA_RATE_LABEL : formatIDR(Number(reservation.total_amount))}
          />
          <Row
            label="Sumber Booking"
            value={formatBookingSource(reservation.source, reservation.ota_name)}
          />
          <Row label="Jaminan" value={reservation.guarantee_type.replaceAll("_", " ")} />
        </dl>
      </section>

      <section className="mt-3 border-b border-black/30 pb-3">
        <p className="text-[10px] font-bold uppercase tracking-wider">Ketentuan Menginap (House Rules)</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[10px] leading-snug">
          {HOUSE_RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ol>
        <p className="mt-1.5 text-[10px] font-semibold">
          Dengan menandatangani kartu ini, tamu menyatakan data di atas benar dan menyetujui seluruh
          ketentuan menginap yang berlaku di {property.name}.
        </p>
      </section>

      <footer className="mt-4 grid grid-cols-2 gap-6 text-center text-[11px]">
        <div>
          <p className="font-semibold uppercase">Tamu / Guest</p>
          {signatureUrl ? (
            <>
              {/* Short-lived signed URL from the private bucket — next/image cannot optimise it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={signatureUrl}
                alt={`Tanda tangan digital ${guest.full_name}`}
                className="mx-auto mt-1 h-14 object-contain"
              />
              <p className="text-[9px] text-black/60">
                TTD digital{signedAt ? ` • ${signedAt}` : ""}
              </p>
            </>
          ) : (
            <>
              <div className="mt-14" />
              <p className="text-[9px] text-black/60">Tanda tangan basah</p>
            </>
          )}
          <div className="mt-1 border-t border-black pt-1">{guest.full_name}</div>
        </div>
        <div>
          <p className="font-semibold uppercase">Front Office / Resepsionis</p>
          <div className="mt-14" />
          <p className="text-[9px] text-black/60">Nama &amp; tanda tangan petugas</p>
          <div className="mt-1 border-t border-black pt-1">Front Office {property.name}</div>
        </div>
      </footer>

      <p className="mt-4 text-center text-[9px] text-black/60">
        Dicetak dari {property.name} • {formatDateTime(new Date().toISOString(), property.timezone)} •{" "}
        {reservation.code}
      </p>
    </article>
  );
}

export function RegistrationCardSheet({
  open,
  onClose,
  folio,
}: {
  open: boolean;
  onClose: () => void;
  folio: FolioData;
}) {
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null);
  const [signatureError, setSignatureError] = useState<string | null>(null);
  const reservationId = folio.reservation.id;
  const signaturePath = folio.reservation.signature_path;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !signaturePath) return;
    let active = true;
    setSignatureUrl(null);
    setSignatureError(null);
    void getGuestSignatureUrl(reservationId).then((result) => {
      if (!active) return;
      if (result.ok && result.url) setSignatureUrl(result.url);
      else setSignatureError(result.message ?? "Tanda tangan digital tidak dapat dibuka.");
    });
    return () => {
      active = false;
    };
  }, [open, signaturePath, reservationId]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center lg:p-space-lg"
        role="dialog"
        aria-modal="true"
        aria-label="Cetak registration card"
      >
        <button
          type="button"
          aria-label="Tutup"
          onClick={onClose}
          className="fade-in absolute inset-0 bg-inverse-surface/40 backdrop-blur-[2px]"
        />
        <div className="sheet-in relative flex max-h-[94vh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-2xl bg-surface-container-lowest shadow-xl lg:max-w-4xl lg:rounded-2xl">
          <header className="flex items-start justify-between gap-space-sm px-space-md pb-space-sm pt-space-sm lg:px-space-lg">
            <div className="min-w-0">
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-outline-variant lg:hidden" />
              <h2 className="flex items-center gap-1.5 text-headline-sm text-on-surface lg:text-headline-md">
                <IdCard className="h-5 w-5 text-primary" strokeWidth={1.9} /> Cetak Registration Card
              </h2>
              <p className="truncate text-body-sm text-on-surface-variant">
                {folio.reservation.code} • {folio.guest.full_name}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="no-scrollbar flex-1 overflow-y-auto px-space-md py-space-sm lg:px-space-lg">
            {signaturePath ? null : (
              <p className="mb-space-sm rounded-lg bg-secondary-fixed/50 px-3 py-2 text-label-sm text-on-secondary-fixed-variant">
                Tamu belum menandatangani. Kartu tetap dapat dicetak untuk ditandatangani basah di
                front desk saat tiba.
              </p>
            )}
            {signatureError ? (
              <p className="mb-space-sm rounded-lg bg-error-container px-3 py-2 text-label-sm text-on-error-container">
                {signatureError} Kartu dicetak dengan blok tanda tangan kosong.
              </p>
            ) : null}
            <div className="overflow-x-auto rounded-xl border border-surface-container bg-white shadow-sm">
              <RegistrationCardDocument folio={folio} signatureUrl={signatureUrl} />
            </div>
          </div>

          <footer className="flex flex-col gap-2 border-t border-surface-container px-space-md py-space-sm sm:flex-row sm:justify-end lg:px-space-lg">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 items-center justify-center rounded-xl bg-surface-container-low px-4 text-label-md text-on-surface"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary-container px-4 text-label-lg text-on-primary shadow-sm"
            >
              <Printer className="h-[18px] w-[18px]" /> Cetak Registration Card
            </button>
          </footer>
        </div>
      </div>

      <div id="registration-card-print" className="hidden print:block">
        <RegistrationCardDocument folio={folio} signatureUrl={signatureUrl} />
      </div>
    </>
  );
}
