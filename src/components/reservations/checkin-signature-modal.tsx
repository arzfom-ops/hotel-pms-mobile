"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  Copy,
  History,
  Loader2,
  PenLine,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { ActionMessage } from "@/components/ui/action-form";
import { RegistrationCardSummary } from "@/components/signatures/registration-card-summary";
import { SignatureCanvas, type SignaturePadHandle } from "@/components/signatures/signature-canvas";
import { primaryButton, secondaryButton } from "@/components/styles";
import { formatDate } from "@/lib/format";
import { checkIn } from "@/app/actions/bookings";
import {
  createSignatureToken,
  getRepeaterSignature,
  getSignatureStatus,
  reuseCheckInSignature,
  saveCheckInSignature,
} from "@/app/actions/signature";
import type { ActionState } from "@/app/actions/_context";
import type { SignatureSummary } from "@/lib/types";

type Tab = "pad" | "qr";

const DESKTOP_QUERY = "(min-width: 1024px)";
const POLL_INTERVAL_MS = 3000;
const initialState: ActionState = { ok: false, message: "" };

export function CheckInSignatureModal({
  open,
  onClose,
  reservationId,
  summary,
  onCheckedIn,
}: {
  open: boolean;
  onClose: () => void;
  reservationId: string;
  summary: SignatureSummary;
  onCheckedIn?: () => void;
}) {
  const padRef = useRef<SignaturePadHandle>(null);
  const [tab, setTab] = useState<Tab>("pad");
  const [hasInk, setHasInk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<ActionState>(initialState);
  const [token, setToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [tokenBusy, setTokenBusy] = useState(false);
  const [tokenAttempted, setTokenAttempted] = useState(false);
  const [signedAt, setSignedAt] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [repeater, setRepeater] = useState<{ signedAt: string | null } | null>(null);
  const [repeaterVerified, setRepeaterVerified] = useState(false);
  const [repeaterBusy, setRepeaterBusy] = useState(false);
  const finalisingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setOrigin(window.location.origin);
    setTab(window.matchMedia(DESKTOP_QUERY).matches ? "qr" : "pad");
    setState(initialState);
    setHasInk(false);
    setToken(null);
    setExpiresAt(null);
    setTokenAttempted(false);
    setSignedAt(null);
    setExpired(false);
    setCopied(false);
    setBusy(false);
    setRepeater(null);
    setRepeaterVerified(false);
    setRepeaterBusy(false);
    finalisingRef.current = false;
    padRef.current?.clear();
  }, [open, reservationId]);

  // Repeater guest: a signature already on file can be reused instead of asking
  // the guest to sign again (and instead of storing a second PNG).
  useEffect(() => {
    if (!open) return;
    let active = true;
    void (async () => {
      const result = await getRepeaterSignature(reservationId);
      if (!active || !result.ok || !result.signaturePath) return;
      setRepeater({ signedAt: result.signedAt ?? null });
    })();
    return () => {
      active = false;
    };
  }, [open, reservationId]);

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

  const finaliseCheckIn = useCallback(async () => {
    if (finalisingRef.current) return;
    finalisingRef.current = true;
    setBusy(true);
    const formData = new FormData();
    formData.set("reservationId", reservationId);
    const result = await checkIn(initialState, formData);
    setBusy(false);
    if (!result.ok) {
      finalisingRef.current = false;
      setState(result);
      return;
    }
    onCheckedIn?.();
    onClose();
  }, [onCheckedIn, onClose, reservationId]);

  const submitPad = async () => {
    const dataUrl = padRef.current?.toPngDataUrl();
    if (!dataUrl) {
      setState({ ok: false, message: "Tanda tangan masih kosong." });
      return;
    }
    setBusy(true);
    setState(initialState);
    const saved = await saveCheckInSignature(reservationId, dataUrl);
    if (!saved.ok) {
      setBusy(false);
      setState({ ok: false, message: saved.message ?? "Tanda tangan gagal disimpan." });
      return;
    }
    await finaliseCheckIn();
  };

  const submitRepeater = async () => {
    if (!repeaterVerified || repeaterBusy) return;
    setRepeaterBusy(true);
    setState(initialState);
    const result = await reuseCheckInSignature(reservationId);
    if (!result.ok) {
      setRepeaterBusy(false);
      setState({ ok: false, message: result.message ?? "TTD tersimpan gagal dipakai." });
      return;
    }
    await finaliseCheckIn();
    setRepeaterBusy(false);
  };

  const requestToken = useCallback(async () => {
    setTokenBusy(true);
    setTokenAttempted(true);
    setState(initialState);
    setCopied(false);
    const result = await createSignatureToken(reservationId);
    setTokenBusy(false);
    if (!result.ok || !result.token) {
      setState({ ok: false, message: result.message ?? "QR gagal dibuat." });
      return;
    }
    setToken(result.token);
    setExpiresAt(result.expiresAt ?? null);
    setExpired(false);
  }, [reservationId]);

  useEffect(() => {
    if (!open || tab !== "qr" || token || tokenBusy || tokenAttempted) return;
    void requestToken();
  }, [open, tab, token, tokenBusy, tokenAttempted, requestToken]);

  useEffect(() => {
    if (!open || tab !== "qr" || !token || signedAt || expired) return;
    let active = true;

    const poll = async () => {
      const status = await getSignatureStatus(reservationId);
      if (!active || !status.ok) return;
      if (status.signedAt) {
        setSignedAt(status.signedAt);
        await finaliseCheckIn();
        return;
      }
      const deadline = status.expiresAt ?? expiresAt;
      if (deadline && new Date(deadline).getTime() <= Date.now()) {
        setExpired(true);
      }
    };

    const timer = setInterval(() => void poll(), POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [open, tab, token, signedAt, expired, expiresAt, reservationId, finaliseCheckIn]);

  const copyLink = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(`${origin}/sign/${token}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setState({ ok: false, message: "Link tidak dapat disalin. Salin manual dari teks di atas." });
    }
  };

  if (!open) return null;

  const link = token ? `${origin}/sign/${token}` : "";

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center lg:p-space-lg"
      role="dialog"
      aria-modal="true"
      aria-label="Tanda tangan check-in"
    >
      <button
        type="button"
        aria-label="Tutup"
        onClick={onClose}
        className="fade-in absolute inset-0 bg-inverse-surface/45 backdrop-blur-[2px]"
      />

      <div className="sheet-in relative flex max-h-[94vh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-2xl bg-surface-container-lowest shadow-xl lg:max-w-lg lg:rounded-2xl">
        <header className="flex items-start justify-between gap-space-sm px-space-md pb-space-sm pt-space-sm lg:px-space-lg lg:pt-space-md">
          <div className="min-w-0">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-outline-variant lg:hidden" />
            <h2 className="text-headline-sm text-on-surface lg:text-headline-md">
              Tanda Tangan Check-In
            </h2>
            <p className="truncate text-body-sm text-on-surface-variant">
              {summary.guestName} • Kamar {summary.roomNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant transition hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="no-scrollbar flex-1 overflow-y-auto px-space-md py-space-sm lg:px-space-lg">
          <RegistrationCardSummary summary={summary} />

          {repeater ? (
            <div className="mt-space-sm rounded-xl border border-tertiary/40 bg-tertiary-fixed/40 p-3">
              <div className="flex items-start gap-2">
                <History className="mt-0.5 h-4 w-4 flex-shrink-0 text-tertiary" strokeWidth={1.9} />
                <div className="min-w-0">
                  <p className="text-label-md font-bold text-on-tertiary-fixed">
                    Gunakan TTD Tersimpan (Tamu Repeater)
                  </p>
                  <p className="mt-0.5 text-label-sm text-on-tertiary-fixed/80">
                    Tanda tangan tamu ini sudah tersimpan
                    {repeater.signedAt ? ` • ${formatDate(repeater.signedAt)}` : ""}. Tidak ada file baru
                    yang diunggah ke storage.
                  </p>
                </div>
              </div>

              <label className="mt-2.5 flex items-start gap-2 rounded-lg bg-surface-container-lowest/80 px-2.5 py-2 text-label-sm font-semibold text-on-surface">
                <input
                  type="checkbox"
                  checked={repeaterVerified}
                  onChange={(event) => setRepeaterVerified(event.target.checked)}
                  className="mt-0.5 h-4 w-4 flex-shrink-0 rounded border-outline-variant text-primary"
                />
                <span>
                  Saya sudah verifikasi KTP/ID fisik — tamu yang hadir benar{" "}
                  <strong>{summary.guestName}</strong>.
                </span>
              </label>

              <button
                type="button"
                onClick={() => void submitRepeater()}
                disabled={!repeaterVerified || repeaterBusy || busy}
                className={`${primaryButton} mt-2 w-full`}
              >
                {repeaterBusy ? (
                  <Loader2 className="h-[18px] w-[18px] animate-spin" />
                ) : (
                  <ShieldCheck className="h-[18px] w-[18px]" />
                )}
                {repeaterBusy ? "Memproses…" : "Setuju & Check-In (Pakai TTD Tersimpan)"}
              </button>
              <p className="mt-1.5 text-[10px] leading-relaxed text-on-tertiary-fixed/80">
                Jika yang check-in adalah kolega/perwakilan tamu, abaikan kartu ini dan ambil tanda
                tangan baru lewat tab di bawah — TTD lama tamu tetap utuh.
              </p>
            </div>
          ) : null}

          <div className="mt-space-sm grid grid-cols-2 gap-1 rounded-xl bg-surface-container-low p-1">
            <TabButton
              active={tab === "pad"}
              onClick={() => {
                setTab("pad");
                setState(initialState);
              }}
              icon={<PenLine className="h-4 w-4" />}
            >
              TTD di Layar Ini
            </TabButton>
            <TabButton
              active={tab === "qr"}
              onClick={() => {
                setTab("qr");
                setState(initialState);
              }}
              icon={<QrCode className="h-4 w-4" />}
            >
              Scan QR di HP Tamu
            </TabButton>
          </div>

          {tab === "pad" ? (
            <div className="mt-space-sm space-y-2">
              <SignatureCanvas ref={padRef} height={200} onChange={setHasInk} />
              <p className="text-label-sm text-outline">
                Minta tamu menandatangani langsung di perangkat resepsionis.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    padRef.current?.clear();
                    setState(initialState);
                  }}
                  disabled={busy || !hasInk}
                  className={`${secondaryButton} flex-1`}
                >
                  <RefreshCw className="h-[18px] w-[18px]" /> Ulangi
                </button>
                <button
                  type="button"
                  onClick={() => void submitPad()}
                  disabled={busy || !hasInk}
                  className={`${primaryButton} flex-[1.6]`}
                >
                  {busy ? (
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                  ) : (
                    <ShieldCheck className="h-[18px] w-[18px]" />
                  )}
                  {busy ? "Memproses…" : "Setuju & Check-In"}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-space-sm space-y-3">
              <div className="flex flex-col items-center gap-2 rounded-xl bg-surface-container-low p-space-md">
                {token ? (
                  <div className="rounded-xl bg-white p-3 shadow-sm">
                    <QRCodeSVG value={link} size={208} level="M" marginSize={1} />
                  </div>
                ) : (
                  <div className="flex h-[232px] w-[232px] items-center justify-center rounded-xl bg-surface-container text-label-md text-on-surface-variant">
                    {tokenBusy ? "Membuat QR…" : "QR belum tersedia"}
                  </div>
                )}
                <p className="max-w-full break-all text-center text-label-sm text-on-surface-variant">
                  {link || "Menyiapkan tautan tanda tangan…"}
                </p>
                <div className="flex w-full gap-2">
                  <button
                    type="button"
                    onClick={() => void copyLink()}
                    disabled={!token}
                    className={`${secondaryButton} flex-1`}
                  >
                    {copied ? <CheckCircle2 className="h-[18px] w-[18px] text-tertiary" /> : <Copy className="h-[18px] w-[18px]" />}
                    {copied ? "Tersalin" : "Salin Link"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void requestToken()}
                    disabled={tokenBusy}
                    className={`${secondaryButton} flex-1`}
                  >
                    {tokenBusy ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <RefreshCw className="h-[18px] w-[18px]" />}
                    QR Baru
                  </button>
                </div>
              </div>

              <div
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-label-md ${
                  expired
                    ? "bg-error-container text-on-error-container"
                    : "bg-tertiary-fixed/60 text-on-tertiary-fixed"
                }`}
              >
                {signedAt ? (
                  <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                ) : (
                  <Loader2 className={`h-4 w-4 flex-shrink-0 ${expired ? "" : "animate-spin"}`} />
                )}
                <span>
                  {signedAt
                    ? "Tanda tangan diterima. Menyelesaikan check-in…"
                    : expired
                      ? "QR sudah kedaluwarsa. Buat QR baru untuk melanjutkan."
                      : "Menunggu tanda tangan tamu… halaman akan diperbarui otomatis."}
                </span>
              </div>
              <p className="text-label-sm text-outline">
                Tamu memindai QR dengan kamera HP, menandatangani di layar mereka, lalu tekan
                “Setuju & Kirim Tanda Tangan”. QR berlaku 15 menit dan hanya untuk reservasi ini.
              </p>
            </div>
          )}

          <ActionMessage state={state} />
        </div>
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-label-md transition ${
        active
          ? "bg-surface-container-lowest text-primary shadow-sm"
          : "text-on-surface-variant hover:text-on-surface"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}
