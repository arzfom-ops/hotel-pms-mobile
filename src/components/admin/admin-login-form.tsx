"use client";

import { ActionForm } from "@/components/ui/action-form";
import { adminSignIn } from "@/app/actions/platform";

const darkInput =
  "w-full rounded-xl bg-white/5 px-3.5 py-2.5 text-[15px] text-white outline-none ring-1 ring-white/10 transition placeholder:text-white/30 focus:bg-white/10 focus:ring-2 focus:ring-white/40";

export function AdminLoginForm() {
  return (
    <ActionForm
      action={adminSignIn}
      submitLabel="Masuk sebagai Pemilik Sistem"
      pendingLabel="Memverifikasi…"
      submitClassName="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 text-label-lg font-semibold text-[#0b1c30] shadow-sm transition hover:bg-white/90 active:scale-[0.99] disabled:opacity-60"
      className="space-y-3"
    >
      <label className="block">
        <span className="mb-1.5 block text-label-md text-white/60">Email Pemilik Sistem</span>
        <input
          className={darkInput}
          type="email"
          name="email"
          autoComplete="email"
          placeholder="owner@platform.id"
          required
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-label-md text-white/60">Password</span>
        <input
          className={darkInput}
          type="password"
          name="password"
          autoComplete="current-password"
          placeholder="••••••••"
          required
        />
      </label>
    </ActionForm>
  );
}
