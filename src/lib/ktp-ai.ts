import { toNationalityCode } from "./ktp";

/** Fields the AI vision model is allowed to answer with (v1.14.1). */
export interface KtpAiData {
  nik: string;
  full_name: string;
  nationality: string;
  title: KtpAiTitle;
}

export type KtpAiTitle = "Mr." | "Mrs." | "";

export interface KtpAiSuccess {
  ok: true;
  engine: "openrouter";
  model: string;
  data: KtpAiData;
}

export interface KtpAiFallback {
  ok: false;
  fallback: true;
  reason:
    | "NO_API_KEY"
    | "UNAUTHENTICATED"
    | "INVALID_PAYLOAD"
    | "PAYLOAD_TOO_LARGE"
    | "ALL_MODELS_FAILED";
}

export type KtpAiResponse = KtpAiSuccess | KtpAiFallback;

/**
 * Ordered free-vision queue. Overridable at runtime with
 * `OPENROUTER_KTP_MODELS` (comma separated) so a retired `:free` model can be
 * swapped from the Vercel dashboard without a redeploy.
 */
export const DEFAULT_KTP_MODELS: readonly string[] = [
  "google/gemma-3-27b-it:free",
  "qwen/qwen2.5-vl-72b-instruct:free",
  "meta-llama/llama-3.2-11b-vision-instruct:free",
  "openrouter/free",
];

export const KTP_AI_PROMPT = `You are a hotel front-desk identity document extractor.
Read the attached Indonesian KTP (e-KTP) or foreign passport photo and answer with STRICT JSON ONLY.
No markdown, no code fences, no explanation — a single JSON object with exactly these keys:
{"nik":"","full_name":"","nationality":"","title":""}

Rules:
- "nik": the 16-digit NIK for an Indonesian KTP, or the Passport Number for a foreign passport.
  Digits/characters only, no spaces or labels. Use "" when unreadable.
- "full_name": the guest name in clean Title Case, without labels such as "Nama:" or "Name:".
- "nationality": "INA" for an Indonesian KTP, otherwise the 3-letter ISO country code printed on the
  passport. Default to "INA" when you cannot tell.
- "title": "Mr." when the document says "Jenis Kelamin: LAKI-LAKI" or passport sex "M",
  "Mrs." when it says "PEREMPUAN" or passport sex "F", otherwise "".
Never invent data: leave a field as "" instead of guessing.`;

/** Reads the optional comma-separated override, de-duplicated and order preserved. */
export function ktpModelQueue(raw: string | undefined): string[] {
  const configured = (raw ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const models = configured.length > 0 ? configured : [...DEFAULT_KTP_MODELS];
  return [...new Set(models)];
}

const FENCE = /```(?:json)?/gi;
const NAME_LABEL = /^\s*(?:nama|name)\s*[:;.]?\s*/i;
const NIK_SHAPE = /^[0-9]{16}$/;
const DOCUMENT_NUMBER_SHAPE = /^[A-Z0-9]{5,20}$/;

/**
 * Free models love to wrap JSON in prose or fences, so the object is cut out
 * before parsing. Returns null when nothing JSON-shaped survives.
 */
export function parseKtpAiContent(raw: string): KtpAiData | null {
  const text = raw.replace(FENCE, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;

  return normalizeKtpAiData(parsed as Record<string, unknown>);
}

export function normalizeKtpAiData(value: Record<string, unknown>): KtpAiData {
  return {
    nik: normalizeNik(value.nik),
    full_name: normalizeFullName(value.full_name),
    nationality: normalizeNationality(value.nationality),
    title: normalizeTitle(value.title),
  };
}

function normalizeNik(value: unknown): string {
  const raw = typeof value === "string" ? value : "";
  const compact = raw.replace(/[\s.-]/g, "").toUpperCase();
  if (NIK_SHAPE.test(compact)) return compact;
  return DOCUMENT_NUMBER_SHAPE.test(compact) ? compact : "";
}

function normalizeFullName(value: unknown): string {
  const raw = typeof value === "string" ? value : "";
  const cleaned = raw
    .replace(NAME_LABEL, "")
    .replace(/[^\p{L}\p{M}\s'.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  if (!cleaned) return "";

  const letters = cleaned.replace(/[^\p{L}]/gu, "");
  const shouty = letters === letters.toUpperCase() || letters === letters.toLowerCase();
  if (!shouty) return cleaned;

  return cleaned
    .toLowerCase()
    .replace(/(^|[\s'.-])(\p{L})/gu, (_match, prefix: string, letter: string) => {
      return prefix + letter.toUpperCase();
    });
}

function normalizeNationality(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return "INA";
  return toNationalityCode(raw) ?? "INA";
}

function normalizeTitle(value: unknown): KtpAiTitle {
  const raw = (typeof value === "string" ? value : "").trim().toLowerCase().replace(/[.\s]/g, "");
  if (raw === "mr" || raw === "m" || raw === "male" || raw === "laki" || raw === "lakilaki") {
    return "Mr.";
  }
  if (
    raw === "mrs" ||
    raw === "ms" ||
    raw === "f" ||
    raw === "female" ||
    raw === "perempuan" ||
    raw === "wanita"
  ) {
    return "Mrs.";
  }
  return "";
}

/** A model answer with neither a name nor a document number is not usable. */
export function isUsableKtpAiData(data: KtpAiData): boolean {
  return Boolean(data.nik || data.full_name);
}
