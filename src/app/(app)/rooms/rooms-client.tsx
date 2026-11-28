"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, CircleSlash, Plus, SprayCan, Wrench } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Badge, RoomStatusBadge, roomStatusMeta } from "@/components/ui/badge";
import { Field, PageHeader } from "@/components/ui/primitives";
import { cardClass, inputClass, primaryButton, secondaryButton } from "@/components/styles";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/format";
import type { Property, RoomStatus, RoomWithType, RoomsData } from "@/lib/types";
import { finishCleaning, reportOutOfOrder, resolveOutOfOrder, startCleaning } from "@/app/actions/housekeeping";

const STATUS_ORDER: RoomStatus[] = ["CLEAN", "OCCUPIED", "DIRTY", "CLEANING", "OUT_OF_ORDER"];

const TILE_TONE: Record<RoomStatus, string> = {
  CLEAN: "border-t-emerald-400",
  OCCUPIED: "border-t-blue-400",
  DIRTY: "border-t-rose-400",
  CLEANING: "border-t-amber-400",
  OUT_OF_ORDER: "border-t-slate-400",
};

export function RoomsClient({
  data,
  permissions,
  property,
}: {
  data: RoomsData;
  permissions: string[];
  property: Property;
}) {
  const [floor, setFloor] = useState<number | "all">("all");
  const [typeId, setTypeId] = useState<string>("all");
  const [status, setStatus] = useState<RoomStatus | "all">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [oooMode, setOOOMode] = useState(false);

  const rooms = data.rooms.filter(
    (room) =>
      (floor === "all" || room.floor === floor) &&
      (typeId === "all" || room.room_type_id === typeId) &&
      (status === "all" || room.status === status),
  );
  const selected = data.rooms.find((room) => room.id === selectedId) ?? null;

  const closeSheet = () => {
    setSelectedId(null);
    setOOOMode(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Housekeeping & front office"
        title="Rooms"
        subtitle={`${data.counts.OCCUPIED} occupied · ${data.counts.DIRTY} dirty · ${data.counts.OUT_OF_ORDER} OOO`}
        action={
          <Link
            href="/dashboard?new=1"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-white shadow-sm"
          >
            <Plus className="h-4 w-4" /> Booking
          </Link>
        }
      />

      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        <FilterChip label="All floors" active={floor === "all"} onClick={() => setFloor("all")} />
        {data.floors.map((item) => (
          <FilterChip
            key={item}
            label={`Floor ${item}`}
            active={floor === item}
            onClick={() => setFloor(item)}
          />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <select className={inputClass} value={typeId} onChange={(event) => setTypeId(event.target.value)} aria-label="Room type">
          <option value="all">All room types</option>
          {data.roomTypes.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name}
            </option>
          ))}
        </select>
        <select
          className={inputClass}
          value={status}
          onChange={(event) => setStatus(event.target.value as RoomStatus | "all")}
          aria-label="Status"
        >
          <option value="all">All statuses</option>
          {STATUS_ORDER.map((item) => (
            <option key={item} value={item}>
              {roomStatusMeta[item].label} ({data.counts[item]})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-4 gap-2 lg:grid-cols-6 xl:grid-cols-8">
        {rooms.map((room) => (
          <button
            key={room.id}
            type="button"
            onClick={() => setSelectedId(room.id)}
            className={`${cardClass} flex aspect-[1/1.05] flex-col items-start justify-between border-t-[3px] p-2 text-left transition active:scale-[0.97] lg:aspect-[4/3] ${TILE_TONE[room.status]}`}
          >
            <span className="text-sm font-bold leading-none text-ink">{room.room_number}</span>
            <span className="w-full truncate text-[10px] font-medium text-muted">{room.roomType.name}</span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500">
              <span className={`h-1.5 w-1.5 rounded-full ${roomStatusMeta[room.status].dot}`} />
              {roomStatusMeta[room.status].label}
            </span>
          </button>
        ))}
      </div>

      {rooms.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-8 text-center text-xs text-muted">
          No rooms match these filters.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-1.5 pt-1">
        {STATUS_ORDER.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setStatus(status === item ? "all" : item)}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
              status === item ? "bg-primary-soft text-primary" : "bg-surface text-slate-500 ring-1 ring-inset ring-line"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${roomStatusMeta[item].dot}`} />
            {roomStatusMeta[item].label} {data.counts[item]}
          </button>
        ))}
      </div>

      <BottomSheet
        open={selected !== null}
        onClose={closeSheet}
        title={selected ? `Room ${selected.room_number}` : "Room"}
        subtitle={
          selected
            ? `${selected.roomType.name} · Floor ${selected.floor} · ${property.name}`
            : undefined
        }
      >
        {selected ? (
          <RoomDetail
            room={selected}
            permissions={permissions}
            oooMode={oooMode}
            setOOOMode={setOOOMode}
            onDone={closeSheet}
          />
        ) : null}
      </BottomSheet>
    </div>
  );
}

function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-8 flex-shrink-0 rounded-full px-3 text-[11px] font-semibold transition ${
        active ? "bg-primary text-white" : "bg-surface text-slate-500 ring-1 ring-inset ring-line"
      }`}
    >
      {label}
    </button>
  );
}

function RoomDetail({
  room,
  permissions,
  oooMode,
  setOOOMode,
  onDone,
}: {
  room: RoomWithType;
  permissions: string[];
  oooMode: boolean;
  setOOOMode: (value: boolean) => void;
  onDone: () => void;
}) {
  const isHk = can(permissions, "hk.actions") || can(permissions, "rooms");
  const isFo = can(permissions, "fo.actions");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <RoomStatusBadge status={room.status} />
        <span className="text-[11px] text-muted">{room.roomType.code}</span>
      </div>

      <dl className="space-y-1.5 rounded-xl bg-canvas p-3 text-[11px]">
        <div className="flex justify-between">
          <dt className="text-muted">Nightly rate</dt>
          <dd className="font-semibold text-ink">Rp {room.roomType.base_rate.toLocaleString("id-ID")}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Last cleaned</dt>
          <dd className="inline-flex items-center gap-1 font-semibold text-ink">
            <CalendarClock className="h-3 w-3" />
            {room.lastCleanedAt ? formatDateTime(room.lastCleanedAt) : "—"}
          </dd>
        </div>
        {room.cleaningStartedAt ? (
          <div className="flex justify-between">
            <dt className="text-muted">Cleaning started</dt>
            <dd className="font-semibold text-amber-600">{formatDateTime(room.cleaningStartedAt)}</dd>
          </div>
        ) : null}
        {room.ooo_reason ? (
          <div className="flex justify-between gap-2">
            <dt className="text-muted">OOO reason</dt>
            <dd className="text-right font-semibold text-slate-600">{room.ooo_reason}</dd>
          </div>
        ) : null}
        {room.notes ? (
          <div className="flex justify-between gap-2">
            <dt className="text-muted">Notes</dt>
            <dd className="text-right font-semibold text-slate-600">{room.notes}</dd>
          </div>
        ) : null}
        {room.activeReservation ? (
          <div className="flex justify-between gap-2 border-t border-line pt-1.5">
            <dt className="text-muted">Guest</dt>
            <dd className="text-right font-semibold text-ink">
              {room.activeReservation.guestName} · {room.activeReservation.code}
            </dd>
          </div>
        ) : null}
      </dl>

      {room.status === "OUT_OF_ORDER" ? (
        isHk ? (
          <ActionForm
            action={resolveOutOfOrder}
            submitLabel="Back in service"
            pendingLabel="Updating…"
            submitClassName={secondaryButton}
            onSuccess={onDone}
          >
            <input type="hidden" name="roomId" value={room.id} />
          </ActionForm>
        ) : null
      ) : null}

      {isHk && room.status === "DIRTY" ? (
        <ActionForm
          action={startCleaning}
          submitLabel="Start cleaning"
          pendingLabel="Starting…"
          submitClassName={`${primaryButton}`}
        >
          <input type="hidden" name="roomId" value={room.id} />
          <p className="text-[11px] text-muted">
            Start the timer now the room is yours. Duration feeds the housekeeping report.
          </p>
        </ActionForm>
      ) : null}

      {isHk && room.status === "CLEANING" ? (
        <ActionForm
          action={finishCleaning}
          submitLabel="Finish cleaning"
          pendingLabel="Finishing…"
          onSuccess={onDone}
        >
          <input type="hidden" name="roomId" value={room.id} />
          <Field label="Cleaning notes (optional)">
            <input className={inputClass} name="notes" placeholder="Extra pillow, drain fixed…" />
          </Field>
        </ActionForm>
      ) : null}

      {isHk && room.status !== "OUT_OF_ORDER" ? (
        oooMode ? (
          <ActionForm
            action={reportOutOfOrder}
            submitLabel="Report out of order"
            pendingLabel="Reporting…"
            submitClassName={secondaryButton}
            onSuccess={() => {
              setOOOMode(false);
              onDone();
            }}
          >
            <input type="hidden" name="roomId" value={room.id} />
            <Field label="Reason" hint="Visible to front office and housekeeping.">
              <textarea className={inputClass} name="reason" rows={2} required placeholder="AC leak, plumbing, electrical…" />
            </Field>
          </ActionForm>
        ) : (
          <button
            type="button"
            onClick={() => setOOOMode(true)}
            className={`${secondaryButton} w-full text-xs`}
          >
            <Wrench className="h-3.5 w-3.5" /> Report OOO
          </button>
        )
      ) : null}

      {isFo ? (
        <div className="space-y-2 border-t border-line pt-3">
          {room.activeReservation ? (
            <Link
              href={`/reservations/${room.activeReservation.id}`}
              className={`${primaryButton} text-xs`}
            >
              Open folio <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : room.status === "CLEAN" ? (
            <Link href="/dashboard?new=1" className={`${primaryButton} text-xs`}>
              <Plus className="h-3.5 w-3.5" /> Walk-in booking
            </Link>
          ) : isHk && (room.status === "DIRTY" || room.status === "CLEANING") ? null : (
            <p className="flex items-center gap-1.5 rounded-lg bg-canvas px-3 py-2 text-[11px] text-muted">
              {room.status === "CLEANING" ? (
                <>
                  <SprayCan className="h-3.5 w-3.5" /> Housekeeping is cleaning this room.
                </>
              ) : (
                <>
                  <CircleSlash className="h-3.5 w-3.5" /> Room not sellable in{" "}
                  {roomStatusMeta[room.status].label} state.
                </>
              )}
            </p>
          )}
        </div>
      ) : null}

      {!isHk && !isFo ? (
        <Badge tone="slate">Read-only role — no room actions</Badge>
      ) : null}
    </div>
  );
}
