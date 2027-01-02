"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BedDouble,
  CalendarCheck2,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileDown,
  Layers,
  LockKeyhole,
  MoonStar,
  Printer,
  ReceiptText,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { EmptyState, SectionTitle } from "@/components/ui/primitives";
import { primaryButton } from "@/components/styles";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { nightAuditModeLabel } from "@/lib/timezones";
import { EodBundleSheet } from "@/components/finance/eod-bundle-sheet";
import type { FinanceData, NightAudit, PreAuditReservation } from "@/lib/types";
import { checkIn } from "@/app/actions/bookings";
import { markNoShow, runNightAudit } from "@/app/actions/finance";

function pct(value: number) {
  return `${(Math.round(value * 10) / 10).toLocaleString("id-ID")}%`;
}

function cashierTotal(audit: NightAudit) {
  return Object.values(audit.cashier_summary ?? {}).reduce(
    (total, amount) => total + Number(amount || 0),
    0,
  );
}

function waSummary(audit: NightAudit, hotelName: string) {
  const cashier = audit.cashier_summary ?? {};
  const line = (label: string, value: number) =>
    `• ${label}: ${formatIDR(Number(value || 0))}`;
  return [
    "*MANAGER FLASH REPORT*",
    hotelName,
    `Tanggal Buku: ${formatDate(audit.business_date)}`,
    "",
    `Occupancy: ${pct(audit.occupancy_rate)} (${audit.occupied_rooms}/${audit.total_available_rooms} kamar)`,
    `ARR: ${formatIDR(audit.arr)}`,
    `RevPAR: ${formatIDR(audit.revpar)}`,
    "",
    line("Room Revenue (nett)", audit.room_revenue_nett),
    line("Breakfast Revenue (nett)", audit.breakfast_revenue_nett),
    "",
    "*KASIR*",
    line("Cash", cashier.CASH),
    line("QRIS", cashier.QRIS),
    line("Transfer", cashier.TRANSFER),
    line("EDC", cashier.EDC),
    "",
    `Kamar diposting: ${audit.rooms_posted} • No-show: ${audit.no_shows_marked}`,
    `Audit oleh: ${formatDateTime(audit.created_at)}`,
  ].join("\n");
}

function ChecklistCard({
  icon,
  title,
  items,
  emptyText,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  items: PreAuditReservation[];
  emptyText: string;
  children: (item: PreAuditReservation) => React.ReactNode;
}) {
  const ok = items.length === 0;
  return (
    <section
      className={`rounded-xl border p-space-md shadow-sm ${
        ok ? "border-tertiary/30 bg-tertiary-fixed/30" : "border-error/30 bg-error-container/30"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-lg ${
              ok ? "bg-tertiary text-on-tertiary" : "bg-error text-on-error"
            }`}
          >
            {icon}
          </span>
          <div>
            <p className="text-label-lg text-on-surface">{title}</p>
            <p className="text-label-sm text-on-surface-variant">
              {ok ? emptyText : `${items.length} item perlu tindakan`}
            </p>
          </div>
        </div>
        <Badge tone={ok ? "emerald" : "rose"}>{ok ? "Bersih" : "Pending"}</Badge>
      </div>

      {ok ? null : (
        <ul className="mt-2 flex flex-col gap-1.5">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-lowest px-2.5 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-label-md text-on-surface">
                  {item.guestName} · {item.roomNumber}
                </p>
                <p className="truncate text-label-sm text-on-surface-variant">
                  {item.code} · {formatDate(item.checkIn)} → {formatDate(item.checkOut)}
                  {item.ratePerNight === 0 ? " · Tarif Rp 0" : ""}
                </p>
              </div>
              <div className="flex flex-shrink-0 items-center gap-1.5">{children(item)}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-container-low px-3 py-2">
      <p className="text-label-sm uppercase tracking-wider text-on-surface-variant">{label}</p>
      <p className="tnum text-headline-sm text-on-surface">{value}</p>
    </div>
  );
}

export function NightAuditPanel({ data }: { data: FinanceData }) {
  const [toast, setToast] = useState("");
  const [eodOpen, setEodOpen] = useState(false);
  const [eodDate, setEodDate] = useState(data.currentBusinessDate);
  const latest = data.nightAudits[0] ?? null;
  const alreadyRun = data.nightAudits.some(
    (audit) => audit.business_date === data.currentBusinessDate,
  );
  const totalPending =
    data.preAudit.pendingCheckOut.length +
    data.preAudit.pendingArrival.length +
    data.preAudit.zeroRate.length +
    data.preAudit.unassigned.length;

  async function copySummary() {
    if (!latest) return;
    try {
      await navigator.clipboard.writeText(waSummary(latest, data.propertyName));
      setToast("Ringkasan WA disalin ke clipboard.");
    } catch {
      setToast("Clipboard tidak tersedia. Salin manual dari laporan.");
    }
    window.setTimeout(() => setToast(""), 3500);
  }

  return (
    <div className="flex flex-col gap-space-md">
      {toast ? (
        <p className="rounded-lg bg-tertiary-fixed px-3 py-2 text-label-md text-on-tertiary-fixed">
          {toast}
        </p>
      ) : null}

      <section className="flex flex-wrap items-center justify-between gap-space-md rounded-xl bg-surface-container-lowest p-space-lg shadow-md">
        <div className="flex items-center gap-space-md">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-container text-on-primary">
            <MoonStar className="h-6 w-6" strokeWidth={1.9} />
          </span>
          <div>
            <p className="text-label-sm uppercase tracking-wider text-outline">Night Audit</p>
            <h2 className="text-headline-sm text-on-surface">
              Tutup Buku {formatDate(data.currentBusinessDate)}
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              {totalPending === 0
                ? "Checklist bersih — siap menjalankan Night Audit."
                : `${totalPending} item pre-audit belum selesai.`}
            </p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge tone={data.nightAuditMode === "AUTO" ? "emerald" : "slate"}>
            Night Audit: {nightAuditModeLabel(data.nightAuditMode, data.propertyTimezone)}
          </Badge>
          <Badge tone={data.wallClockDate > data.currentBusinessDate ? "amber" : "slate"}>
            Buku: {formatDate(data.currentBusinessDate)}
          </Badge>
          <span className="text-label-sm text-on-surface-variant">
            Kalender: {formatDate(data.wallClockDate)}
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-space-md xl:grid-cols-2">
        <div className="flex flex-col gap-space-sm">
          <SectionTitle title="Pre-Audit Checklist" />
          <ChecklistCard
            icon={<LockKeyhole className="h-4 w-4" />}
            title="Pending Check-Out"
            items={data.preAudit.pendingCheckOut}
            emptyText="Tidak ada tamu in-house yang melewati check-out."
          >
            {(item) => (
              <Link
                href={`/reservations/${item.id}`}
                className="rounded-md bg-primary-container px-2.5 py-1.5 text-label-sm text-on-primary"
              >
                Folio / Out
              </Link>
            )}
          </ChecklistCard>
          <ChecklistCard
            icon={<CalendarCheck2 className="h-4 w-4" />}
            title="Pending Arrival"
            items={data.preAudit.pendingArrival}
            emptyText="Semua arrival hari buku sudah ditangani."
          >
            {(item) => (
              <>
                <ActionForm
                  action={checkIn}
                  submitLabel="Check-In"
                  pendingLabel="…"
                  submitClassName="rounded-md bg-primary px-2.5 py-1.5 text-label-sm text-on-primary"
                >
                  <input type="hidden" name="reservationId" value={item.id} />
                </ActionForm>
                <ActionForm
                  action={markNoShow}
                  submitLabel="No-Show"
                  pendingLabel="…"
                  submitClassName="rounded-md bg-error-container px-2.5 py-1.5 text-label-sm text-on-error-container"
                >
                  <input type="hidden" name="reservationId" value={item.id} />
                </ActionForm>
              </>
            )}
          </ChecklistCard>
          <ChecklistCard
            icon={<AlertTriangle className="h-4 w-4" />}
            title="Tarif Rp 0"
            items={data.preAudit.zeroRate}
            emptyText="Tidak ada kamar in-house dengan tarif Rp 0."
          >
            {(item) => (
              <Link
                href={`/reservations/${item.id}`}
                className="rounded-md bg-surface-container px-2.5 py-1.5 text-label-sm text-on-surface"
              >
                Lengkapi
              </Link>
            )}
          </ChecklistCard>
          <ChecklistCard
            icon={<BedDouble className="h-4 w-4" />}
            title="Kamar Belum Ditentukan"
            items={data.preAudit.unassigned}
            emptyText="Semua arrival hari ini sudah dapat kamar."
          >
            {(item) => (
              <Link
                href={`/reservations/${item.id}`}
                className="rounded-md bg-surface-container px-2.5 py-1.5 text-label-sm text-on-surface"
              >
                Assign
              </Link>
            )}
          </ChecklistCard>
        </div>

        <div className="flex flex-col gap-space-sm">
          <section className="rounded-xl bg-surface-container-lowest p-space-lg shadow-md">
            <div className="flex items-start gap-space-sm">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary-container text-on-secondary-container">
                <MoonStar className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-label-lg text-on-surface">Jalankan Night Audit</p>
                <p className="text-body-sm text-on-surface-variant">
                  Posting 1 malam untuk semua in-house, simpan Manager Flash Report, lalu majukan
                  tanggal buku +1 hari. Posting hari sebelumnya otomatis terkunci.
                </p>
              </div>
            </div>
            {data.canNightAudit ? (
              alreadyRun ? (
                <p className="mt-3 rounded-lg bg-tertiary-fixed px-3 py-2 text-label-md text-on-tertiary-fixed">
                  <CheckCircle2 className="mr-1 inline h-4 w-4" /> Night Audit untuk tanggal buku ini
                  sudah dijalankan.
                </p>
              ) : (
                <ActionForm
                  action={runNightAudit}
                  className="mt-3"
                  submitLabel={`Jalankan Night Audit — Tutup Buku ${formatDate(data.currentBusinessDate)}`}
                  pendingLabel="Menjalankan Night Audit…"
                  submitClassName={`${primaryButton} w-full`}
                />
              )
            ) : (
              <p className="mt-3 rounded-lg bg-surface-container px-3 py-2 text-label-md text-on-surface-variant">
                Read-only. Hubungi Owner / role dengan izin <b>night_audit</b> untuk menutup buku.
              </p>
            )}
            {data.preAudit.pendingCheckOut.length > 0 ||
            data.preAudit.pendingArrival.length > 0 ? (
              <p className="mt-2 text-label-sm text-error">
                Ada item pending. Night Audit tetap bisa dijalankan, tetapi tamu in-house yang
                check-out lewat tanggal buku akan diposting 1 malam.
              </p>
            ) : null}
          </section>

          <section className="rounded-xl bg-surface-container-lowest p-space-lg shadow-md">
            <div className="flex items-start gap-space-sm">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-tertiary-container text-on-tertiary-container">
                <Layers className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <p className="text-label-lg text-on-surface">Laporan Gabungan Harian (EOD Bundle)</p>
                <p className="text-body-sm text-on-surface-variant">
                  Konsolidasi seluruh shift (Pagi, Sore, Malam) pada satu tanggal buku: Sales Summary +
                  Cashier Summary + breakdown per shift dalam satu PDF siap accounting.
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="flex-1">
                <span className="mb-1 block text-label-sm uppercase tracking-wide text-on-surface-variant">
                  Tanggal Buku
                </span>
                <input
                  type="date"
                  value={eodDate}
                  onChange={(event) => setEodDate(event.target.value)}
                  aria-label="Tanggal buku laporan gabungan"
                  className="h-10 w-full rounded-lg bg-surface-container-low px-3 text-label-md text-on-surface outline-none focus:ring-2 focus:ring-primary"
                />
              </label>
              <button
                type="button"
                onClick={() => setEodOpen(true)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary-container px-3 text-label-md text-on-primary shadow-sm"
              >
                <Printer className="h-4 w-4" strokeWidth={1.9} /> Cetak / PDF EOD Bundle
              </button>
            </div>
          </section>

          {latest ? (
            <section className="rounded-xl bg-surface-container-lowest p-space-lg shadow-md">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-label-sm uppercase tracking-wider text-outline">
                    Manager Flash Report
                  </p>
                  <h3 className="text-headline-sm text-on-surface">
                    {formatDate(latest.business_date)}
                  </h3>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={copySummary}
                    className="flex h-9 items-center gap-1.5 rounded-lg bg-surface-container px-2.5 text-label-sm text-on-surface"
                  >
                    <ClipboardCopy className="h-4 w-4 text-primary" /> Salin Ringkasan WA
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex h-9 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-label-sm text-on-primary"
                  >
                    <FileDown className="h-4 w-4" /> Export PDF
                  </button>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Metric label="Occupancy" value={pct(latest.occupancy_rate)} />
                <Metric label="ARR" value={formatIDR(latest.arr)} />
                <Metric label="RevPAR" value={formatIDR(latest.revpar)} />
                <Metric label="Room Nett" value={formatIDR(latest.room_revenue_nett)} />
                <Metric label="Breakfast Nett" value={formatIDR(latest.breakfast_revenue_nett)} />
                <Metric label="Kas Masuk" value={formatIDR(cashierTotal(latest))} />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(["CASH", "QRIS", "TRANSFER", "EDC", "CITY_LEDGER", "REFUND"] as const).map((method) => (
                  <div key={method} className="rounded-lg bg-surface-container-low px-2.5 py-1.5">
                    <p className="text-label-sm text-on-surface-variant">{method}</p>
                    <p className="tnum text-label-md text-on-surface">
                      {formatIDR(Number(latest.cashier_summary?.[method] ?? 0))}
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-label-sm text-on-surface-variant">
                {latest.occupied_rooms}/{latest.total_available_rooms} kamar terisi •{" "}
                {latest.rooms_posted} kamar diposting • {latest.no_shows_marked} no-show
              </p>
            </section>
          ) : (
            <EmptyState
              icon={<ReceiptText className="h-5 w-5" />}
              title="Belum ada Night Audit"
              hint="Jalankan Night Audit pertama untuk membuat Manager Flash Report."
            />
          )}

          {data.nightAudits.length > 0 ? (
            <section className="rounded-xl bg-surface-container-lowest p-space-lg shadow-md">
              <SectionTitle title="Riwayat Night Audit" />
              <ul className="flex flex-col divide-y divide-outline-variant">
                {data.nightAudits.map((audit) => (
                  <li key={audit.id} className="flex items-center justify-between gap-2 py-2">
                    <div>
                      <p className="text-label-md text-on-surface">
                        {formatDate(audit.business_date)}
                      </p>
                      <p className="text-label-sm text-on-surface-variant">
                        {pct(audit.occupancy_rate)} · {formatIDR(audit.room_revenue_nett)}
                      </p>
                    </div>
                    <span className="flex items-center gap-1 text-label-sm text-tertiary">
                      <Check className="h-3.5 w-3.5" />
                      {audit.run_by_label === "Auto System" ? "Auto System" : "Manual"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>

      <EodBundleSheet
        open={eodOpen}
        onClose={() => setEodOpen(false)}
        businessDate={eodDate || data.currentBusinessDate}
      />

      {latest ? (
        <div id="night-audit-print" className="hidden print:block">
          <div className="mb-4 border-b border-black pb-2">
            <h1 className="text-xl font-bold">{data.propertyName}</h1>
            <p className="text-sm">Manager Flash Report — {formatDate(latest.business_date)}</p>
            <p className="text-xs">Dicetak {formatDateTime(new Date().toISOString())}</p>
          </div>
          <table className="w-full text-sm">
            <tbody>
              <tr><td>Occupancy</td><td className="text-right">{pct(latest.occupancy_rate)} ({latest.occupied_rooms}/{latest.total_available_rooms})</td></tr>
              <tr><td>ARR</td><td className="text-right">{formatIDR(latest.arr)}</td></tr>
              <tr><td>RevPAR</td><td className="text-right">{formatIDR(latest.revpar)}</td></tr>
              <tr><td>Room Revenue (nett)</td><td className="text-right">{formatIDR(latest.room_revenue_nett)}</td></tr>
              <tr><td>Breakfast Revenue (nett)</td><td className="text-right">{formatIDR(latest.breakfast_revenue_nett)}</td></tr>
              <tr><td>Cash</td><td className="text-right">{formatIDR(Number(latest.cashier_summary?.CASH ?? 0))}</td></tr>
              <tr><td>QRIS</td><td className="text-right">{formatIDR(Number(latest.cashier_summary?.QRIS ?? 0))}</td></tr>
              <tr><td>Transfer</td><td className="text-right">{formatIDR(Number(latest.cashier_summary?.TRANSFER ?? 0))}</td></tr>
              <tr><td>EDC</td><td className="text-right">{formatIDR(Number(latest.cashier_summary?.EDC ?? 0))}</td></tr>
              <tr><td>Rooms posted</td><td className="text-right">{latest.rooms_posted}</td></tr>
              <tr><td>No-shows</td><td className="text-right">{latest.no_shows_marked}</td></tr>
            </tbody>
          </table>
          <p className="mt-4 flex items-center gap-1 text-xs">
            <Printer className="h-3 w-3" /> Gunakan Print → Save as PDF.
          </p>
        </div>
      ) : null}
    </div>
  );
}
