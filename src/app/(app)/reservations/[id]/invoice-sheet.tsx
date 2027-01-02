"use client";

import { useEffect, useMemo, useState } from "react";
import { Printer, X } from "lucide-react";
import { addDays, formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { taxBreakdown } from "@/lib/charges";
import { balanceDueOf, creditTotals } from "@/lib/folio";
import { hasVaryingNightlyRates, nightlyBreakdown } from "@/lib/nightly";
import { isOtaReservation, OTA_RATE_LABEL } from "@/lib/ota";
import type { FolioData, FolioWindow, Payment } from "@/lib/types";

export type InvoiceScope = FolioWindow | "ALL";

const SCOPE_LABEL: Record<InvoiceScope, string> = {
  A: "Folio Utama",
  B: "Folio Kedua",
  ALL: "Gabungan (Utama + Kedua)",
};

const METHOD_LABEL: Record<string, string> = {
  CASH: "Tunai",
  TRANSFER: "Transfer Bank",
  QRIS: "QRIS",
  EDC: "Kartu EDC",
  OTA_COLLECT: "OTA Collect",
  DEPOSIT: "Deposit Jaminan",
  DEPOSIT_REFUND: "Pengembalian Deposit",
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const sum = (values: number[]) => round2(values.reduce((total, value) => total + value, 0));

interface InvoiceTotals {
  ota: boolean;
  /** Rows printed on the bill; room rows stay visible but masked for OTA. */
  charges: FolioData["charges"];
  payments: FolioData["payments"];
  subtotal: number;
  serviceCharge: number;
  pb1: number;
  taxTotal: number;
  chargesTotal: number;
  paymentsTotal: number;
  balanceDue: number;
  nightly: { date: string; rate: number }[];
  varyingNightly: boolean;
  proformaRows: { date: string; amount: number }[];
  proformaTotal: number;
  estimateTotal: number;
  estimateBalance: number;
}

/**
 * Guest-facing bill totals. On an OTA stay the room lines are replaced by the
 * `OTA` label and excluded from every Rupiah total, and the channel's own
 * collection (OTA_COLLECT) is left out of "dibayar" — only the extras the guest
 * settles at the desk are shown.
 */
function invoiceTotals(folio: FolioData, scope: InvoiceScope, includeProforma: boolean): InvoiceTotals {
  const ota = isOtaReservation(folio.reservation);
  // A voided charge is an internal same-day correction: it stays on the Folio
  // ledger (strikethrough + VOID badge) but never reaches the guest bill. Rebate
  // rows are real negative line items and must remain visible.
  const charges = folio.charges.filter(
    (charge) => (scope === "ALL" || charge.folio_window === scope) && !charge.is_voided,
  );
  const payments = folio.payments.filter(
    (payment) =>
      (scope === "ALL" || payment.folio_window === scope) &&
      !(ota && payment.method === "OTA_COLLECT"),
  );
  const billable = ota ? charges.filter((charge) => charge.category !== "ROOM") : charges;
  const subtotal = sum(billable.map((charge) => charge.amount));
  const taxTotal = sum(billable.map((charge) => charge.tax_amount));
  const taxableBase = sum(
    billable.filter((charge) => charge.tax_amount > 0).map((charge) => charge.amount),
  );
  const breakdown = taxBreakdown(taxableBase, {
    pb1Rate: Number(folio.property.pb1_rate),
    serviceChargeEnabled: folio.property.service_charge_enabled,
    serviceChargeRate: Number(folio.property.service_charge_rate),
    taxMode: folio.property.tax_mode,
  });
  const chargesTotal = sum(billable.map((charge) => charge.amount + charge.tax_amount));
  const paymentsTotal = creditTotals(payments).credits;
  const balanceDue = balanceDueOf(chargesTotal, paymentsTotal);

  const nightly = nightlyBreakdown(folio.reservation);
  const varyingNightly = hasVaryingNightlyRates(nightly);

  const postedDates = new Set(
    folio.charges
      .filter((charge) => charge.is_room_night_charge && !charge.is_voided)
      .map((charge) => charge.business_date)
      .filter((date): date is string => Boolean(date)),
  );
  // Pre-v1.3 folios hold one combined ROOM charge instead of nightly rows.
  // Treat its quantity as already covered so the pro-forma never double counts.
  const legacyCoveredNights = Math.min(
    folio.reservation.nights,
    sum(
      folio.charges
        .filter((charge) => charge.category === "ROOM" && !charge.is_room_night_charge && !charge.is_voided)
        .map((charge) => charge.quantity),
    ),
  );
  const perNight =
    folio.reservation.nights > 0
      ? round2(folio.reservation.total_amount / folio.reservation.nights)
      : Number(folio.reservation.room_rate);
  const proformaRows: { date: string; amount: number }[] = [];
  // Pro-forma rows quote the nightly rate, which must never reach an OTA guest.
  const proformaAllowed = includeProforma && scope !== "B" && !ota;
  if (proformaAllowed) {
    for (let index = 0; index < folio.reservation.nights; index += 1) {
      const date = addDays(folio.reservation.check_in, index);
      if (index < legacyCoveredNights) continue;
      if (!postedDates.has(date)) {
        proformaRows.push({ date, amount: varyingNightly ? (nightly[index]?.rate ?? perNight) : perNight });
      }
    }
  }
  const proformaTotal = sum(proformaRows.map((row) => row.amount));
  const estimateTotal = round2(chargesTotal + proformaTotal);

  return {
    ota,
    charges,
    payments,
    subtotal,
    serviceCharge: breakdown.serviceCharge,
    pb1: breakdown.pb1,
    taxTotal,
    chargesTotal,
    paymentsTotal,
    balanceDue,
    nightly,
    varyingNightly,
    proformaRows,
    proformaTotal,
    estimateTotal,
    estimateBalance: Math.max(0, round2(estimateTotal - paymentsTotal)),
  };
}

function InvoiceDocument({
  folio,
  scope,
  includeProforma,
}: {
  folio: FolioData;
  scope: InvoiceScope;
  includeProforma: boolean;
}) {
  const { property, reservation, guest, room, roomType } = folio;
  const totals = useMemo(
    () => invoiceTotals(folio, scope, includeProforma),
    [folio, scope, includeProforma],
  );
  const invoiceNo = `INV-${reservation.code}-${scope}`;
  // A stay sold at different prices per night still posts one room charge per
  // night in the ledger; print them as a single line so the bill does not repeat
  // the same nightly average and let the per-night table carry the detail.
  const rows = useMemo(() => {
    if (!totals.varyingNightly) return totals.charges;
    const roomRows = totals.charges.filter((charge) => charge.category === "ROOM");
    if (roomRows.length < 2) return totals.charges;
    const merged = {
      ...roomRows[0],
      description: `Room charge — ${roomRows.length} malam (rincian per malam di bawah)`,
      quantity: roomRows.length,
      unit_price: round2(roomRows.reduce((total, charge) => total + charge.amount, 0) / roomRows.length),
      amount: round2(roomRows.reduce((total, charge) => total + charge.amount, 0)),
      tax_amount: round2(roomRows.reduce((total, charge) => total + charge.tax_amount, 0)),
    };
    return [merged, ...totals.charges.filter((charge) => charge.category !== "ROOM")];
  }, [totals.charges, totals.varyingNightly]);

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
            <p className="text-base font-bold">INVOICE</p>
            <p className="font-mono text-xs">{invoiceNo}</p>
            <p className="text-xs">Tanggal Cetak: {formatDate(folio.postingDate)}</p>
            <p className="text-xs">{SCOPE_LABEL[scope]}</p>
          </div>
        </div>
      </header>

      <section className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-b border-black/30 pb-3 text-xs sm:grid-cols-4">
        <div>
          <p className="font-semibold uppercase text-[10px]">Tamu</p>
          <p>{guest.full_name}</p>
          {guest.address ? <p className="text-[10px] text-black/70">{guest.address}</p> : null}
        </div>
        <div>
          <p className="font-semibold uppercase text-[10px]">Booking Code</p>
          <p className="font-mono">{reservation.code}</p>
        </div>
        <div>
          <p className="font-semibold uppercase text-[10px]">Kamar</p>
          <p>
            {room?.room_number ?? "—"} • {roomType.name}
          </p>
        </div>
        <div>
          <p className="font-semibold uppercase text-[10px]">Segmen</p>
          <p>{reservation.segment.replaceAll("_", " ")}</p>
        </div>
        <div>
          <p className="font-semibold uppercase text-[10px]">Check-In</p>
          <p>{formatDate(reservation.check_in)} 14:00</p>
        </div>
        <div>
          <p className="font-semibold uppercase text-[10px]">Check-Out</p>
          <p>{formatDate(reservation.check_out)} 12:00</p>
        </div>
        <div>
          <p className="font-semibold uppercase text-[10px]">Malam</p>
          <p>{reservation.nights} malam</p>
        </div>
        <div>
          <p className="font-semibold uppercase text-[10px]">Meal Plan</p>
          <p>{reservation.meal_plan_code}</p>
        </div>
        <div>
          <p className="font-semibold uppercase text-[10px]">Rate Plan</p>
          <p>{reservation.rate_plan_code ?? "—"}</p>
        </div>
        {reservation.notes ? (
          <div className="col-span-2 sm:col-span-4">
            <p className="font-semibold uppercase text-[10px]">Catatan</p>
            <p>{reservation.notes}</p>
          </div>
        ) : null}
      </section>

      <table className="mt-3 w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-b border-black text-left">
            <th className="py-1 pr-1 font-semibold">Business Date</th>
            <th className="py-1 pr-1 font-semibold">Description</th>
            <th className="py-1 pr-1 text-right font-semibold">Qty</th>
            <th className="py-1 pr-1 text-right font-semibold">Unit Price</th>
            <th className="py-1 text-right font-semibold">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((charge) => {
            const masked = totals.ota && charge.category === "ROOM";
            return (
              <tr key={charge.id} className="border-b border-black/10">
                <td className="py-1 pr-1">
                  {formatDate(charge.business_date ?? charge.created_at.slice(0, 10))}
                </td>
                <td className="py-1 pr-1">{charge.description}</td>
                <td className="py-1 pr-1 text-right">{charge.quantity}</td>
                <td className="py-1 pr-1 text-right">
                  {masked ? OTA_RATE_LABEL : formatIDR(charge.unit_price)}
                </td>
                <td className="py-1 text-right">
                  {masked ? OTA_RATE_LABEL : formatIDR(charge.amount)}
                </td>
              </tr>
            );
          })}
          {totals.charges.length === 0 ? (
            <tr>
              <td className="py-2 text-center text-black/60" colSpan={5}>
                Belum ada tagihan pada scope ini.
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>

      {totals.varyingNightly && !totals.ota ? (
        <section className="mt-3 rounded border border-black/30 p-2">
          <p className="text-[11px] font-bold uppercase">Rincian Tarif per Malam</p>
          <table className="mt-1 w-full border-collapse text-[11px]">
            <tbody>
              {totals.nightly.map((night, index) => (
                <tr key={night.date} className="border-t border-black/10">
                  <td className="py-0.5">Malam {index + 1}</td>
                  <td className="py-0.5">{formatDate(night.date)}</td>
                  <td className="py-0.5 text-right">{formatIDR(night.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-right text-[11px] font-semibold">
            Total Kamar: {formatIDR(totals.nightly.reduce((total, night) => total + night.rate, 0))}
          </p>
        </section>
      ) : null}

      {totals.proformaRows.length > 0 ? (
        <section className="mt-3 rounded border border-dashed border-black/50 p-2">
          <p className="text-[11px] font-bold uppercase">
            Pro-Forma / SPPD — Estimasi Malam Belum Terposting
          </p>
          <p className="text-[10px]">
            Baris ini bukan tagihan final dan tidak masuk ke ledger folio. Nilai mengikuti total
            reservasi dibagi jumlah malam.
          </p>
          <table className="mt-1 w-full border-collapse text-[11px]">
            <tbody>
              {totals.proformaRows.map((row) => (
                <tr key={row.date} className="border-t border-black/10">
                  <td className="py-0.5">{formatDate(row.date)}</td>
                  <td className="py-0.5">Room charge — pro-forma (belum diposting)</td>
                  <td className="py-0.5 text-right">1</td>
                  <td className="py-0.5 text-right">{formatIDR(row.amount)}</td>
                  <td className="py-0.5 text-right">{formatIDR(row.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-right text-[11px] font-semibold">
            Estimasi Pro-Forma: {formatIDR(totals.proformaTotal)}
          </p>
        </section>
      ) : null}
      {includeProforma && scope !== "B" && !totals.ota && totals.proformaRows.length === 0 ? (
        <p className="mt-3 rounded border border-dashed border-black/40 px-2 py-1 text-[10px]">
          Pro-Forma: semua malam pada reservasi ini sudah terposting, sehingga tidak ada estimasi
          tambahan.
        </p>
      ) : null}

      <section className="mt-3 flex flex-col items-end gap-0.5 text-[11px]">
        {totals.ota ? (
          <>
            <div className="flex w-full max-w-xs justify-between">
              <span>Room Charge ({reservation.nights} malam)</span>
              <span>{OTA_RATE_LABEL}</span>
            </div>
            <div className="flex w-full max-w-xs justify-between">
              <span>Service Charge &amp; PB1 kamar</span>
              <span>{OTA_RATE_LABEL}</span>
            </div>
            <p className="w-full max-w-xs text-[10px] text-black/60">
              Tarif kamar dibayar melalui channel OTA. Rincian di bawah hanya untuk tambahan yang
              dibayar langsung di hotel.
            </p>
          </>
        ) : null}
        <div className="flex w-full max-w-xs justify-between">
          <span>{totals.ota ? "Subtotal Tambahan (sebelum pajak)" : "Subtotal (sebelum pajak)"}</span>
          <span className="tnum">{formatIDR(totals.subtotal)}</span>
        </div>
        <div className="flex w-full max-w-xs justify-between">
          <span>Service Charge ({folio.property.service_charge_enabled ? folio.property.service_charge_rate : 0}%)</span>
          <span className="tnum">{formatIDR(totals.serviceCharge)}</span>
        </div>
        <div className="flex w-full max-w-xs justify-between">
          <span>PB1 ({folio.property.pb1_rate}%)</span>
          <span className="tnum">{formatIDR(totals.pb1)}</span>
        </div>
        <div className="flex w-full max-w-xs justify-between border-t border-black pt-1 text-xs font-bold">
          <span>{totals.ota ? "Total Tambahan Dibayar di Hotel" : "Total Tagihan"}</span>
          <span className="tnum">{formatIDR(totals.chargesTotal)}</span>
        </div>
        <div className="flex w-full max-w-xs justify-between">
          <span>Total Dibayar</span>
          <span className="tnum">{formatIDR(totals.paymentsTotal)}</span>
        </div>
        <div className="flex w-full max-w-xs justify-between text-xs font-bold">
          <span>{totals.ota ? "Sisa Tagihan Tambahan" : "Sisa Tagihan (Balance Due)"}</span>
          <span className="tnum">{formatIDR(totals.balanceDue)}</span>
        </div>
        {totals.proformaRows.length > 0 ? (
          <>
            <div className="mt-1 flex w-full max-w-xs justify-between border-t border-dashed border-black/50 pt-1">
              <span>Total Estimasi Full Stay</span>
              <span className="tnum font-semibold">{formatIDR(totals.estimateTotal)}</span>
            </div>
            <div className="flex w-full max-w-xs justify-between">
              <span>Estimasi Sisa saat Check-Out</span>
              <span className="tnum font-semibold">{formatIDR(totals.estimateBalance)}</span>
            </div>
          </>
        ) : null}
      </section>

      {totals.payments.length > 0 ? (
        <section className="mt-3 border-t border-black/30 pt-2 text-[10px]">
          <p className="font-semibold uppercase">Riwayat Pembayaran</p>
          {totals.payments.map((payment) => (
            <p key={payment.id}>
              {formatDate(payment.business_date ?? payment.created_at.slice(0, 10))} •{" "}
              {METHOD_LABEL[payment.method] ?? payment.method} • {formatIDR(payment.amount)}
              {payment.reference ? ` • Ref: ${payment.reference}` : ""}
            </p>
          ))}
        </section>
      ) : null}

      {/* Financial documents keep a wet-ink signature block only: the digital
          check-in signature lives on the Guest Registration Card. */}
      <footer className="mt-6 text-center text-[11px]">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="font-semibold uppercase">Tamu / Guest</p>
            <div className="mt-12 border-t border-black pt-1">{guest.full_name}</div>
          </div>
          <div>
            <p className="font-semibold uppercase">Kasir / Front Office</p>
            <div className="mt-12 border-t border-black pt-1">Nama &amp; TTD Kasir</div>
          </div>
        </div>
        <p className="mt-2 text-[9px] text-black/60">
          Tanda tangan manual (tinta basah) pada saat serah terima dokumen.
        </p>
      </footer>
      <p className="mt-4 text-center text-[9px] text-black/60">
        Dicetak dari {property.name} • {formatDateTime(new Date().toISOString(), property.timezone)}
      </p>
    </article>
  );
}

export function InvoiceSheet({
  open,
  onClose,
  folio,
  showSecondWindow = true,
}: {
  open: boolean;
  onClose: () => void;
  folio: FolioData;
  /** Folio Kedua is only printable once it exists on screen. */
  showSecondWindow?: boolean;
}) {
  const [scope, setScope] = useState<InvoiceScope>("A");
  const [includeProforma, setIncludeProforma] = useState(false);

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
        aria-label="Cetak invoice"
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
              <h2 className="text-headline-sm text-on-surface lg:text-headline-md">
                Cetak / PDF Invoice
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
            <div className="mb-space-sm space-y-2">
              <span className="block text-label-md text-on-surface-variant">Scope invoice</span>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {(showSecondWindow
                  ? (["A", "B", "ALL"] as InvoiceScope[])
                  : (["A", "ALL"] as InvoiceScope[])
                ).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setScope(option)}
                    aria-pressed={scope === option}
                    className={`h-9 rounded-lg px-2 text-label-sm transition ${
                      scope === option
                        ? "bg-primary-container text-on-primary shadow-sm"
                        : "bg-surface-container-low text-on-surface-variant"
                    }`}
                  >
                    {SCOPE_LABEL[option]}
                  </button>
                ))}
              </div>
              <label
                className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-label-md ${
                  scope === "B"
                    ? "bg-surface-container text-on-surface-variant"
                    : "bg-surface-container-low text-on-surface"
                }`}
              >
                <input
                  type="checkbox"
                  checked={includeProforma}
                  onChange={(event) => setIncludeProforma(event.target.checked)}
                  disabled={scope === "B"}
                  className="mt-0.5 h-4 w-4 rounded border-outline-variant text-primary"
                />
                <span>
                  Sertakan Estimasi Malam Belum Terposting (Pro-Forma / SPPD)
                  <span className="block text-label-sm text-on-surface-variant">
                    {scope === "B"
                      ? "Malam kamar berada di Folio Utama, jadi pro-forma tidak berlaku untuk Folio Kedua."
                      : "Hanya untuk dokumen cetak. Tidak membuat baris folio_charges dan tidak mengganggu Night Audit."}
                  </span>
                </span>
              </label>
            </div>

            <div className="overflow-x-auto rounded-xl border border-surface-container bg-white shadow-sm">
              <InvoiceDocument folio={folio} scope={scope} includeProforma={includeProforma} />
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
              <Printer className="h-[18px] w-[18px]" /> Print / Save as PDF
            </button>
          </footer>
        </div>
      </div>

      <div id="folio-invoice-print" className="hidden print:block">
        <InvoiceDocument folio={folio} scope={scope} includeProforma={includeProforma} />
      </div>
    </>
  );
}

function ReceiptDocument({
  folio,
  payment,
  sequence,
}: {
  folio: FolioData;
  payment: Payment;
  sequence: number;
}) {
  const { property, reservation, guest } = folio;
  const receiptNo = `KWT-${reservation.code}-${String(sequence).padStart(3, "0")}`;
  const isDeposit = payment.method === "DEPOSIT";
  const method = METHOD_LABEL[payment.method] ?? payment.method;

  return (
    <article className="w-full bg-white p-4 text-black sm:p-6">
      <header className="border-b-2 border-black pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold uppercase leading-tight">{property.name}</h1>
            {property.address ? <p className="text-xs">{property.address}</p> : null}
            <p className="text-xs">{property.phone ? `Telp/WA: ${property.phone}` : ""}</p>
          </div>
          <div className="text-right">
            <p className="text-base font-bold">
              {isDeposit ? "KWITANSI DEPOSIT" : "KWITANSI TERIMA UANG"}
            </p>
            <p className="font-mono text-xs">{receiptNo}</p>
            <p className="text-xs">
              Tanggal: {formatDate(payment.business_date ?? payment.created_at.slice(0, 10))}
            </p>
          </div>
        </div>
      </header>

      <section className="mt-3 space-y-1.5 text-xs">
        <div className="flex gap-2">
          <span className="w-32 flex-shrink-0 text-black/60">Telah diterima dari</span>
          <span className="font-semibold">{guest.full_name}</span>
        </div>
        <div className="flex gap-2">
          <span className="w-32 flex-shrink-0 text-black/60">Booking Code</span>
          <span className="font-mono">{reservation.code}</span>
        </div>
        <div className="flex gap-2">
          <span className="w-32 flex-shrink-0 text-black/60">Kamar / Kategori</span>
          <span>
            {folio.room?.room_number ?? "—"} • {folio.roomType.name}
          </span>
        </div>
        <div className="flex gap-2">
          <span className="w-32 flex-shrink-0 text-black/60">Metode Pembayaran</span>
          <span>{method}</span>
        </div>
        <div className="flex gap-2">
          <span className="w-32 flex-shrink-0 text-black/60">Referensi</span>
          <span>{payment.reference ?? "—"}</span>
        </div>
        <div className="flex gap-2">
          <span className="w-32 flex-shrink-0 text-black/60">Catatan</span>
          <span>{payment.notes ?? "—"}</span>
        </div>
      </section>

      <section className="mt-4 rounded border-2 border-black p-3">
        <p className="text-[10px] font-semibold uppercase tracking-wide">Jumlah Diterima</p>
        <p className="tnum text-2xl font-bold">{formatIDR(payment.amount)}</p>
        <p className="text-[10px] text-black/60">
          {isDeposit
            ? "Dicatat sebagai titipan deposit dan dikembalikan/diaplikasikan sesuai kebijakan properti."
            : "Pembayaran telah diterima dan dicatat pada ledger folio tamu."}
        </p>
      </section>

      <footer className="mt-8 grid grid-cols-2 gap-6 text-center text-[11px]">
        <div>
          <p>Kasir / Front Office</p>
          <div className="mt-10 border-t border-black pt-1">(____________________)</div>
        </div>
        <div>
          <p>Tamu</p>
          <div className="mt-10 border-t border-black pt-1">{guest.full_name}</div>
        </div>
      </footer>
      <p className="mt-4 text-center text-[9px] text-black/60">
        Dicetak {formatDateTime(new Date().toISOString(), property.timezone)} • {receiptNo}
      </p>
    </article>
  );
}

export function PaymentReceiptSheet({
  open,
  onClose,
  folio,
  payment,
  sequence,
}: {
  open: boolean;
  onClose: () => void;
  folio: FolioData;
  payment: Payment | null;
  sequence: number;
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

  if (!open || !payment) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center lg:p-space-lg"
        role="dialog"
        aria-modal="true"
        aria-label="Kwitansi pembayaran"
      >
        <button
          type="button"
          aria-label="Tutup"
          onClick={onClose}
          className="fade-in absolute inset-0 bg-inverse-surface/40 backdrop-blur-[2px]"
        />
        <div className="sheet-in relative flex max-h-[92vh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-2xl bg-surface-container-lowest shadow-xl lg:max-w-2xl lg:rounded-2xl">
          <header className="flex items-start justify-between gap-space-sm px-space-md pb-space-sm pt-space-sm lg:px-space-lg">
            <div className="min-w-0">
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-outline-variant lg:hidden" />
              <h2 className="text-headline-sm text-on-surface">Kwitansi Pembayaran / DP</h2>
              <p className="truncate text-body-sm text-on-surface-variant">
                {folio.reservation.code} • {formatIDR(payment.amount)}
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
              <ReceiptDocument folio={folio} payment={payment} sequence={sequence} />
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
              <Printer className="h-[18px] w-[18px]" /> Print / Save as PDF
            </button>
          </footer>
        </div>
      </div>

      <div id="payment-receipt-print" className="hidden print:block">
        <ReceiptDocument folio={folio} payment={payment} sequence={sequence} />
      </div>
    </>
  );
}
