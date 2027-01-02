"use client";

import type { KtpAiData, KtpAiResponse, KtpAiTitle } from "./ktp-ai";

/** Lobby Wi-Fi friendly: 1024px / JPEG 0.75 keeps the upload around 100–180 KB. */
const AI_MAX_WIDTH = 1024;
const AI_JPEG_QUALITY = 0.75;
const REQUEST_TIMEOUT_MS = 25_000;
const ENDPOINT = "/api/ocr/ktp";

/** Re-encodes the already compressed capture for the AI request (in memory only). */
export async function compressForAiScan(source: Blob): Promise<string> {
  const image = await loadImage(source);
  const width = Math.max(1, Math.round(Math.min(image.naturalWidth || 1, AI_MAX_WIDTH)));
  const scale = width / Math.max(1, image.naturalWidth || 1);
  const height = Math.max(1, Math.round((image.naturalHeight || 1) * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas tidak tersedia di browser ini.");
  context.drawImage(image, 0, 0, width, height);

  return canvas.toDataURL("image/jpeg", AI_JPEG_QUALITY);
}

function loadImage(source: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(source);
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

/**
 * Returns the AI extraction, or null for every non-fatal outcome (no API key,
 * demo mode, all `:free` models busy, timeout, network loss). The caller then
 * runs the local tesseract.js OCR without interrupting the front office.
 */
export async function requestAiKtpScan(imageDataUrl: string): Promise<KtpAiData | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageDataUrl }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) return null;

    const payload: unknown = await response.json();
    const result = payload as Partial<KtpAiResponse> | null;
    if (!result || result.ok !== true) return null;

    return toAiData((result as { data?: unknown }).data);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function toAiData(value: unknown): KtpAiData | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const nik = text(record.nik);
  const fullName = text(record.full_name);
  if (!nik && !fullName) return null;

  return {
    nik,
    full_name: fullName,
    nationality: text(record.nationality),
    title: toTitle(record.title),
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toTitle(value: unknown): KtpAiTitle {
  return value === "Mr." || value === "Mrs." ? value : "";
}
