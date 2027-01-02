"use client";

import { useEffect, useMemo } from "react";
import { FileText, Printer, X } from "lucide-react";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { resolveHouseRules } from "@/lib/house-rules";
import { hasVaryingNightlyRates, nightlyBreakdown } from "@/lib/nightly";
import { isOtaReservation, OTA_RATE_LABEL } from "@/lib/ota";
import { formatBookingSource } from "@/lib/booking-sources";
import { segmentLabel } from "@/lib/segments";
import type { FolioData, ReservationStatus } from "@/lib/types";

const STATUS_LABEL: Record<ReservationStatus, string> = {
  CONFIRMED: "Terkonfirmasi",
  IN_HOUSE: "In-House (tamu menginap)",
  CHECKED_OUT: "Selesai / Check-Out",
  CANCELLED: "Dibatalkan",
  NO_SHOW: "No-Show",
};

const GUARANTEE_LABEL: Record<FolioData["reservation"]["guarantee_type"], string> = {
  GUARANTEED: "Guaranteed",
  SIX_PM_RELEASE: "6 PM Release",
  TENTATIVE: "Tentative",
};

const round2 = (value: number) => Math.round(value * 100) / 100;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[9px] font-semibold uppercase tracking-wide text-black/60">{label}</dt>
      <dd className="leading-snug">{value}</dd>
    </div>
  );
}

function ReservationConfirmationDocument({ folio }: { folio: FolioData }) {
  const { property, reservation, guest, room, roomType, charges } = folio;
  const ota = isOtaReservation(reservation);
  const houseRules = property.show_house_rules_on_confirmation
    ? resolveHouseRules(property.house_rules)
    : [];

  const summary = useMemo(() => {
    const extras = charges.filter((charge) => charge.category !== "ROOM");
    const extrasTotal = round2(
      extras.reduce((total, charge) => total + charge.amount + charge.tax_amount, 0),
    );
    const deposit = Math.max(0, Number(reservation.deposit_amount) || 0);
    const nights = nightlyBreakdown(reservation);
    const varying = hasVaryingNightlyRates(nights);
    const roomGross = round2(nights.reduce((total, night) => total + night.rate, 0));
    const total = round2(Number(reservation.total_amount) || 0);
    return {
      extras,
      extrasTotal,
      deposit,
      nights,
      varying,
      roomGross,
      roomRate: round2(Number(reservation.room_rate) || 0),
      roomSubtotal: round2(Number(reservation.room_total) || 0),
      serviceCharge: round2(Number(reservation.service_charge) || 0),
      pb1: round2(Number(reservation.pb1) || 0),
      total,
      remaining: Math.max(0, round2((ota ? extrasTotal : total) - deposit)),
    };
  }, [charges, reservation, ota]);

  return (
    <article className="w-full bg-white p-4 text-black sm:p-6">
      <header className="border-b-2 border-black pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold uppercase leading-tight">{property.name}</h1>
            {property.legal_name ? <p className="text-xs">{property.legal_name}</p> : null}
            {property.city || property.address ? (
              <p className="text-xs">{[property.city, property.address].filter(Boolean).join(" • ")}</p>
            ) : null}
            <p className="text-xs">
              {property.phone ? `Telp/WA: ${property.phone}` : ""}
              {property.email ? ` • ${property.email}` : ""}
            </p>
          </div>
          <div className="text-right">
            <p className="text-base font-bold tracking-wide">KONFIRMASI RESERVASI</p>
            <p className="text-xs">Reservation Confirmation</p>
            <p className="font-mono text-xs">{reservation.code}</p>
            <p className="text-xs">{STATUS_LABEL[reservation.status]}</p>
          </div>
        </div>
      </header>

      <section className="mt-3 border-b border-black/30 pb-3">
        <p className="text-[10px] font-bold uppercase tracking-wider">Data Tamu</p>
        <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
          <Row label="Nama Tamu" value={`${guest.title} ${guest.full_name}`} />
          <Row label="Telepon / WhatsApp" value={guest.phone ?? "—"} />
          <Row label="No. ID / KTP / Passport" value={guest.id_number ?? "—"} />
          <Row label="Kewarganegaraan" value={guest.nationality} />
          <Row label="Booking Code" value={reservation.code} />
          <Row label="Status" value={STATUS_LABEL[reservation.status]} />
          <Row label="Jaminan" value={GUARANTEE_LABEL[reservation.guarantee_type]} />
          <Row
            label="Segmen / Sumber"
            value={`${segmentLabel(reservation.segment)} • ${formatBookingSource(reservation.source, reservation.ota_name)}`}
          />
        </dl>
      </section>

      <section className="mt-3 border-b border-black/30 pb-3">
        <p className="text-[10px] font-bold uppercase tracking-wider">Detail Menginap</p>
        <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
          <Row label="Check-In" value={`${formatDate(reservation.check_in, property.timezone)} • 14:00`} />
          <Row label="Check-Out" value={`${formatDate(reservation.check_out, property.timezone)} • 12:00`} />
          <Row label="Durasi" value={`${reservation.nights} malam`} />
          <Row label="Dewasa / Pax" value={`${reservation.adults} dewasa${reservation.children > 0 ? ` • ${reservation.children} anak` : ""}`} />
          <Row label="Kategori Kamar" value={roomType.name} />
          <Row label="Nomor Kamar" value={room?.room_number ?? "Ditentukan saat check-in"} />
          <Row label="Meal Plan" value={reservation.meal_plan_code} />
          <Row label="Rate Plan" value={reservation.rate_plan_code ?? "—"} />
          <Row
            label="Catatan Khusus"
            value={reservation.notes ?? "—"}
          />
        </dl>
      </section>

      <section className="mt-3">
        <p className="text-[10px] font-bold uppercase tracking-wider">Ringkasan Tarif &amp; Pembayaran</p>
        {summary.varying ? (
          <table className="mt-1 w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-black text-left">
                <th className="py-1 pr-1 font-semibold">Malam</th>
                <th className="py-1 pr-1 font-semibold">Tanggal</th>
                <th className="py-1 text-right font-semibold">Tarif / Malam</th>
              </tr>
            </thead>
            <tbody>
              {summary.nights.map((night, index) => (
                <tr key={night.date} className="border-b border-black/10">
                  <td className="py-0.5 pr-1">Malam {index + 1}</td>
                  <td className="py-0.5 pr-1">{formatDate(night.date, property.timezone)}</td>
                  <td className="py-0.5 text-right">
                    {ota ? OTA_RATE_LABEL : formatIDR(night.rate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}

        <dl className="mt-2 space-y-0.5 text-[11px]">
          {summary.varying ? null : (
            <div className="flex justify-between gap-2">
              <dt>Tarif Kamar / Malam</dt>
              <dd className="tnum">{ota ? OTA_RATE_LABEL : formatIDR(summary.roomRate)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <dt>Subtotal Kamar ({reservation.nights} malam)</dt>
            <dd className="tnum">
              {ota
                ? OTA_RATE_LABEL
                : formatIDR(summary.varying ? summary.roomGross : summary.roomSubtotal)}
            </dd>
          </div>
          {ota ? null : (
            <>
              <div className="flex justify-between gap-2">
                <dt>Service Charge</dt>
                <dd className="tnum">{formatIDR(summary.serviceCharge)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>PB1</dt>
                <dd className="tnum">{formatIDR(summary.pb1)}</dd>
              </div>
            </>
          )}
          {summary.extras.length > 0 ? (
            <div className="mt-1 border-t border-black/20 pt-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide">
                Tambahan dibayar di hotel
              </p>
              {summary.extras.map((charge) => (
                <div key={charge.id} className="flex justify-between gap-2">
                  <dt>{charge.description}</dt>
                  <dd className="tnum">{formatIDR(round2(charge.amount + charge.tax_amount))}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-2 font-semibold">
                <dt>Subtotal Tambahan</dt>
                <dd className="tnum">{formatIDR(summary.extrasTotal)}</dd>
              </div>
            </div>
          ) : null}
          <div className="mt-1 flex justify-between gap-2 border-t border-black pt-1 text-xs font-bold">
            <dt>{ota ? "Total Dibayar di Hotel" : "Total Reservasi"}</dt>
            <dd className="tnum">
              {formatIDR(ota ? summary.extrasTotal : summary.total)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Deposit Diterima</dt>
            <dd className="tnum">{formatIDR(summary.deposit)}</dd>
          </div>
          <div className="flex justify-between gap-2 font-bold">
            <dt>Sisa Pembayaran</dt>
            <dd className="tnum">{formatIDR(summary.remaining)}</dd>
          </div>
        </dl>
        {ota ? (
          <p className="mt-2 rounded border border-dashed border-black/40 px-2 py-1 text-[10px]">
            Tarif kamar dibayar penuh melalui channel OTA, sehingga tidak ditampilkan pada konfirmasi
            ini. Tamu hanya membayar tambahan (F&amp;B, laundry, extra bed, dan sejenisnya) langsung di
            hotel.
          </p>
        ) : null}
      </section>

      <section className="mt-3 border-t border-black/30 pt-2 text-[10px] leading-snug">
        <p className="font-semibold uppercase tracking-wide">Ketentuan</p>
        <p>• Waktu Check-In 14:00 dan Check-Out 12:00 waktu setempat.</p>
        <p>• Mohon membawa identitas (KTP / Paspor) saat registrasi di front office.</p>
        <p>
          • Konfirmasi ini diterbitkan sistem {formatDateTime(new Date().toISOString(), property.timezone)}.
          Simpan dokumen ini sebagai bukti reservasi.
        </p>
      </section>

      {houseRules.length > 0 ? (
        <section className="mt-2 border-t border-black/30 pt-2 text-[9px] leading-snug">
          <p className="text-[10px] font-bold uppercase tracking-wider">Ketentuan Menginap</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4">
            {houseRules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ol>
        </section>
      ) : null}

      <footer className="mt-6 grid grid-cols-2 gap-6 text-center text-[11px]">
        <div>
          <p className="font-semibold uppercase">Tamu / Guest</p>
          <div className="mt-10 border-t border-black pt-1">{guest.full_name}</div>
        </div>
        <div>
          <p className="font-semibold uppercase">Front Office</p>
          <div className="mt-10 border-t border-black pt-1">{property.name}</div>
        </div>
      </footer>
    </article>
  );
}

export function ReservationConfirmationSheet({
  open,
  onClose,
  folio,
}: {
  open: boolean;
  onClose: () => void;
  folio: FolioData;
}) {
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

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center lg:p-space-lg"
        role="dialog"
        aria-modal="true"
        aria-label="Konfirmasi reservasi"
      >
        <button
          type="button"
          aria-label="Tutup"
          onClick={onClose}
          className="fade-in absolute inset-0 bg-inverse-surface/40 backdrop-blur-[2px]"
        />
        <div className="sheet-in relative flex max-h-[94vh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-2xl bg-surface-container-lowest shadow-xl lg:max-w-3xl lg:rounded-2xl">
          <header className="flex items-start justify-between gap-space-sm px-space-md pb-space-sm pt-space-sm lg:px-space-lg">
            <div className="min-w-0">
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-outline-variant lg:hidden" />
              <h2 className="flex items-center gap-1.5 text-headline-sm text-on-surface lg:text-headline-md">
                <FileText className="h-5 w-5 text-primary" strokeWidth={1.9} /> Konfirmasi Reservasi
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
            <div className="overflow-x-auto rounded-xl border border-surface-container bg-white shadow-sm">
              <ReservationConfirmationDocument folio={folio} />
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
              <Printer className="h-[18px] w-[18px]" /> Cetak / Simpan PDF
            </button>
          </footer>
        </div>
      </div>

      <div id="reservation-confirmation-print" className="hidden print:block">
        <ReservationConfirmationDocument folio={folio} />
      </div>
    </>
  );
}
