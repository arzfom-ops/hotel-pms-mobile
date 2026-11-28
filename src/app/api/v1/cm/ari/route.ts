import { NextResponse } from "next/server";
import { addDays, todayInTz } from "@/lib/format";
import { channelManagerSecret, createSupabaseAnonClient } from "@/lib/supabase/anon";

export const dynamic = "force-dynamic";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 120;

function jsonError(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, error: { code, message } }, { status });
}

export async function GET(request: Request) {
  const apiKey = request.headers.get("x-cm-api-key")?.trim() ?? "";
  if (!apiKey) return jsonError(401, "missing_api_key", "Send the property API key in x-cm-api-key.");

  const sharedSecret = channelManagerSecret();
  const usingSharedSecret = sharedSecret.length > 0 && apiKey === sharedSecret;

  const supabase = createSupabaseAnonClient();
  if (!supabase) {
    return jsonError(503, "not_configured", "Supabase is not configured on this deployment.");
  }

  const url = new URL(request.url);
  const today = todayInTz();
  const from = url.searchParams.get("from") ?? today;
  const to = url.searchParams.get("to") ?? addDays(today, 30);
  const propertyId = url.searchParams.get("property_id");

  if (!ISO.test(from) || !ISO.test(to)) {
    return jsonError(400, "invalid_date", "from and to must be YYYY-MM-DD.");
  }
  if (to < from) return jsonError(400, "invalid_range", "to must be on or after from.");

  const spanDays = Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
  );
  if (spanDays > MAX_RANGE_DAYS) {
    return jsonError(400, "range_too_large", `Request at most ${MAX_RANGE_DAYS} days.`);
  }
  if (usingSharedSecret && !propertyId) {
    return jsonError(400, "property_required", "property_id is required when using the shared CM secret.");
  }

  const { data, error } = await supabase.rpc("cm_ari", {
    p_key: usingSharedSecret ? "" : apiKey,
    p_from: from,
    p_to: to,
    p_property_id: propertyId,
  });

  if (error) {
    if (error.message.includes("INVALID_API_KEY")) {
      return jsonError(401, "invalid_api_key", "The channel manager API key is not valid.");
    }
    if (error.message.includes("INVALID_DATE_RANGE")) {
      return jsonError(400, "invalid_range", "Invalid date range.");
    }
    return jsonError(500, "ari_failed", error.message);
  }

  return NextResponse.json(
    {
      ok: true,
      currency: "IDR",
      ...(data as Record<string, unknown>),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
