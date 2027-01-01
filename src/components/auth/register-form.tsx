"use client";

import { useState } from "react";
import { BadgeCheck, BedDouble, Sparkles } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/primitives";
import { inputClass } from "@/components/styles";
import {
  EXTRA_ROOM_PRICE,
  PLAN_CATALOG,
  PLAN_KEYS,
  TRIAL_DAYS,
  formatMonthlyPrice,
  formatRupiah,
  recommendPlanForRooms,
} from "@/lib/billing";
import {
  DEFAULT_NIGHT_AUDIT_MODE,
  DEFAULT_TIMEZONE,
  NIGHT_AUDIT_MODE_OPTIONS,
  TIMEZONE_OPTIONS,
} from "@/lib/timezones";
import { signUp } from "@/app/actions/auth";

export function RegisterForm() {
  const [roomCount, setRoomCount] = useState(10);

  return (
    <ActionForm
      action={signUp}
      submitLabel={`Mulai Trial ${TRIAL_DAYS} Hari`}
      pendingLabel="Membuat workspace…"
      className="space-y-3"
    >
      <Field label="Nama Hotel">
        <input
          className={inputClass}
          name="propertyName"
          placeholder="Hotel Melina Nusantara"
          autoComplete="organization"
          required
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kota">
          <input
            className={inputClass}
            name="city"
            placeholder="Yogyakarta"
            autoComplete="address-level2"
            required
          />
        </Field>
        <Field label="Nama Owner">
          <input className={inputClass} name="fullName" placeholder="Rani Puspita" autoComplete="name" required />
        </Field>
      </div>
      <Field label="Email">
        <input
          className={inputClass}
          type="email"
          name="email"
          autoComplete="email"
          placeholder="owner@hotel.id"
          required
        />
      </Field>
      <Field label="Password" hint="Minimal 8 karakter.">
        <input
          className={inputClass}
          type="password"
          name="password"
          autoComplete="new-password"
          minLength={8}
          placeholder="••••••••"
          required
        />
      </Field>
      <Field label="Perkiraan Jumlah Kamar" hint="Dipakai untuk menghitung paket paling hemat.">
        <input
          className={inputClass}
          type="number"
          name="roomCount"
          inputMode="numeric"
          min={1}
          max={500}
          value={roomCount}
          onChange={(event) => setRoomCount(Math.max(1, Math.min(500, Number(event.target.value) || 1)))}
          required
        />
      </Field>

      <Field label="Zona Waktu" hint="Menentukan jam 00:00 properti untuk Night Audit dan semua laporan.">
        <select className={inputClass} name="timezone" defaultValue={DEFAULT_TIMEZONE}>
          {TIMEZONE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </Field>

      <Field
        label="Mode Night Audit"
        hint={NIGHT_AUDIT_MODE_OPTIONS.find((option) => option.value === "AUTO")?.hint}
      >
        <select className={inputClass} name="nightAuditMode" defaultValue={DEFAULT_NIGHT_AUDIT_MODE}>
          {NIGHT_AUDIT_MODE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </Field>

      <PricingPreview roomCount={roomCount} />
    </ActionForm>
  );
}

function PricingPreview({ roomCount }: { roomCount: number }) {
  const quote = recommendPlanForRooms(roomCount);
  const baseRooms = PLAN_CATALOG[quote.plan].baseRooms;

  return (
    <section className="rounded-xl border border-primary-fixed bg-surface-container-low p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 text-label-md text-primary">
          <Sparkles className="h-4 w-4" /> Rekomendasi paket
        </div>
        <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-tertiary-fixed px-2.5 py-0.5 text-label-sm font-semibold text-on-tertiary-fixed">
          <BadgeCheck className="h-3.5 w-3.5" /> Gratis Trial {TRIAL_DAYS} Hari
        </span>
      </div>

      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-headline-sm text-on-surface">
            <BedDouble className="h-4 w-4 text-primary" /> Paket {PLAN_CATALOG[quote.plan].label}
          </p>
          <p className="mt-0.5 text-body-sm text-on-surface-variant">
            {baseRooms} kamar termasuk
            {quote.extraRooms > 0
              ? ` + ${quote.extraRooms} kamar tambahan (${formatRupiah(EXTRA_ROOM_PRICE)}/kamar)`
              : " tanpa kamar tambahan"}
          </p>
        </div>
        <p className="tnum flex-shrink-0 text-right text-headline-md text-primary">
          {formatRupiah(quote.monthlyPrice)}
          <span className="block text-label-sm font-normal text-on-surface-variant">/ bulan</span>
        </p>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-surface-container pt-2.5 text-label-sm text-on-surface-variant">
        <p>
          Kuota kamar: <span className="font-semibold text-on-surface">{quote.maxRooms} kamar</span>
        </p>
        <p className="text-right">
          Setelah trial: <span className="font-semibold text-on-surface">{formatMonthlyPrice(quote.monthlyPrice)}</span>
        </p>
      </div>

      <details className="mt-2.5">
        <summary className="cursor-pointer text-label-sm font-semibold text-primary">Lihat semua paket</summary>
        <ul className="mt-2 space-y-1 text-label-sm text-on-surface-variant">
          {PLAN_KEYS.map((key) => {
            const plan = PLAN_CATALOG[key];
            const recommended = key === quote.plan;
            return (
              <li key={key} className="flex items-center justify-between gap-2">
                <span className={recommended ? "font-semibold text-on-surface" : ""}>
                  {plan.label} · {plan.baseRooms} kamar
                </span>
                <span className={recommended ? "tnum font-semibold text-primary" : "tnum"}>
                  {formatRupiah(plan.basePrice)}
                </span>
              </li>
            );
          })}
        </ul>
      </details>
    </section>
  );
}
