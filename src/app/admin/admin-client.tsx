"use client";

import { useMemo, useState } from "react";
import {
  Ban,
  BedDouble,
  CalendarClock,
  CheckCircle2,
  Pencil,
  PlusCircle,
  Search,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import {
  PLAN_CATALOG,
  PLAN_KEYS,
  daysUntil,
  formatMonthlyPrice,
  formatRupiah,
  maxRoomsFor,
  monthlyPriceFor,
  planLabel,
  subscriptionStatusLabel,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from "@/lib/billing";
import { formatDate } from "@/lib/format";
import type { PlatformProperty } from "@/lib/types";
import type { AdminKpi } from "@/lib/platform-admin";
import {
  adminExtendSubscription,
  adminSignOut,
  adminToggleSuspension,
  adminUpdateSubscription,
} from "@/app/actions/platform";

type StatusFilter = "ALL" | SubscriptionStatus;

const STATUS_STYLE: Record<SubscriptionStatus, string> = {
  ACTIVE: "bg-[#67f4b7]/15 text-[#67f4b7] ring-1 ring-[#67f4b7]/30",
  TRIAL: "bg-[#f7c948]/15 text-[#f7c948] ring-1 ring-[#f7c948]/30",
  SUSPENDED: "bg-[#ffb4ab]/15 text-[#ffb4ab] ring-1 ring-[#ffb4ab]/30",
};

const compactButton =
  "inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-white/10 px-2.5 text-label-sm text-white/80 transition hover:bg-white/20 hover:text-white";

function dueLabel(property: PlatformProperty): { text: string; tone: string } {
  const due = property.subscription_status === "TRIAL" ? property.trial_ends_at : property.subscription_ends_at;
  if (!due) return { text: "Tanpa jatuh tempo", tone: "text-white/40" };
  const remaining = daysUntil(due) ?? 0;
  if (remaining < 0) return { text: `Lewat ${Math.abs(remaining)} hari`, tone: "text-[#ffb4ab]" };
  if (remaining === 0) return { text: "Hari ini", tone: "text-[#f7c948]" };
  return { text: `${remaining} hari lagi`, tone: remaining <= 7 ? "text-[#f7c948]" : "text-white/50" };
}

export function AdminDashboard({
  adminName,
  kpi,
  properties,
  loadError,
}: {
  adminName: string;
  kpi: AdminKpi;
  properties: PlatformProperty[];
  loadError?: string | null;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [editing, setEditing] = useState<PlatformProperty | null>(null);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return properties.filter((property) => {
      const matchesStatus = statusFilter === "ALL" || property.subscription_status === statusFilter;
      const matchesQuery =
        !needle ||
        property.name.toLowerCase().includes(needle) ||
        (property.city ?? "").toLowerCase().includes(needle);
      return matchesStatus && matchesQuery;
    });
  }, [properties, query, statusFilter]);

  const filters: { key: StatusFilter; label: string; count: number }[] = [
    { key: "ALL", label: "Semua", count: properties.length },
    { key: "ACTIVE", label: "Aktif", count: kpi.activeProperties },
    { key: "TRIAL", label: "Trial", count: kpi.trialProperties },
    { key: "SUSPENDED", label: "Suspended", count: kpi.suspendedProperties },
  ];

  return (
    <div className="min-h-dvh bg-[#0b1c30] pb-16 text-white">
      <header className="border-b border-white/10 px-4 py-5 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
              <ShieldCheck className="h-5 w-5" strokeWidth={1.9} />
            </span>
            <div>
              <p className="text-label-sm uppercase tracking-[0.18em] text-white/40">Platform Console</p>
              <h1 className="text-headline-md text-white">Dashboard Pemilik Sistem</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-label-md font-semibold text-white">{adminName}</p>
              <p className="text-label-sm text-white/40">Pemilik Sistem</p>
            </div>
            <form action={adminSignOut}>
              <button type="submit" className={compactButton}>
                Keluar
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-5 sm:px-8">
        {loadError ? (
          <p className="mb-4 rounded-xl bg-[#ffb4ab]/15 px-3 py-2 text-body-sm text-[#ffb4ab] ring-1 ring-[#ffb4ab]/30">
            {loadError}
          </p>
        ) : null}

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            icon={<ShieldCheck className="h-4 w-4" />}
            label="Total Hotel Partner"
            value={String(kpi.totalProperties)}
            hint={`${kpi.activeProperties} aktif · ${kpi.trialProperties} trial · ${kpi.suspendedProperties} suspended`}
          />
          <KpiCard
            icon={<BedDouble className="h-4 w-4" />}
            label="Total Kamar Dikelola"
            value={String(kpi.totalRooms)}
            hint="Seluruh kamar pada semua properti"
          />
          <KpiCard
            icon={<Wallet className="h-4 w-4" />}
            label="Estimasi MRR (Bulanan)"
            value={formatRupiah(kpi.mrr)}
            hint="Hanya hotel berstatus ACTIVE"
          />
          <KpiCard
            icon={<CalendarClock className="h-4 w-4" />}
            label="Segera Jatuh Tempo (≤ 7 Hari)"
            value={String(kpi.dueSoon)}
            hint="Aktif atau trial yang berakhir dalam 7 hari"
            alert={kpi.dueSoon > 0}
          />
        </section>

        <section className="mt-5 rounded-2xl bg-white/[0.04] ring-1 ring-white/10">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
            <h2 className="text-headline-sm text-white">Manajemen Partner</h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
                <Search className="h-4 w-4 text-white/40" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Cari hotel atau kota…"
                  className="w-44 bg-transparent text-body-sm text-white outline-none placeholder:text-white/30 sm:w-56"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {filters.map((filter) => (
                  <button
                    key={filter.key}
                    type="button"
                    onClick={() => setStatusFilter(filter.key)}
                    className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-label-sm transition ${
                      statusFilter === filter.key
                        ? "bg-white font-semibold text-[#0b1c30]"
                        : "bg-white/5 text-white/60 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {filter.label}
                    <span className={statusFilter === filter.key ? "text-[#0b1c30]/60" : "text-white/40"}>
                      {filter.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1020px] border-collapse text-left">
              <thead>
                <tr className="text-label-sm uppercase tracking-wider text-white/40">
                  <th className="px-4 py-2.5 font-medium">Hotel &amp; Kota</th>
                  <th className="px-3 py-2.5 font-medium">Kuota Kamar</th>
                  <th className="px-3 py-2.5 font-medium">Paket &amp; Add-On</th>
                  <th className="px-3 py-2.5 font-medium">Tagihan/Bln</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Jatuh Tempo</th>
                  <th className="px-3 py-2.5 font-medium">Tanggal Buku</th>
                  <th className="px-4 py-2.5 font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((property) => {
                  const maxRooms = maxRoomsFor(property.subscription_plan, property.extra_rooms);
                  const price = monthlyPriceFor(property.subscription_plan, property.extra_rooms);
                  const due = dueLabel(property);
                  const dueDate =
                    property.subscription_status === "TRIAL"
                      ? property.trial_ends_at
                      : property.subscription_ends_at;
                  const full = property.activeRooms >= maxRooms;

                  return (
                    <tr key={property.id} className="border-t border-white/5 align-top hover:bg-white/[0.03]">
                      <td className="px-4 py-3">
                        <p className="text-body-md font-semibold text-white">{property.name}</p>
                        <p className="text-label-sm text-white/40">
                          {property.city ?? "Kota belum diisi"} · {property.monthlyReservations} reservasi bulan ini
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className={`tnum text-body-sm font-semibold ${full ? "text-[#f7c948]" : "text-white"}`}>
                          {property.activeRooms} / {maxRooms}
                        </p>
                        <p className="text-label-sm text-white/40">kamar terpakai</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="text-body-sm font-semibold text-white">
                          Paket {planLabel(property.subscription_plan)}
                        </p>
                        <p className="text-label-sm text-white/40">
                          {property.extra_rooms > 0
                            ? `+${property.extra_rooms} kamar tambahan`
                            : "Tanpa kamar tambahan"}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="tnum text-body-sm font-semibold text-white">{formatRupiah(price)}</p>
                        <p className="text-label-sm text-white/40">per bulan</p>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-label-sm font-semibold ${
                            STATUS_STYLE[property.subscription_status]
                          }`}
                        >
                          {subscriptionStatusLabel(property.subscription_status)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <p className="text-body-sm text-white">
                          {dueDate ? formatDate(dueDate.slice(0, 10)) : "—"}
                        </p>
                        <p className={`text-label-sm ${due.tone}`}>{due.text}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <p className="text-body-sm text-white">
                          {property.currentBusinessDate ? formatDate(property.currentBusinessDate) : "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex w-[190px] flex-col gap-1.5">
                          <button type="button" onClick={() => setEditing(property)} className={compactButton}>
                            <Pencil className="h-3.5 w-3.5" /> Ubah Paket / Kamar
                          </button>
                          <ActionForm
                            action={adminExtendSubscription}
                            submitLabel="Perpanjang +30 Hari"
                            pendingLabel="Memproses…"
                            submitClassName={compactButton}
                            submitIcon={<PlusCircle className="h-3.5 w-3.5" />}
                            className="space-y-1 text-label-sm text-white/60"
                          >
                            <input type="hidden" name="propertyId" value={property.id} />
                          </ActionForm>
                          <ActionForm
                            action={adminToggleSuspension}
                            submitLabel={property.subscription_status === "SUSPENDED" ? "Aktifkan" : "Suspend"}
                            pendingLabel="Memproses…"
                            submitClassName={compactButton}
                            className="space-y-1 text-label-sm text-white/60"
                            submitIcon={
                              property.subscription_status === "SUSPENDED" ? (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              ) : (
                                <Ban className="h-3.5 w-3.5" />
                              )
                            }
                          >
                            <input type="hidden" name="propertyId" value={property.id} />
                          </ActionForm>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-body-sm text-white/40">
                      Tidak ada hotel partner yang cocok dengan filter ini.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        <p className="mt-4 text-label-sm text-white/30">
          Tagihan dihitung otomatis dari paket + kamar tambahan (Rp 15.000/kamar/bulan). Konfirmasi pembayaran
          manual, lalu tekan “Perpanjang +30 Hari”.
        </p>
      </main>

      <BottomSheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Ubah Paket / Kamar"
        subtitle={editing ? `${editing.name}${editing.city ? ` — ${editing.city}` : ""}` : undefined}
      >
        {editing ? <SubscriptionEditor property={editing} onSaved={() => setEditing(null)} /> : null}
      </BottomSheet>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  hint,
  alert = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
  alert?: boolean;
}) {
  return (
    <article
      className={`rounded-2xl p-4 ring-1 ${
        alert ? "bg-[#f7c948]/10 ring-[#f7c948]/30" : "bg-white/[0.04] ring-white/10"
      }`}
    >
      <div className="flex items-center gap-2 text-white/50">
        <span
          className={`flex h-7 w-7 items-center justify-center rounded-lg ${
            alert ? "bg-[#f7c948]/20 text-[#f7c948]" : "bg-white/10 text-white/70"
          }`}
        >
          {icon}
        </span>
        <p className="text-label-sm uppercase tracking-wider">{label}</p>
      </div>
      <p className="tnum mt-2 text-[26px] font-semibold leading-tight text-white">{value}</p>
      <p className="mt-0.5 text-label-sm text-white/40">{hint}</p>
    </article>
  );
}

function SubscriptionEditor({
  property,
  onSaved,
}: {
  property: PlatformProperty;
  onSaved: () => void;
}) {
  const [plan, setPlan] = useState<SubscriptionPlan>(property.subscription_plan);
  const [extraRooms, setExtraRooms] = useState(property.extra_rooms);
  const [status, setStatus] = useState<SubscriptionStatus>(property.subscription_status);
  const [endsAt, setEndsAt] = useState(
    (property.subscription_ends_at ?? property.trial_ends_at ?? "").slice(0, 10),
  );

  const price = monthlyPriceFor(plan, extraRooms);
  const maxRooms = maxRoomsFor(plan, extraRooms);

  return (
    <ActionForm
      action={adminUpdateSubscription}
      submitLabel="Simpan Langganan"
      pendingLabel="Menyimpan…"
      onSuccess={onSaved}
      className="space-y-3"
    >
      <input type="hidden" name="propertyId" value={property.id} />

      <label className="block">
        <span className="mb-1.5 block text-label-md text-on-surface-variant">Paket</span>
        <select
          className="w-full rounded-xl bg-surface-container-low px-3.5 py-2.5 text-body-md text-on-surface outline-none focus:ring-2 focus:ring-primary"
          name="plan"
          value={plan}
          onChange={(event) => setPlan(event.target.value as SubscriptionPlan)}
        >
          {PLAN_KEYS.map((key) => (
            <option key={key} value={key}>
              {PLAN_CATALOG[key].label} — {PLAN_CATALOG[key].baseRooms} kamar ·{" "}
              {formatRupiah(PLAN_CATALOG[key].basePrice)}
            </option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1.5 block text-label-md text-on-surface-variant">Kamar tambahan</span>
          <input
            className="w-full rounded-xl bg-surface-container-low px-3.5 py-2.5 text-body-md text-on-surface outline-none focus:ring-2 focus:ring-primary"
            type="number"
            name="extraRooms"
            min={0}
            max={500}
            value={extraRooms}
            onChange={(event) => setExtraRooms(Math.max(0, Math.min(500, Number(event.target.value) || 0)))}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-label-md text-on-surface-variant">Status</span>
          <select
            className="w-full rounded-xl bg-surface-container-low px-3.5 py-2.5 text-body-md text-on-surface outline-none focus:ring-2 focus:ring-primary"
            name="status"
            value={status}
            onChange={(event) => setStatus(event.target.value as SubscriptionStatus)}
          >
            <option value="TRIAL">Trial</option>
            <option value="ACTIVE">Aktif</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </label>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-label-md text-on-surface-variant">Berlaku sampai</span>
        <input
          className="w-full rounded-xl bg-surface-container-low px-3.5 py-2.5 text-body-md text-on-surface outline-none focus:ring-2 focus:ring-primary"
          type="date"
          name="endsAt"
          value={endsAt}
          onChange={(event) => setEndsAt(event.target.value)}
        />
        <span className="mt-1 block text-label-sm text-on-surface-variant">
          Kosongkan bila hotel tidak memiliki tanggal jatuh tempo.
        </span>
      </label>

      <div className="rounded-xl bg-surface-container-low p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-label-md text-on-surface-variant">Kuota kamar</span>
          <span className="tnum text-body-md font-semibold text-on-surface">{maxRooms} kamar</span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="text-label-md text-on-surface-variant">Tagihan bulanan</span>
          <span className="tnum text-body-md font-semibold text-primary">{formatMonthlyPrice(price)}</span>
        </div>
        {extraRooms > 0 ? (
          <p className="mt-1 text-label-sm text-on-surface-variant">
            {PLAN_CATALOG[plan].baseRooms} kamar paket + {extraRooms} × Rp 15.000 = {formatRupiah(price)}
          </p>
        ) : null}
      </div>
    </ActionForm>
  );
}
