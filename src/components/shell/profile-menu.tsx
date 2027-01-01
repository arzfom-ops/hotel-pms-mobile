"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ChevronDown, Eye, EyeOff, KeyRound, LogOut, UserRound } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { changeMyPassword, updateMyProfile } from "@/app/actions/profile";
import type { ActionState } from "@/app/actions/_context";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Field } from "@/components/ui/primitives";
import { Toast } from "@/components/ui/toast";
import { inputClass } from "@/components/styles";
import { initials } from "@/lib/format";

type Sheet = "profile" | "password";

const menuItemClass =
  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-label-md text-on-surface transition hover:bg-surface-container-low";

/**
 * Avatar menu of the signed-in account: display name, email and the role of the
 * active branch, plus Edit Profil / Ubah Password / Sign Out. The same component
 * drives the mobile header (avatar only) and the desktop topbar (avatar + name).
 */
export function ProfileMenu({
  staffName,
  staffEmail,
  roleName,
  propertyName,
  isDemo = false,
  variant = "mobile",
}: {
  staffName: string;
  staffEmail: string;
  roleName: string;
  propertyName: string;
  isDemo?: boolean;
  variant?: "mobile" | "desktop";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openSheet = (next: Sheet) => {
    setOpen(false);
    setSheet(next);
  };

  const onProfileSaved = useCallback(
    (state: ActionState) => {
      setSheet(null);
      setToast(state.message || "Nama lengkap berhasil diperbarui.");
      router.refresh();
    },
    [router],
  );

  const onPasswordSaved = useCallback((state: ActionState) => {
    setSheet(null);
    setToast(state.message || "Password berhasil diperbarui.");
  }, []);

  const closeToast = useCallback(() => setToast(null), []);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Buka menu profil"
        title={staffName}
        className={
          variant === "desktop"
            ? "flex items-center gap-space-sm rounded-xl py-1 pl-1 pr-2 text-left transition hover:bg-surface-container-low"
            : "flex h-8 w-8 items-center justify-center rounded-full bg-primary text-label-sm text-on-primary transition active:scale-95"
        }
      >
        <span
          className={
            variant === "desktop"
              ? "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary text-label-sm text-on-primary"
              : undefined
          }
        >
          {initials(staffName)}
        </span>
        {variant === "desktop" ? (
          <>
            <span className="flex min-w-0 flex-col">
              <span className="max-w-[11rem] truncate text-label-lg leading-tight text-on-surface">
                {staffName}
              </span>
              <span className="max-w-[11rem] truncate text-label-sm text-on-surface-variant">
                {roleName}
              </span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 flex-shrink-0 text-on-surface-variant transition ${
                open ? "rotate-180" : ""
              }`}
            />
          </>
        ) : null}
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Menu profil"
          className="absolute right-0 z-[70] mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl bg-surface-container-lowest shadow-xl ring-1 ring-outline-variant/40"
        >
          <div className="flex items-start gap-2.5 px-3 py-3">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-primary text-label-lg text-on-primary">
              {initials(staffName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-label-lg font-semibold text-on-surface">{staffName}</p>
              <p className="truncate text-label-sm text-on-surface-variant">{staffEmail}</p>
              <span className="mt-1 flex flex-wrap items-center gap-1">
                <span className="inline-flex items-center rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                  {roleName}
                </span>
                {isDemo ? (
                  <span className="inline-flex items-center rounded-full bg-surface-container-high px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-on-surface-variant">
                    Mode Demo
                  </span>
                ) : null}
              </span>
            </div>
          </div>

          <p className="truncate border-y border-surface-container bg-surface-container-low/60 px-3 py-1.5 text-label-sm text-on-surface-variant">
            {propertyName}
          </p>

          <div className="p-1">
            <button type="button" role="menuitem" onClick={() => openSheet("profile")} className={menuItemClass}>
              <UserRound className="h-4 w-4 flex-shrink-0 text-on-surface-variant" strokeWidth={1.9} />
              Edit Profil
            </button>
            <button type="button" role="menuitem" onClick={() => openSheet("password")} className={menuItemClass}>
              <KeyRound className="h-4 w-4 flex-shrink-0 text-on-surface-variant" strokeWidth={1.9} />
              Ubah Password
            </button>
          </div>

          <form action={signOut} className="border-t border-surface-container p-1">
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-label-md text-error transition hover:bg-error-container/40"
            >
              <LogOut className="h-4 w-4 flex-shrink-0" strokeWidth={1.9} />
              Sign Out / Keluar
            </button>
          </form>
        </div>
      ) : null}

      <Portal>
        <BottomSheet
          open={sheet === "profile"}
          onClose={() => setSheet(null)}
          title="Edit Profil"
          subtitle="Nama lengkap tampil di header dan dokumen tamu."
        >
          {isDemo ? (
            <DemoNotice message="Perubahan profil tidak tersedia di Mode Demo." />
          ) : (
            <ActionForm
              action={updateMyProfile}
              submitLabel="Simpan Profil"
              pendingLabel="Menyimpan…"
              onSuccess={onProfileSaved}
            >
              <Field label="Nama Lengkap">
                <input
                  className={inputClass}
                  name="fullName"
                  defaultValue={staffName}
                  placeholder="Nama lengkap staf"
                  maxLength={120}
                  required
                />
              </Field>
              <Field label="Email" hint="Email login tidak dapat diubah di sini.">
                <input className={inputClass} type="email" value={staffEmail} readOnly disabled />
              </Field>
            </ActionForm>
          )}
        </BottomSheet>

        <BottomSheet
          open={sheet === "password"}
          onClose={() => setSheet(null)}
          title="Ubah Password"
          subtitle="Masukkan password saat ini untuk memverifikasi perubahan."
        >
          {isDemo ? (
            <DemoNotice message="Ubah password tidak tersedia di Mode Demo." />
          ) : (
            <ActionForm
              action={changeMyPassword}
              submitLabel="Perbarui Password"
              pendingLabel="Menyimpan…"
              onSuccess={onPasswordSaved}
            >
              <PasswordField
                name="currentPassword"
                label="Password Saat Ini"
                autoComplete="current-password"
              />
              <PasswordField
                name="newPassword"
                label="Password Baru"
                hint="Minimal 6 karakter."
                autoComplete="new-password"
              />
              <PasswordField
                name="confirmPassword"
                label="Konfirmasi Password Baru"
                autoComplete="new-password"
              />
            </ActionForm>
          )}
        </BottomSheet>

        {toast ? <Toast key={toast} message={toast} onClose={closeToast} /> : null}
      </Portal>
    </div>
  );
}

/**
 * The header uses `backdrop-blur`, which turns it into a containing block for
 * `position: fixed`, so the sheets and the toast must mount on `document.body`
 * to cover the whole viewport instead of the header strip.
 */
function Portal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) return null;
  return createPortal(children, document.body);
}

function DemoNotice({ message }: { message: string }) {
  return (
    <p className="rounded-xl bg-surface-container-high px-3 py-2.5 text-body-sm text-on-surface-variant">
      {message}
    </p>
  );
}

function PasswordField({
  name,
  label,
  hint,
  autoComplete,
}: {
  name: string;
  label: string;
  hint?: string;
  autoComplete: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <Field label={label} hint={hint}>
      <div className="relative">
        <input
          className={`${inputClass} pr-11`}
          type={visible ? "text" : "password"}
          name={name}
          autoComplete={autoComplete}
          required
        />
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          aria-label={visible ? `Sembunyikan ${label}` : `Tampilkan ${label}`}
          aria-pressed={visible}
          className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-on-surface-variant transition hover:text-on-surface"
        >
          {visible ? <EyeOff className="h-4 w-4" strokeWidth={1.9} /> : <Eye className="h-4 w-4" strokeWidth={1.9} />}
        </button>
      </div>
    </Field>
  );
}
