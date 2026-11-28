import { NextResponse } from "next/server";
import { channelManagerSecret, createSupabaseAnonClient } from "@/lib/supabase/anon";

export const dynamic = "force-dynamic";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

interface BookingPayload {
  event_type?: string;
  external_id?: string;
  property_id?: string;
  ota_name?: string;
  guest_name?: string;
  guest_phone?: string;
  guest_email?: string;
  room_type_code?: string;
  room_number?: string;
  check_in?: string;
  check_out?: string;
  adults?: number;
  children?: number;
  room_rate?: number;
  notes?: string;
}

function jsonError(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, error: { code, message } }, { status });
}

export async function POST(request: Request) {
  const apiKey = request.headers.get("x-cm-api-key")?.trim() ?? "";
  if (!apiKey) return jsonError(401, "missing_api_key", "Send the property API key in x-cm-api-key.");

  const sharedSecret = channelManagerSecret();
  const usingSharedSecret = sharedSecret.length > 0 && apiKey === sharedSecret;

  const supabase = createSupabaseAnonClient();
  if (!supabase) {
    return jsonError(503, "not_configured", "Supabase is not configured on this deployment.");
  }

  let payload: BookingPayload;
  try {
    payload = (await request.json()) as BookingPayload;
  } catch {
    return jsonError(400, "invalid_json", "Body must be valid JSON.");
  }

  if (!payload || typeof payload !== "object") {
    return jsonError(400, "invalid_payload", "Body must be a JSON object.");
  }
  if (!payload.guest_name) return jsonError(422, "guest_name_required", "guest_name is required.");
  if (!payload.room_type_code) {
    return jsonError(422, "room_type_required", "room_type_code is required.");
  }
  if (!payload.check_in || !ISO.test(payload.check_in)) {
    return jsonError(422, "check_in_invalid", "check_in must be YYYY-MM-DD.");
  }
  if (!payload.check_out || !ISO.test(payload.check_out)) {
    return jsonError(422, "check_out_invalid", "check_out must be YYYY-MM-DD.");
  }
  if (payload.check_out <= payload.check_in) {
    return jsonError(422, "stay_invalid", "check_out must be after check_in.");
  }
  if (usingSharedSecret && !payload.property_id) {
    return jsonError(422, "property_required", "property_id is required when using the shared CM secret.");
  }

  const eventType = payload.event_type ?? "booking.created";
  if (eventType !== "booking.created" && eventType !== "reservation.created") {
    return jsonError(422, "unsupported_event", `Unsupported event_type: ${eventType}`);
  }

  const { data, error } = await supabase.rpc("cm_ingest_booking", {
    p_key: usingSharedSecret ? "" : apiKey,
    p_payload: payload,
    p_property_id: payload.property_id ?? null,
  });

  if (error) {
    if (error.message.includes("INVALID_API_KEY")) {
      return jsonError(401, "invalid_api_key", "The channel manager API key is not valid.");
    }
    if (error.message.includes("no available room")) {
      return jsonError(409, "no_availability", error.message);
    }
    if (error.message.includes("unknown room_type_code")) {
      return jsonError(422, "unknown_room_type", error.message);
    }
    return jsonError(422, "booking_rejected", error.message);
  }

  const result = data as { status?: string; code?: string; reservation_id?: string };
  return NextResponse.json(
    {
      ok: true,
      received: result.status === "DUPLICATE" ? "duplicate" : "created",
      reservation_id: result.reservation_id,
      reservation_code: result.code,
      status: "CONFIRMED",
    },
    { status: result.status === "DUPLICATE" ? 200 : 201 },
  );
}
