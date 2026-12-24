import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const MAX_IMAGE_BYTES = 1024 * 1024;
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const MISSING_KEY_MESSAGE =
  "GEMINI_API_KEY belum dikonfigurasi di server. Silakan isi data KTP secara manual.";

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

function parseModelJson(text: string): OcrPayload | null {
  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as Partial<OcrPayload>;
    return {
      id_number: typeof parsed.id_number === "string" ? parsed.id_number : "",
      full_name: typeof parsed.full_name === "string" ? parsed.full_name : "",
      nationality: typeof parsed.nationality === "string" ? parsed.nationality : "",
    };
  } catch {
    return null;
  }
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

  let geminiResponse: Response;
  try {
    geminiResponse = await fetch(GEMINI_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: PROMPT },
              { inline_data: { mime_type: mimeType, data: base64Payload } },
            ],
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
      }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return NextResponse.json(
      { error: "Layanan AI Vision tidak dapat dihubungi. Silakan isi data KTP secara manual." },
      { status: 502 },
    );
  }

  if (!geminiResponse.ok) {
    return NextResponse.json(
      { error: "AI Vision gagal membaca KTP. Silakan isi data KTP secara manual." },
      { status: 502 },
    );
  }

  let geminiJson: { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  try {
    geminiJson = (await geminiResponse.json()) as typeof geminiJson;
  } catch {
    return NextResponse.json(
      { error: "Respons AI Vision tidak dapat dibaca. Silakan isi data KTP secara manual." },
      { status: 502 },
    );
  }

  const text =
    geminiJson.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim() ?? "";
  const parsed = parseModelJson(text);
  if (!parsed) {
    return NextResponse.json(
      { error: "Data KTP tidak terbaca jelas. Silakan ulangi foto atau isi manual." },
      { status: 422 },
    );
  }

  return NextResponse.json({
    id_number: normaliseIdNumber(parsed.id_number),
    full_name: normaliseName(parsed.full_name),
    nationality: parsed.nationality.trim() || "Indonesia",
  });
}
