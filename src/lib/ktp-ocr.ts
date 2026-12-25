"use client";

export interface KtpOcrResult {
  id_number?: string;
  full_name?: string;
  nationality?: string;
  address?: string;
}

const OCR_LANGUAGES = ["ind", "eng"];
const OCR_MAX_WIDTH = 1600;
const CONTRAST_FACTOR = 1.7;
const NIK_LENGTH = 16;
/** Recognition is the slow phase; it starts at 40% so the bar never jumps backwards. */
const INIT_PHASE_WEIGHT = 40;

const DIGIT_CONFUSIONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/[Oo]/g, "0"],
  [/[Il|/]/g, "1"],
  [/[Ss]/g, "5"],
  [/B/g, "8"],
  [/G/g, "6"],
];

const DIGIT_TOKEN = /^[0-9OoIl|SsBG]+$/;
const NIK_LABEL = /N\s*[I1l|]\s*K/i;
const NAME_LABEL = /(?:nama|narna|naina|nam\.?|name)\s*[:;.]?\s*/i;
const ADDRESS_LABEL = /\b(?:alamat|alamat\s*:)\s*[:;.]?\s*/i;
const RT_RW_LABEL = /\bRT\s*\/?\s*RW\s*[:;.]?\s*/i;
const KEL_DESA_LABEL = /\b(?:kel(?:urahan)?\s*\/?\s*desa|kelurahan|kel|desa)\s*[:;.]?\s*/i;
const KECAMATAN_LABEL = /\bkecamatan\s*[:;.]?\s*/i;
const OTHER_LABEL =
  /\b(?:nik|nama|narna|naina|tempat|tgl|lahir|jenis|kelamin|gol|darah|alamat|rt|rw|kel|desa|kecamatan|agama|status|perkawinan|pekerjaan|kewarganegaraan|berlaku|provinsi|kabupaten|kota)\b/i;

/** Local e-KTP OCR. Runs entirely in the browser; no image ever leaves the device. */
export async function extractKtpFromImage(
  imageSource: Blob | string,
  onProgress?: (pct: number) => void,
): Promise<KtpOcrResult> {
  const image = await loadImage(imageSource);
  const canvas = preprocessForOcr(image);
  onProgress?.(0);
  const text = await recogniseText(canvas, onProgress);
  onProgress?.(100);
  return parseKtpText(text);
}

function loadImage(source: Blob | string): Promise<HTMLImageElement> {
  const isBlob = typeof source !== "string";
  const url = isBlob ? URL.createObjectURL(source) : source;

  return new Promise((resolve, reject) => {
    const image = new Image();
    if (!isBlob) image.crossOrigin = "anonymous";

    const release = () => {
      if (isBlob) URL.revokeObjectURL(url);
    };

    image.onload = () => {
      release();
      resolve(image);
    };
    image.onerror = () => {
      release();
      reject(new Error("Foto KTP tidak dapat dibaca."));
    };
    image.src = url;
  });
}

/**
 * Grayscale + contrast boost on an offscreen canvas. Only this copy is used for OCR;
 * the compressed colour JPEG stays untouched for the preview and Supabase Storage.
 */
function preprocessForOcr(image: HTMLImageElement): HTMLCanvasElement {
  const sourceWidth = image.naturalWidth || image.width || 1;
  const sourceHeight = image.naturalHeight || image.height || 1;
  const scale = Math.min(1, OCR_MAX_WIDTH / sourceWidth);

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sourceWidth * scale));
  canvas.height = Math.max(1, Math.round(sourceHeight * scale));

  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas tidak tersedia di browser ini.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = imageData.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const grey = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
    const boosted = Math.min(255, Math.max(0, (grey - 128) * CONTRAST_FACTOR + 128));
    pixels[i] = boosted;
    pixels[i + 1] = boosted;
    pixels[i + 2] = boosted;
  }
  context.putImageData(imageData, 0, 0);

  return canvas;
}

async function recogniseText(
  canvas: HTMLCanvasElement,
  onProgress?: (pct: number) => void,
): Promise<string> {
  const { createWorker, OEM } = await import("tesseract.js");
  let lastError: unknown;

  for (const lang of OCR_LANGUAGES) {
    let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
    let lastPct = 0;

    const report = (pct: number) => {
      const value = Math.min(100, Math.max(lastPct, Math.round(pct)));
      lastPct = value;
      onProgress?.(value);
    };

    try {
      worker = await createWorker(lang, OEM.LSTM_ONLY, {
        logger: (message) => {
          const ratio = typeof message.progress === "number" ? message.progress : 0;
          const recognising = message.status === "recognizing text";
          report(
            recognising
              ? INIT_PHASE_WEIGHT + ratio * (100 - INIT_PHASE_WEIGHT)
              : ratio * INIT_PHASE_WEIGHT,
          );
        },
      });
      const { data } = await worker.recognize(canvas);
      return data.text ?? "";
    } catch (error) {
      lastError = error;
    } finally {
      await worker?.terminate().catch(() => undefined);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("OCR lokal gagal dijalankan.");
}

function parseKtpText(text: string): KtpOcrResult {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  return {
    id_number: extractNik(lines),
    full_name: extractFullName(lines),
    nationality: detectNationality(text),
    address: extractAddress(lines),
  };
}

function extractNik(lines: string[]): string | undefined {
  for (let i = 0; i < lines.length; i += 1) {
    const label = NIK_LABEL.exec(lines[i]);
    if (!label) continue;

    const sameLine = findNikInLine(lines[i].slice(label.index + label[0].length));
    if (sameLine) return sameLine;

    const nextLine = lines[i + 1];
    if (nextLine) {
      const following = findNikInLine(nextLine);
      if (following) return following;
    }
  }

  for (const line of lines) {
    const standalone = findNikInLine(line);
    if (standalone) return standalone;
  }

  return undefined;
}

/** Join digit-ish tokens so `3404 1234 5678 0001` still resolves to a 16-digit NIK. */
function findNikInLine(line: string): string | undefined {
  const tokens = line.split(/[^0-9A-Za-z|]+/).filter(Boolean);
  let run = "";

  for (const token of tokens) {
    if (!DIGIT_TOKEN.test(token)) {
      run = "";
      continue;
    }

    const digits = toDigits(token);
    if (!digits) {
      run = "";
      continue;
    }

    run += digits;
    if (run.length === NIK_LENGTH) return run;
    if (run.length > NIK_LENGTH) run = digits.length <= NIK_LENGTH ? digits : "";
  }

  return undefined;
}

function toDigits(token: string): string {
  let value = token;
  for (const [pattern, replacement] of DIGIT_CONFUSIONS) {
    value = value.replace(pattern, replacement);
  }
  return value.replace(/\D/g, "");
}

function extractFullName(lines: string[]): string | undefined {
  for (let i = 0; i < lines.length; i += 1) {
    const label = NAME_LABEL.exec(lines[i]);
    if (!label) continue;

    const sameLine = cleanName(lines[i].slice(label.index + label[0].length));
    if (sameLine) return sameLine;

    const nextLine = lines[i + 1];
    if (nextLine) {
      const following = cleanName(nextLine);
      if (following) return following;
    }
  }

  return undefined;
}

function cleanName(raw: string): string | undefined {
  const value = raw
    .split(OTHER_LABEL)[0]
    .replace(/[^\p{L}\p{M}\s'.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");

  if ((value.match(/\p{L}/gu)?.length ?? 0) < 3) return undefined;

  return value
    .toLowerCase()
    .replace(/(^|[\s'.-])(\p{L})/gu, (_match, prefix: string, letter: string) => {
      return prefix + letter.toUpperCase();
    });
}

const NEXT_LABEL = /^\s*(?:nik|nama|narna|naina|tempat|tgl|lahir|jenis|kelamin|gol|darah|alamat|rt|rw|kel|desa|kecamatan|agama|status|perkawinan|pekerjaan|kewarganegaraan|berlaku|provinsi|kabupaten|kota)\b/i;

/**
 * e-KTP prints the address across four labelled lines (Alamat, RT/RW,
 * Kel/Desa, Kecamatan). Values may sit on the same line as the label or on the
 * following one, so both are checked.
 */
function extractAddress(lines: string[]): string | undefined {
  const alamat = extractLabelValue(lines, ADDRESS_LABEL);
  const rtRw = extractLabelValue(lines, RT_RW_LABEL);
  const kelDesa = extractLabelValue(lines, KEL_DESA_LABEL);
  const kecamatan = extractLabelValue(lines, KECAMATAN_LABEL);

  const parts: string[] = [];
  if (alamat) parts.push(alamat);
  if (rtRw) parts.push(`RT/RW ${normalizeRtRw(rtRw)}`);
  if (kelDesa) parts.push(`Kel/Desa ${kelDesa}`);
  if (kecamatan) parts.push(`Kec. ${kecamatan}`);

  if (parts.length === 0) return undefined;
  return parts.join(", ").slice(0, 300);
}

function extractLabelValue(lines: string[], label: RegExp): string | undefined {
  for (let i = 0; i < lines.length; i += 1) {
    const match = label.exec(lines[i]);
    if (!match) continue;

    const sameLine = cleanAddressPart(lines[i].slice(match.index + match[0].length));
    if (sameLine) return sameLine;

    const nextLine = lines[i + 1];
    if (nextLine && !NEXT_LABEL.test(nextLine)) {
      const following = cleanAddressPart(nextLine);
      if (following) return following;
    }
  }

  return undefined;
}

function cleanAddressPart(raw: string): string | undefined {
  const value = raw
    .split(OTHER_LABEL)[0]
    .replace(/[^\p{L}\p{M}\p{N}\s.,/'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

  if (!/[\p{L}\p{N}]/u.test(value)) return undefined;
  return value;
}

function normalizeRtRw(raw: string): string {
  const match = /^([0-9OoIl|SsBG]{1,4})\s*\/\s*([0-9OoIl|SsBG]{1,4})$/.exec(raw.trim());
  if (!match) return raw;
  const rt = toDigits(match[1]);
  const rw = toDigits(match[2]);
  return rt && rw ? `${rt}/${rw}` : raw;
}

function detectNationality(text: string): string | undefined {
  const keywords = text
    .toUpperCase()
    .replace(/[1IL|]/g, "I")
    .replace(/[0O]/g, "O")
    .replace(/[5S]/g, "S")
    .replace(/[8B]/g, "B")
    .replace(/[6G]/g, "G")
    .replace(/[^A-Z]/g, "");

  if (keywords.includes("WNI") || keywords.includes("PROVINSI") || keywords.includes("NIK")) {
    return "INA";
  }

  return undefined;
}
