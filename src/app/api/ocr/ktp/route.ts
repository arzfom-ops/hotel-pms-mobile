import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const GEMINI_TIMEOUT_MS = 25_000;
const MAX_IMAGE_BYTES = 1024 * 1024;
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const MISSING_KEY_MESSAGE =
  "GEMINI_API_KEY belum dikonfigurasi di server. Hubungi admin atau isi data KTP secara manual.";
const UNREADABLE_MESSAGE =
  "Foto KTP buram atau tidak terbaca. Ulangi foto dengan pencahayaan cukup, atau isi data KTP secara manual.";
const UPSTREAM_MESSAGE =
  "Layanan AI Vision sedang bermasalah. Silakan coba lagi atau isi data KTP secara manual.";
const NETWORK_MESSAGE =
  "Layanan AI Vision tidak dapat dihubungi (jaringan/timeout). Silakan coba lagi atau isi data KTP secara manual.";
const MODEL_MISSING_MESSAGE =
  "Model AI Vision tidak tersedia di server. Hubungi admin atau isi data KTP secara manual.";
const QUOTA_MESSAGE =
  "Kuota AI Vision sedang penuh/tercapai. Silakan coba beberapa saat lagi atau isi data KTP secara manual.";
const SAFETY_MESSAGE =
  "Foto KTP tidak dapat diproses oleh AI Vision (filter keamanan). Silakan isi data KTP secara manual.";

const PROMPT = `Anda adalah asisten resepsionis hotel di Indonesia. Baca foto dokumen identitas (e-KTP atau paspor) ini lalu ekstrak datanya.

Aturan ekstraksi:
- id_number: untuk e-KTP ambil NIK 16 digit dan tulis HANYA angka (buang spasi, titik, atau strip). Untuk paspor ambil nomor paspor apa adanya (huruf dan angka, tanpa spasi).
- full_name: nama lengkap tanpa gelar, rapikan spasi ganda, gunakan Title Case.
- nationality: untuk e-KTP isi "Indonesia". Untuk paspor isi negara kewarganegaraan dalam bahasa Indonesia (contoh "Singapura"), atau "Indonesia" bila tidak terbaca.
- Bila sebuah kolom tidak terbaca, kirim string kosong. Jangan mengarang data.
Balas hanya JSON sesuai skema, tanpa penjelasan tambahan.`;

interface OcrPayload {
  id_number: string;
  full_name: string;
  nationality: string;
}

interface GeminiErrorBody {
  error?: { message?: string; status?: string };
}

interface GeminiSuccessBody {
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string }[] };
  }[];
  promptFeedback?: { blockReason?: string };
}

function normaliseIdNumber(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  // A 16-digit run is an Indonesian NIK; anything else is treated as a passport number.
  return digits.length === 16 ? digits : value.replace(/\s+/g, "").toUpperCase();
}

function normaliseName(raw: string): string {
  return raw
    .replace(/[^\p{L}\p{M}\s'.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Remove ```json / ``` fences the model sometimes wraps around its JSON reply. */
function stripCodeFences(text: string): string {
  const fenced = /```[a-zA-Z0-9_-]*\s*([\s\S]*?)```/.exec(text);
  if (fenced?.[1]) return fenced[1].trim();
  return text.replace(/```/g, "").trim();
}

function parseModelJson(text: string): OcrPayload | null {
  const cleaned = stripCodeFences(text);
  if (!cleaned) return null;

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  const candidates = [
    start !== -1 && end > start ? cleaned.slice(start, end + 1) : null,
    cleaned,
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Partial<OcrPayload>;
      return {
        id_number: typeof parsed.id_number === "string" ? parsed.id_number : "",
        full_name: typeof parsed.full_name === "string" ? parsed.full_name : "",
        nationality: typeof parsed.nationality === "string" ? parsed.nationality : "",
      };
    } catch {
      // Try the next candidate shape before giving up.
    }
  }
  return null;
}

/** `GEMINI_MODEL` wins when set; the hardcoded list is the fallback chain for deprecated/404 models. */
function resolveGeminiModels(): string[] {
  const override = (process.env.GEMINI_MODEL ?? "").trim();
  const requested = override ? [override, ...GEMINI_MODELS] : GEMINI_MODELS;
  return [...new Set(requested.map(normaliseModelName).filter(Boolean))];
}

/** Accept both `gemini-2.5-flash` and `models/gemini-2.5-flash` so the URL never doubles the prefix. */
function normaliseModelName(raw: string): string {
  return raw.trim().replace(/^models\//i, "");
}

function geminiEndpoint(model: string, apiKey: string): string {
  return `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

/** Full upstream error message; truncation happens only when echoing it to the client. */
async function readUpstreamError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as GeminiErrorBody;
    return (body.error?.message ?? body.error?.status ?? "").trim();
  } catch {
    return "";
  }
}

function conciseReason(detail: string, status: number): string {
  const reason = detail || `HTTP ${status}`;
  return reason.length > 200 ? `${reason.slice(0, 200)}…` : reason;
}

export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) {
    return NextResponse.json({ error: "Sesi berakhir. Silakan masuk kembali." }, { status: 401 });
  }
  if (!can(viewer.permissions, "fo.actions")) {
    return NextResponse.json(
      { error: "Peran Anda tidak memiliki izin Front Office (fo.actions)." },
      { status: 403 },
    );
  }

  let body: { imageBase64?: unknown; mimeType?: unknown };
  try {
    body = (await request.json()) as { imageBase64?: unknown; mimeType?: unknown };
  } catch {
    return NextResponse.json({ error: "Format permintaan tidak valid." }, { status: 400 });
  }

  const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
  if (!imageBase64) {
    return NextResponse.json({ error: "Foto KTP wajib dikirim." }, { status: 400 });
  }

  const base64Payload = imageBase64.replace(/^data:[^;]+;base64,/i, "").replace(/\s/g, "");
  const decodedBytes = Buffer.from(base64Payload, "base64");
  if (decodedBytes.length === 0) {
    return NextResponse.json({ error: "Foto KTP tidak dapat dibaca." }, { status: 400 });
  }
  if (decodedBytes.length > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Ukuran foto KTP melebihi 1 MB. Silakan ambil ulang foto." },
      { status: 413 },
    );
  }

  const requestedMime =
    typeof body.mimeType === "string" ? body.mimeType.toLowerCase() : "image/jpeg";
  const mimeType = ALLOWED_MIME_TYPES.includes(requestedMime) ? requestedMime : "image/jpeg";

  const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    return NextResponse.json({ error: MISSING_KEY_MESSAGE }, { status: 503 });
  }

  const payload = JSON.stringify({
    contents: [
      {
        role: "user",
        parts: [{ text: PROMPT }, { inline_data: { mime_type: mimeType, data: base64Payload } }],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          id_number: { type: "STRING" },
          full_name: { type: "STRING" },
          nationality: { type: "STRING" },
        },
        required: ["id_number", "full_name", "nationality"],
      },
    },
  });

  const models = resolveGeminiModels();
  const signal = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
  let geminiResponse: Response | undefined;
  let usedModel = "";
  let notFoundDetail = "";

  for (const model of models) {
    try {
      const response = await fetch(geminiEndpoint(model, apiKey), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        signal,
      });
      if (response.status === 404) {
        notFoundDetail = await readUpstreamError(response);
        console.error(
          `[ocr/ktp] Gemini model "${model}" returned HTTP 404, trying next fallback. Upstream: ${notFoundDetail || "(no error message)"}`,
        );
        continue;
      }
      geminiResponse = response;
      usedModel = model;
      break;
    } catch (error) {
      console.error(`[ocr/ktp] Gemini request to model "${model}" failed:`, error);
      return NextResponse.json({ error: NETWORK_MESSAGE }, { status: 502 });
    }
  }

  if (!geminiResponse) {
    const reason = conciseReason(notFoundDetail, 404);
    console.error(
      `[ocr/ktp] All Gemini models returned HTTP 404 (tried: ${models.join(", ")}). Last upstream: ${notFoundDetail || "(no error message)"}`,
    );
    return NextResponse.json(
      { error: `${MODEL_MISSING_MESSAGE} (HTTP 404: ${reason})` },
      { status: 502 },
    );
  }

  if (!geminiResponse.ok) {
    const status = geminiResponse.status;
    const detail = await readUpstreamError(geminiResponse);
    console.error(
      `[ocr/ktp] Gemini API error HTTP ${status} for model "${usedModel}": ${detail || "(no error message)"}`,
    );
    const reason = conciseReason(detail, status);
    const quotaHit = status === 429 || /quota|rate limit|resource[_ ]exhausted/i.test(detail);
    if (quotaHit) {
      return NextResponse.json({ error: `${QUOTA_MESSAGE} (${reason})` }, { status: 429 });
    }
    return NextResponse.json({ error: `${UPSTREAM_MESSAGE} (${reason})` }, { status: 502 });
  }

  let geminiJson: GeminiSuccessBody;
  try {
    geminiJson = (await geminiResponse.json()) as GeminiSuccessBody;
  } catch {
    return NextResponse.json(
      { error: "Respons AI Vision tidak dapat dibaca. Silakan isi data KTP secara manual." },
      { status: 502 },
    );
  }

  const candidate = geminiJson.candidates?.[0];
  if (
    geminiJson.promptFeedback?.blockReason ||
    (candidate?.finishReason &&
      ["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT"].includes(
        candidate.finishReason,
      ))
  ) {
    return NextResponse.json({ error: SAFETY_MESSAGE }, { status: 422 });
  }

  const text =
    candidate?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim() ?? "";
  const parsed = parseModelJson(text);
  if (!parsed) {
    return NextResponse.json({ error: UNREADABLE_MESSAGE }, { status: 422 });
  }

  const idNumber = normaliseIdNumber(parsed.id_number);
  const fullName = normaliseName(parsed.full_name);
  if (!idNumber && !fullName) {
    return NextResponse.json({ error: UNREADABLE_MESSAGE }, { status: 422 });
  }

  return NextResponse.json({
    id_number: idNumber,
    full_name: fullName,
    nationality: parsed.nationality.trim() || "Indonesia",
  });
}
