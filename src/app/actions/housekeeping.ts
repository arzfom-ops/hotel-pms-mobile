"use server";

import { revalidatePath } from "next/cache";
import { actionContext, readText, type ActionState, type Supabase } from "./_context";

function revalidateRooms() {
  revalidatePath("/rooms");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
}

async function roomStatus(supabase: Supabase, propertyId: string, roomId: string) {
  const { data } = await supabase.from("rooms").select("*").eq("id", roomId).eq("property_id", propertyId).maybeSingle();
  return data;
}

export async function startCleaning(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("rooms");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const roomId = readText(formData, "roomId");
  const room = await roomStatus(supabase, viewer.property.id, roomId);
  if (!room) return { ok: false, message: "Room not found." };
  if (room.status === "OUT_OF_ORDER") {
    return { ok: false, message: `Room ${room.room_number} is out of order. Resolve OOO first.` };
  }
  if (room.status === "OCCUPIED") {
    return { ok: false, message: `Room ${room.room_number} is occupied.` };
  }

  const { data: openLog } = await supabase
    .from("housekeeping_logs")
    .select("id")
    .eq("room_id", roomId)
    .is("completed_at", null)
    .limit(1);
  if (openLog && openLog.length > 0) {
    return { ok: false, message: `Cleaning already started for room ${room.room_number}.` };
  }

  const { error: logError } = await supabase.from("housekeeping_logs").insert({
    property_id: viewer.property.id,
    room_id: roomId,
    staff_id: viewer.staff.id,
    started_at: new Date().toISOString(),
  });
  if (logError) return { ok: false, message: logError.message };

  const { error } = await supabase
    .from("rooms")
    .update({ status: "CLEANING" })
    .eq("id", roomId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateRooms();
  return { ok: true, message: `Cleaning started for room ${room.room_number}.` };
}

export async function finishCleaning(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("rooms");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const roomId = readText(formData, "roomId");
  const notes = readText(formData, "notes");
  const room = await roomStatus(supabase, viewer.property.id, roomId);
  if (!room) return { ok: false, message: "Room not found." };

  const { data: openLog } = await supabase
    .from("housekeeping_logs")
    .select("id, started_at")
    .eq("room_id", roomId)
    .is("completed_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!openLog) return { ok: false, message: "Start cleaning first." };

  const completedAt = new Date();
  const duration = Math.max(1, Math.round((completedAt.getTime() - Date.parse(openLog.started_at)) / 60000));

  const { error: logError } = await supabase
    .from("housekeeping_logs")
    .update({
      completed_at: completedAt.toISOString(),
      duration_minutes: duration,
      notes: notes || null,
    })
    .eq("id", openLog.id);
  if (logError) return { ok: false, message: logError.message };

  const { error } = await supabase
    .from("rooms")
    .update({ status: "CLEAN", notes: notes || null, ooo_reason: null })
    .eq("id", roomId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateRooms();
  return { ok: true, message: `Room ${room.room_number} cleaned in ${duration} min.` };
}

export async function reportOutOfOrder(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("rooms");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const roomId = readText(formData, "roomId");
  const reason = readText(formData, "reason");
  if (!reason) return { ok: false, message: "Add a reason for the OOO report." };

  const room = await roomStatus(supabase, viewer.property.id, roomId);
  if (!room) return { ok: false, message: "Room not found." };
  if (room.status === "OCCUPIED") {
    return { ok: false, message: `Room ${room.room_number} is occupied. Move the guest first.` };
  }

  const { error } = await supabase
    .from("rooms")
    .update({ status: "OUT_OF_ORDER", ooo_reason: reason })
    .eq("id", roomId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateRooms();
  return { ok: true, message: `Room ${room.room_number} marked out of order.` };
}

export async function resolveOutOfOrder(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await actionContext("rooms");
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { supabase, viewer } = ctx;

  const roomId = readText(formData, "roomId");
  const { data: room } = await supabase
    .from("rooms")
    .select("room_number")
    .eq("id", roomId)
    .eq("property_id", viewer.property.id)
    .maybeSingle();
  if (!room) return { ok: false, message: "Room not found." };

  const { error } = await supabase
    .from("rooms")
    .update({ status: "CLEAN", ooo_reason: null })
    .eq("id", roomId)
    .eq("property_id", viewer.property.id);
  if (error) return { ok: false, message: error.message };

  revalidateRooms();
  return { ok: true, message: `Room ${room.room_number} back in service.` };
}
