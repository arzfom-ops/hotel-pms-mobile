"use client";

import { useRef, useState } from "react";
import { CheckCircle2, Loader2, PenLine, ShieldCheck } from "lucide-react";
import { RegistrationCardSummary } from "@/components/signatures/registration-card-summary";
import { SignatureCanvas, type SignaturePadHandle } from "@/components/signatures/signature-canvas";
import { primaryButton, secondaryButton } from "@/components/styles";
import type { SignatureSummary } from "@/lib/types";

export function GuestSignClient({
  token,
  summary,
}: {
  token: string;
  summary: SignatureSummary;
}) {
  const padRef = useRef<SignaturePadHandle>(null);
  const [hasInk, setHasInk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const signature = padRef.current?.toPngDataUrl();
    if (!signature) {
      setError("Tanda tangan masih kosong. Silakan tanda tangan terlebih dahulu.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/sign/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature }),
      });
      const result = (await response.json().catch(() => null)) as
        | { ok?: boolean; message?: string }
        | null;
      if (!response.ok || !result?.ok) {
        setError(result?.message ?? "Tanda tangan gagal dikirim. Coba lagi.");
        return;
      }
      setDone(true);
    } catch {
      setError("Koneksi terputus. Periksa internet lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-surface-container-lowest p-space-lg text-center shadow-md">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-tertiary-fixed">
          <CheckCircle2 className="h-8 w-8 text-tertiary" strokeWidth={2} />
        </span>
        <h1 className="text-headline-sm text-on-surface">Terima kasih</h1>
        <p className="text-body-md text-on-surface-variant">
          Tanda tangan berhasil disimpan. Silakan kembalikan ke resepsionis.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <header className="flex items-start gap-2">
        <span className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-primary-fixed">
          <PenLine className="h-5 w-5 text-primary" strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <h1 className="text-headline-sm text-on-surface">Tanda Tangan Check-In</h1>
          <p className="text-body-sm text-on-surface-variant">
            Periksa data registrasi, lalu tanda tangan di kotak di bawah ini.
          </p>
        </div>
      </header>

      <RegistrationCardSummary summary={summary} />

      <div className="space-y-2 rounded-2xl bg-surface-container-lowest p-space-sm shadow-sm">
        <SignatureCanvas ref={padRef} height={220} onChange={setHasInk} />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              padRef.current?.clear();
              setError(null);
            }}
            disabled={busy || !hasInk}
            className={`${secondaryButton} flex-1`}
          >
            Ulangi
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !hasInk}
            className={`${primaryButton} flex-[1.8]`}
          >
            {busy ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" />
            ) : (
              <ShieldCheck className="h-[18px] w-[18px]" />
            )}
            {busy ? "Mengirim…" : "Setuju & Kirim Tanda Tangan"}
          </button>
        </div>
        {error ? (
          <p className="rounded-lg bg-error-container px-3 py-2 text-label-md text-on-error-container">
            {error}
          </p>
        ) : null}
        <p className="text-center text-label-sm text-outline">
          Tanda tangan ini menjadi bukti persetujuan syarat & ketentuan hotel.
        </p>
      </div>
    </div>
  );
}
