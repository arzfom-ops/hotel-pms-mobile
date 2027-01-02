import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import {
  KTP_AI_PROMPT,
  isUsableKtpAiData,
  ktpModelQueue,
  parseKtpAiContent,
  type KtpAiFallback,
  type KtpAiResponse,
} from "@/lib/ktp-ai";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "https://hotel-pms-mobile.vercel.app").trim();
const APP_TITLE = "Hotel PMS Mobile";

/** 2 MB of base64 ≈ 1.5 MB of JPEG — far above the 1024px client copy. */
const MAX_IMAGE_CHARS = 2 * 1024 * 1024;
const MAX_BODY_CHARS = MAX_IMAGE_CHARS + 64 * 1024;
const PER_MODEL_TIMEOUT_MS = 7_000;
const TOTAL_BUDGET_MS = 20_000;
const MIN_ATTEMPT_MS = 1_200;
const MAX_TOKENS = 400;

const IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=\s]+$/;

const NO_STORE = { "Cache-Control": "no-store" } as const;

function jsonFallback(reason: KtpAiFallback["reason"], status = 200): NextResponse<KtpAiResponse> {
  return NextResponse.json({ ok: false, fallback: true, reason }, { status, headers: NO_STORE });
}

/**
 * AI-first e-KTP / passport extraction. The photo is forwarded to OpenRouter in
 * memory and never written to disk, a bucket or a log line. Any failure answers
 * `fallback: true` so the browser silently switches to local tesseract.js.
 */
export async function POST(request: Request): Promise<NextResponse<KtpAiResponse>> {
  const viewer = await getViewer();
  // Demo Mode has no authenticated user, so it always uses local OCR.
  if (!viewer || viewer.isDemo) return jsonFallback("UNAUTHENTICATED", 401);

  const apiKey = (process.env.OPENROUTER_API_KEY ?? "").trim();
  if (!apiKey) return jsonFallback("NO_API_KEY");

  const imageDataUrl = await readImageDataUrl(request);
  if (typeof imageDataUrl !== "string") return imageDataUrl;

  const models = ktpModelQueue(process.env.OPENROUTER_KTP_MODELS);
  const startedAt = Date.now();

  for (const model of models) {
    const remaining = TOTAL_BUDGET_MS - (Date.now() - startedAt);
    if (remaining < MIN_ATTEMPT_MS) break;

    const content = await askModel({
      apiKey,
      model,
      imageDataUrl,
      timeoutMs: Math.min(PER_MODEL_TIMEOUT_MS, remaining),
    });
    if (!content) continue;

    const data = parseKtpAiContent(content);
    if (!data || !isUsableKtpAiData(data)) continue;

    return NextResponse.json(
      { ok: true, engine: "openrouter", model, data },
      { headers: NO_STORE },
    );
  }

  return jsonFallback("ALL_MODELS_FAILED");
}

async function readImageDataUrl(request: Request): Promise<string | NextResponse<KtpAiResponse>> {
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return jsonFallback("INVALID_PAYLOAD", 400);
  }
  if (raw.length > MAX_BODY_CHARS) return jsonFallback("PAYLOAD_TOO_LARGE", 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonFallback("INVALID_PAYLOAD", 400);
  }

  const candidate = (body as { imageDataUrl?: unknown } | null)?.imageDataUrl;
  if (typeof candidate !== "string") return jsonFallback("INVALID_PAYLOAD", 400);
  if (candidate.length > MAX_IMAGE_CHARS) return jsonFallback("PAYLOAD_TOO_LARGE", 413);
  if (!IMAGE_DATA_URL.test(candidate)) return jsonFallback("INVALID_PAYLOAD", 400);

  return candidate;
}

async function askModel({
  apiKey,
  model,
  imageDataUrl,
  timeoutMs,
}: {
  apiKey: string;
  model: string;
  imageDataUrl: string;
  timeoutMs: number;
}): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(OPENROUTER_URL, {
      method: "POST",
      cache: "no-store",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": APP_URL,
        "X-Title": APP_TITLE,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: MAX_TOKENS,
        messages: [
          { role: "system", content: KTP_AI_PROMPT },
          {
            role: "user",
            content: [
              { type: "text", text: "Extract the identity fields from this document." },
              { type: "image_url", image_url: { url: imageDataUrl } },
            ],
          },
        ],
      }),
    });

    // 429 / 5xx / model unavailable: try the next model in the queue.
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    return contentOf(payload);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function contentOf(payload: unknown): string | null {
  const content = (payload as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]
    ?.message?.content;

  if (typeof content === "string") return content.trim() || null;
  if (!Array.isArray(content)) return null;

  const text = content
    .map((part) => (typeof part === "string" ? part : (part as { text?: unknown })?.text))
    .filter((part): part is string => typeof part === "string")
    .join("\n")
    .trim();
  return text || null;
}
