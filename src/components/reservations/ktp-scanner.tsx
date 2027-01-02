"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Camera,
  CheckCircle2,
  CircleAlert,
  ImageUp,
  Info,
  Loader2,
  ScanLine,
  X,
} from "lucide-react";
import { primaryButton, secondaryButton } from "@/components/styles";
import { compressForAiScan, requestAiKtpScan } from "@/lib/ktp-ai-client";
import { extractKtpFromImage } from "@/lib/ktp-ocr";

export type KtpScanEngine = "ai" | "local";

export interface KtpScanOutcome {
  /** Extracted fields are null when OCR could not read the document. */
  idNumber: string | null;
  fullName: string | null;
  nationality: string | null;
  address: string | null;
  /** Only the AI pass can infer a salutation; local OCR never guesses it. */
  title: "Mr." | "Mrs." | null;
  /** Which engine produced the values, so the modal can label the result. */
  engine: KtpScanEngine;
  /** Compressed JPEG as a data URL, held in React state until the form is saved. */
  imageBase64: string;
}

const MAX_WIDTH = 1000;
const JPEG_QUALITY = 0.7;
const DESKTOP_QUERY = "(min-width: 1024px)";
const PARTIAL_BANNER =
  "Sebagian data belum terbaca otomatis. Silakan lengkapi manual dari foto KTP di atas.";

function drawToJpeg(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
): Promise<Blob> {
  const scale = Math.min(1, MAX_WIDTH / Math.max(1, sourceWidth));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas tidak tersedia di browser ini.");
  context.drawImage(source, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Gagal mengompres foto KTP."))),
      "image/jpeg",
      JPEG_QUALITY,
    );
  });
}

function loadImageFile(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Foto tidak dapat dibaca. Coba file lain."));
    };
    image.src = url;
  });
}

/** Resize to max 1000px wide and re-encode as JPEG q0.7 (~60–120 KB). */
export async function compressKtpImage(file: Blob): Promise<Blob> {
  const image = await loadImageFile(file);
  return drawToJpeg(image, image.naturalWidth, image.naturalHeight);
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Gagal membaca file foto."));
    reader.readAsDataURL(blob);
  });
}

interface ScannerStatus {
  tone: "success" | "warning" | "error";
  message: string;
}

export function KtpScanner({
  onScanned,
  onCleared,
  disabled = false,
}: {
  onScanned: (outcome: KtpScanOutcome) => void | Promise<void>;
  onCleared?: () => void;
  disabled?: boolean;
}) {
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false);
  const [webcamOpen, setWebcamOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [busy, setBusy] = useState<"compress" | "scan" | "ocr" | null>(null);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [status, setStatus] = useState<ScannerStatus | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; size: number } | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    return () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  useEffect(() => {
    if (!webcamOpen) return;
    let cancelled = false;

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("unsupported");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraError(null);
      } catch {
        if (!cancelled) {
          setCameraError("Kamera tidak dapat diakses. Gunakan tombol Upload Foto KTP.");
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [webcamOpen, stopCamera]);

  useEffect(() => {
    if (!webcamOpen && !sourcePickerOpen && !lightboxOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Capture phase so Escape closes the scanner overlay, not the parent form modal.
      event.stopPropagation();
      setWebcamOpen(false);
      setSourcePickerOpen(false);
      setLightboxOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previous;
    };
  }, [webcamOpen, sourcePickerOpen, lightboxOpen]);

  const submitForOcr = useCallback(
    async (compressed: Blob) => {
      const imageBase64 = await readAsDataUrl(compressed);
      setPreview({ url: URL.createObjectURL(compressed), size: compressed.size });
      setStatus(null);

      // Step 1 — AI vision (OpenRouter). A compressed copy is sent in memory and
      // discarded; any refusal/timeout answers null and we drop to local OCR.
      setBusy("scan");
      setOcrProgress(null);
      const aiData = await compressForAiScan(compressed)
        .then((dataUrl) => requestAiKtpScan(dataUrl))
        .catch(() => null);

      if (aiData) {
        setBusy(null);
        setStatus({ tone: "success", message: "Data KTP berhasil dibaca." });
        await onScanned({
          idNumber: aiData.nik || null,
          fullName: aiData.full_name || null,
          nationality: aiData.nationality || null,
          address: null,
          title: aiData.title || null,
          engine: "ai",
          imageBase64,
        });
        return;
      }

      // Step 2 — local tesseract.js, unchanged from v1.8.
      setBusy("ocr");
      setOcrProgress(0);

      let outcome: KtpScanOutcome;
      try {
        const extracted = await extractKtpFromImage(compressed, setOcrProgress);
        const idNumber = extracted.id_number?.trim() || null;
        const fullName = extracted.full_name?.trim() || null;
        const nationality = extracted.nationality?.trim() || null;
        const address = extracted.address?.trim() || null;

        setStatus(
          idNumber && fullName
            ? {
                tone: "success",
                message: "Data KTP berhasil dibaca. Periksa & koreksi sebelum menyimpan.",
              }
            : { tone: "warning", message: PARTIAL_BANNER },
        );
        outcome = {
          idNumber,
          fullName,
          nationality,
          address,
          title: null,
          engine: "local",
          imageBase64,
        };
      } catch {
        // OCR is a convenience only: the photo still attaches and the fields stay manual.
        setStatus({ tone: "warning", message: PARTIAL_BANNER });
        outcome = {
          idNumber: null,
          fullName: null,
          nationality: null,
          address: null,
          title: null,
          engine: "local",
          imageBase64,
        };
      } finally {
        setBusy(null);
        setOcrProgress(null);
      }

      await onScanned(outcome);
    },
    [onScanned],
  );

  const processFile = useCallback(
    async (file: Blob) => {
      setStatus(null);
      setBusy("compress");
      try {
        const compressed = await compressKtpImage(file);
        await submitForOcr(compressed);
      } catch (caught) {
        setStatus({
          tone: "error",
          message: caught instanceof Error ? caught.message : "Foto KTP gagal diproses.",
        });
        setBusy(null);
      }
    },
    [submitForOcr],
  );

  const onPickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    setSourcePickerOpen(false);
    if (file) await processFile(file);
  };

  const openScanner = () => {
    setStatus(null);
    if (typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches) {
      setCameraError(null);
      setWebcamOpen(true);
    } else {
      setSourcePickerOpen(true);
    }
  };

  const captureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setCameraError("Kamera belum siap. Tunggu sebentar lalu coba lagi.");
      return;
    }
    setCameraError(null);
    setBusy("compress");
    try {
      const compressed = await drawToJpeg(video, video.videoWidth, video.videoHeight);
      stopCamera();
      setWebcamOpen(false);
      await submitForOcr(compressed);
    } catch (caught) {
      setBusy(null);
      setCameraError(caught instanceof Error ? caught.message : "Gagal mengambil foto KTP.");
    }
  };

  const clearPreview = () => {
    setPreview(null);
    setLightboxOpen(false);
    setStatus(null);
    onCleared?.();
  };

  const busyLabel =
    busy === "scan"
      ? "Memindai KTP…"
      : busy === "ocr"
        ? "Membaca KTP…"
        : busy === "compress"
          ? "Mengompres foto…"
          : "Scan KTP";
  const banner = busy
    ? {
        tone: "loading" as const,
        message:
          busy === "scan"
            ? "Memindai KTP…"
            : busy === "ocr"
              ? `Membaca KTP secara lokal… ${ocrProgress ?? 0}%`
              : "Mengompres foto…",
      }
    : status;

  return (
    <div className="space-y-1.5">
      {preview ? (
        <div className="relative w-full overflow-hidden rounded-xl border border-surface-container bg-surface-container-low">
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label="Perbesar pratinjau foto KTP"
            className="block w-full cursor-zoom-in"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={preview.url}
              alt="Pratinjau foto KTP"
              className="aspect-[1.58/1] w-full bg-surface-container-low object-contain"
            />
          </button>
          <button
            type="button"
            onClick={clearPreview}
            disabled={disabled || busy !== null}
            aria-label="Hapus foto KTP dan upload ulang"
            title="Hapus / Upload Ulang"
            className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-inverse-surface/75 text-white shadow-sm transition hover:bg-inverse-surface disabled:opacity-60"
          >
            <X className="h-4 w-4" />
          </button>
          <span className="absolute bottom-2 left-2 rounded-full bg-surface-container-lowest/95 px-2 py-0.5 text-label-sm text-on-surface-variant shadow-sm">
            Foto siap • {Math.max(1, Math.round(preview.size / 1024))} KB
          </span>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openScanner}
              disabled={disabled || busy !== null}
              className={`${secondaryButton} h-10 px-3`}
            >
              {busy ? (
                <Loader2 className="h-[18px] w-[18px] animate-spin text-primary" />
              ) : (
                <ScanLine className="h-[18px] w-[18px] text-primary" />
              )}
              {busyLabel}
            </button>
          </div>
          <p className="text-label-sm text-outline">
            Pemindaian AI mengisi NIK/paspor, nama, kewarganegaraan, dan title. Bila AI tidak
            tersedia, OCR lokal berjalan otomatis. Periksa &amp; koreksi sebelum menyimpan.
          </p>
        </>
      )}

      {banner ? (
        <p
          role={banner.tone === "error" ? "alert" : "status"}
          className={`flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-label-sm ${
            banner.tone === "error"
              ? "bg-error-container text-on-error-container"
              : banner.tone === "success"
                ? "bg-tertiary-fixed/60 text-on-tertiary-fixed"
                : banner.tone === "warning"
                  ? "bg-amber-50 text-amber-900"
                  : "bg-surface-container-low text-on-surface-variant"
          }`}
        >
          {banner.tone === "error" ? (
            <CircleAlert className="mt-0.5 h-4 w-4 flex-shrink-0" />
          ) : banner.tone === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" />
          ) : banner.tone === "warning" ? (
            <Info className="mt-0.5 h-4 w-4 flex-shrink-0" />
          ) : (
            <Loader2 className="mt-0.5 h-4 w-4 flex-shrink-0 animate-spin" />
          )}
          <span>{banner.message}</span>
        </p>
      ) : null}

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={onPickFile}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onPickFile}
      />

      {sourcePickerOpen ? (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Pilih sumber foto KTP"
        >
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => setSourcePickerOpen(false)}
            className="fade-in absolute inset-0 bg-inverse-surface/40 backdrop-blur-[2px]"
          />
          <div className="sheet-in relative w-full max-w-[430px] rounded-t-2xl bg-surface-container-lowest p-space-md pb-safe shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-headline-sm text-on-surface">Scan KTP</h3>
                <p className="text-body-sm text-on-surface-variant">
                  Pilih sumber foto KTP tamu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSourcePickerOpen(false)}
                aria-label="Tutup"
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-space-sm flex flex-col gap-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className={`${primaryButton}`}
              >
                <Camera className="h-[18px] w-[18px]" /> Kamera Belakang
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className={`${secondaryButton} w-full`}
              >
                <ImageUp className="h-[18px] w-[18px]" /> Galeri / Foto WhatsApp
              </button>
            </div>
            <p className="mt-2 text-label-sm text-outline">
              Foto dikompres otomatis (maks. 1000px, JPEG 70%) sebelum disimpan. Saat AI aktif,
              salinan 1024px dikirim ke penyedia AI hanya untuk dibaca lalu dibuang — server tidak
              pernah menyimpan foto KTP.
            </p>
          </div>
        </div>
      ) : null}

      {webcamOpen ? (
        <div
          className="fixed inset-0 z-[70] hidden items-center justify-center p-space-lg lg:flex"
          role="dialog"
          aria-modal="true"
          aria-label="Scan KTP dengan webcam"
        >
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => setWebcamOpen(false)}
            className="fade-in absolute inset-0 bg-inverse-surface/50 backdrop-blur-[2px]"
          />
          <div className="relative w-full max-w-2xl rounded-2xl bg-surface-container-lowest p-space-md shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-headline-sm text-on-surface">Scan KTP — Webcam</h3>
                <p className="text-body-sm text-on-surface-variant">
                  Posisikan KTP di dalam bingkai, lalu tekan Ambil Foto.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWebcamOpen(false)}
                aria-label="Tutup"
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative mt-space-sm overflow-hidden rounded-xl bg-inverse-surface">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-auto max-h-[56vh] w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="aspect-[856/540] w-[82%] rounded-lg border-2 border-dashed border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
            </div>

            {cameraError ? (
              <p className="mt-2 rounded-lg bg-error-container px-3 py-2 text-body-sm text-on-error-container">
                {cameraError}
              </p>
            ) : null}

            <div className="mt-space-sm flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={captureFrame}
                disabled={busy !== null}
                className={`${primaryButton} sm:w-auto sm:px-5`}
              >
                <Camera className="h-[18px] w-[18px]" /> Ambil Foto
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                disabled={busy !== null}
                className={`${secondaryButton} sm:w-auto sm:px-5`}
              >
                <ImageUp className="h-[18px] w-[18px]" /> Upload Foto KTP
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {lightboxOpen && preview ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-inverse-surface/80 p-space-md"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto KTP"
        >
          <button
            type="button"
            aria-label="Tutup pratinjau"
            onClick={() => setLightboxOpen(false)}
            className="fade-in absolute inset-0"
          />
          <figure className="relative w-full max-w-4xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={preview.url}
              alt="Foto KTP diperbesar"
              className="max-h-[85vh] w-full rounded-xl bg-surface-container-low object-contain"
            />
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Tutup pratinjau"
              className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-inverse-surface/75 text-white shadow-sm transition hover:bg-inverse-surface"
            >
              <X className="h-5 w-5" />
            </button>
          </figure>
        </div>
      ) : null}
    </div>
  );
}
