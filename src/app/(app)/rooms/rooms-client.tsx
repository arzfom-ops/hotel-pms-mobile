"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  CalendarClock,
  ChevronDown,
  CircleSlash,
  History,
  Layers,
  Plus,
  RefreshCw,
  Search,
  SprayCan,
  Timer,
  SlidersHorizontal,
  UserRound,
  Wrench,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { RoomStatusBadge, roomStatusMeta } from "@/components/ui/badge";
import { EmptyState, Field } from "@/components/ui/primitives";
import { inputClass, primaryButton, secondaryButton } from "@/components/styles";
import { can } from "@/lib/permissions";
import { formatDateTime, formatIDR, initials } from "@/lib/format";
import type { Property, RoomStatus, RoomWithType, RoomsData } from "@/lib/types";
import {
  finishCleaning,
  reportOutOfOrder,
  resolveOutOfOrder,
  startCleaning,
} from "@/app/actions/housekeeping";

const STATUS_ORDER: RoomStatus[] = ["CLEAN", "OCCUPIED", "DIRTY", "CLEANING", "OUT_OF_ORDER"];

const BAR_TONE: Record<RoomStatus, string> = {
  CLEAN: "bg-tertiary",
  OCCUPIED: "bg-primary-container",
  DIRTY: "bg-error",
  CLEANING: "bg-secondary-container",
  OUT_OF_ORDER: "bg-outline",
};

const ACTIVE_CHIP: Record<RoomStatus, string> = {
  CLEAN: "bg-tertiary-fixed text-on-tertiary-fixed",
  OCCUPIED: "bg-primary-fixed text-on-primary-fixed",
  DIRTY: "bg-error-container text-on-error-container",
  CLEANING: "bg-secondary-fixed text-on-secondary-fixed-variant",
  OUT_OF_ORDER: "bg-surface-container-high text-on-surface",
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  const needle = query.trim().toLowerCase();
  const rooms = data.rooms.filter(
    (room) =>
      (floor === "all" || room.floor === floor) &&
      (typeId === "all" || room.room_type_id === typeId) &&
      (status === "all" || room.status === status) &&
      (!needle ||
        [room.room_number, room.roomType.name, room.roomType.code, `lantai ${room.floor}`]
          .join(" ")
          .toLowerCase()
          .includes(needle)),
  );
  const selected = data.rooms.find((room) => room.id === selectedId) ?? null;

  const closeSheet = () => {
    setSelectedId(null);
    setOOOMode(false);
  };

  return (
    <div className="space-y-3 pb-space-md">
      {/* Operational context strip */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center gap-2">
            <h2 className="text-headline-sm text-on-surface">Daftar Kamar</h2>
            <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-label-sm text-primary">
              {data.rooms.length} Unit
            </span>
          </div>
          <p className="truncate text-body-sm text-on-surface-variant">
            <span className="text-label-sm text-secondary">{data.counts.OCCUPIED}</span> Terisi •{" "}
            <span className="text-label-sm text-tertiary-container">{data.counts.CLEAN}</span> Siap •{" "}
            <span className="text-label-sm text-error">{data.counts.DIRTY}</span> Kotor •{" "}
            <span className="text-label-sm text-outline">{data.counts.OUT_OF_ORDER}</span> OOO
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1.5">
          <button
            type="button"
            aria-label="Cari kamar"
            onClick={() => setSearchOpen((value) => !value)}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-container-lowest text-on-surface-variant shadow-sm transition hover:text-primary active:scale-95"
          >
            <Search className="h-[19px] w-[19px]" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            aria-label="Filter kamar"
            onClick={() => setStatus(status === "all" ? "CLEAN" : "all")}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-container-lowest text-on-surface-variant shadow-sm transition hover:text-primary active:scale-95"
          >
            <SlidersHorizontal className="h-[19px] w-[19px]" strokeWidth={1.9} />
          </button>
        </div>
      </div>

      {searchOpen ? (
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari no. kamar atau tipe…"
            className="h-10 w-full rounded-xl bg-surface-container-lowest pl-10 pr-3 text-body-md shadow-sm outline-none placeholder:text-outline focus:ring-2 focus:ring-primary"
          />
        </div>
      ) : null}

      {/* Floor & type selectors */}
      <div className="flex items-center gap-2">
        <label className="relative flex items-center">
          <Layers className="pointer-events-none absolute left-2.5 h-4 w-4 text-secondary" />
          <select
            aria-label="Lantai"
            value={floor}
            onChange={(event) => setFloor(event.target.value === "all" ? "all" : Number(event.target.value))}
            className="h-8 appearance-none rounded-lg bg-surface-container-lowest pl-8 pr-7 text-label-md text-on-surface shadow-sm outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">Semua Lantai</option>
            {data.floors.map((item) => (
              <option key={item} value={item}>
                Lantai {item}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-on-surface-variant" />
        </label>

        <label className="relative flex items-center">
          <BedDouble className="pointer-events-none absolute left-2.5 h-4 w-4 text-secondary" />
          <select
            aria-label="Tipe kamar"
            value={typeId}
            onChange={(event) => setTypeId(event.target.value)}
            className="h-8 appearance-none rounded-lg bg-surface-container-lowest pl-8 pr-7 text-label-md text-on-surface shadow-sm outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">Semua Tipe</option>
            {data.roomTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-on-surface-variant" />
        </label>

        <span className="ml-auto text-label-sm text-on-surface-variant">
          {floor === "all" ? `Lantai ${data.floors[0]}–${data.floors[data.floors.length - 1]}` : `Lantai ${floor}`}
        </span>
      </div>

      {/* Status filter chips */}
      <div className="no-scrollbar -mx-margin-mobile flex items-center gap-1.5 overflow-x-auto px-margin-mobile py-0.5">
        <button
          type="button"
          onClick={() => setStatus("all")}
          className={`whitespace-nowrap rounded-full px-2.5 py-1 text-label-sm transition ${
            status === "all"
              ? "bg-surface-container-high text-on-surface"
              : "bg-surface-container-lowest text-on-surface-variant shadow-sm"
          }`}
        >
          Semua ({data.rooms.length})
        </button>
        {STATUS_ORDER.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setStatus(status === item ? "all" : item)}
            className={`flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-label-sm transition ${
              status === item
                ? ACTIVE_CHIP[item]
                : "bg-surface-container-lowest text-on-surface shadow-sm"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${roomStatusMeta[item].dot}`} />
            {roomStatusMeta[item].label} ({data.counts[item]})
          </button>
        ))}
      </div>

      {/* 4-column room matrix */}
      <div className="grid grid-cols-4 gap-2">
        {rooms.map((room) => (
          <RoomTile key={room.id} room={room} onSelect={() => setSelectedId(room.id)} />
        ))}
      </div>

      {rooms.length === 0 ? (
        <EmptyState
          title="Tidak ada kamar"
          hint="Ubah filter lantai, tipe, atau status."
          icon={<BedDouble className="h-5 w-5" />}
        />
      ) : null}

      <div className="flex flex-wrap gap-1.5 pt-1">
        {STATUS_ORDER.map((item) => (
          <span
            key={item}
            className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-lowest px-2.5 py-1 text-label-sm text-on-surface-variant shadow-sm"
          >
            <span className={`h-2 w-2 rounded-full ${roomStatusMeta[item].dot}`} />
            {roomStatusMeta[item].label}
          </span>
        ))}
      </div>

      <BottomSheet
        open={selected !== null}
        onClose={closeSheet}
        title={selected ? `Kamar ${selected.room_number} • ${selected.roomType.name}` : "Kamar"}
        subtitle={
          selected
            ? `${selected.roomType.code} • Lantai ${selected.floor} • ${formatIDR(selected.roomType.base_rate)}/malam`
            : undefined
        }
      >
        {selected ? (
          <RoomDetail
            room={selected}
            property={property}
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

function RoomTile({ room, onSelect }: { room: RoomWithType; onSelect: () => void }) {
  const ooo = room.status === "OUT_OF_ORDER";
  const isDirty = room.status === "DIRTY";
  const active = room.activeReservation;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`relative flex h-20 flex-col justify-between rounded-xl p-2 text-left shadow-sm transition-transform active:scale-95 ${
        ooo ? "bg-surface-container-high/60" : "bg-surface-container-lowest"
      } ${isDirty ? "bg-gradient-to-b from-error-container/30 to-surface-container-lowest shadow-md" : ""}`}
    >
      <div className={`mb-1 h-1 w-full rounded-full ${BAR_TONE[room.status]}`} />
      <div className="flex w-full items-baseline justify-between">
        <span
          className={`text-headline-sm leading-none ${
            isDirty ? "text-error" : ooo ? "text-outline" : "text-on-surface"
          }`}
        >
          {room.room_number}
        </span>
        {isDirty ? <span className="h-2 w-2 animate-ping rounded-full bg-error" /> : null}
      </div>
      <div className="mt-auto flex w-full items-center justify-between">
        <span
          className={`text-label-sm ${
            isDirty ? "font-semibold text-error" : ooo ? "text-outline" : "text-on-surface-variant"
          }`}
        >
          {room.roomType.code}
        </span>
        {room.status === "CLEAN" ? (
          <CheckIcon className="h-3.5 w-3.5 text-tertiary" />
        ) : room.status === "OCCUPIED" && active ? (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-surface-container-high text-[9px] font-bold text-primary">
            {initials(active.guestName)}
          </span>
        ) : room.status === "OCCUPIED" ? (
          <UserRound className="h-3.5 w-3.5 text-secondary" strokeWidth={1.8} />
        ) : room.status === "DIRTY" ? (
          <SprayCan className="h-4 w-4 text-error" strokeWidth={1.9} />
        ) : room.status === "CLEANING" ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-secondary" strokeWidth={1.9} />
        ) : (
          <Wrench className="h-3.5 w-3.5 text-outline" strokeWidth={1.9} />
        )}
      </div>
    </button>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2a10 10 0 100 20 10 10 0 000-20zm-1.2 14.2l-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7z" />
    </svg>
  );
}

function RoomDetail({
  room,
  property,
  permissions,
  oooMode,
  setOOOMode,
  onDone,
}: {
  room: RoomWithType;
  property: Property;
  permissions: string[];
  oooMode: boolean;
  setOOOMode: (value: boolean) => void;
  onDone: () => void;
}) {
  const isHk = can(permissions, "hk.actions") || can(permissions, "rooms");
  const isFo = can(permissions, "fo.actions");
  const active = room.activeReservation;

  return (
    <div className="space-y-3 pb-2">
      <div className="flex items-center justify-between gap-2">
        <RoomStatusBadge status={room.status} />
        <span className="truncate text-label-sm text-outline">{property.name}</span>
      </div>

      {/* Quick info strip */}
      <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-container-low p-2.5">
        <div className="flex min-w-0 items-center gap-1.5 text-on-surface">
          <History className="h-4 w-4 flex-shrink-0 text-error" strokeWidth={1.9} />
          <span className="truncate text-label-sm">
            {room.cleaningStartedAt
              ? `Mulai dibersihkan ${formatDateTime(room.cleaningStartedAt)}`
              : room.lastCleanedAt
                ? `Terakhir bersih ${formatDateTime(room.lastCleanedAt)}`
                : "Belum ada log housekeeping"}
          </span>
        </div>
        {active ? (
          <div className="ml-2 flex-shrink-0 truncate text-right text-label-sm text-on-surface-variant">
            Tamu: <span className="text-on-surface">{active.guestName}</span>
          </div>
        ) : (
          <span className="flex-shrink-0 text-label-sm text-on-surface-variant">
            {formatIDR(room.roomType.base_rate)}
          </span>
        )}
      </div>

      {room.ooo_reason ? (
        <p className="rounded-lg bg-surface-container p-2.5 text-body-sm text-on-surface-variant">
          <span className="font-semibold text-on-surface">Alasan OOO: </span>
          {room.ooo_reason}
        </p>
      ) : null}

      {room.notes ? (
        <p className="rounded-lg bg-surface-container-low p-2.5 text-body-sm text-on-surface-variant">
          <span className="font-semibold text-on-surface">Catatan: </span>
          {room.notes}
        </p>
      ) : null}

      {/* Primary action */}
      {isHk && room.status === "DIRTY" ? (
        <ActionForm
          action={startCleaning}
          submitLabel="Mulai Bersihkan (Start Timer)"
          submitIcon={<Timer className="h-5 w-5" />}
          pendingLabel="Memulai…"
          submitClassName={primaryButton}
        >
          <input type="hidden" name="roomId" value={room.id} />
        </ActionForm>
      ) : null}

      {isHk && room.status === "CLEANING" ? (
        <ActionForm
          action={finishCleaning}
          submitLabel="Selesaikan & Tandai Siap"
          submitIcon={<SprayCan className="h-5 w-5" />}
          pendingLabel="Menyelesaikan…"
          onSuccess={onDone}
          submitClassName={`${primaryButton} mb-2`}
        >
          <input type="hidden" name="roomId" value={room.id} />
          <Field label="Catatan pembersihan (opsional)">
            <input className={inputClass} name="notes" placeholder="Extra pillow, saluran air…" />
          </Field>
        </ActionForm>
      ) : null}

      {isHk && room.status === "OUT_OF_ORDER" ? (
        <ActionForm
          action={resolveOutOfOrder}
          submitLabel="Kembalikan ke Layanan"
          pendingLabel="Memperbarui…"
          submitClassName={primaryButton}
          onSuccess={onDone}
        >
          <input type="hidden" name="roomId" value={room.id} />
        </ActionForm>
      ) : null}

      {isFo && (room.status === "OCCUPIED" || active) ? (
        <Link href={`/reservations/${active?.id ?? ""}`} className={primaryButton}>
          Buka Folio <ArrowRight className="h-4 w-4" />
        </Link>
      ) : isFo && room.status === "CLEAN" ? (
        <Link href="/dashboard?new=1" className={primaryButton}>
          <Plus className="h-4 w-4" /> Booking Walk-in
        </Link>
      ) : null}

      {/* Secondary actions */}
      {isHk && room.status !== "OUT_OF_ORDER" ? (
        oooMode ? (
          <ActionForm
            action={reportOutOfOrder}
            submitLabel="Laporkan Out of Order"
            pendingLabel="Melaporkan…"
            submitClassName={`${secondaryButton} w-full`}
            onSuccess={() => {
              setOOOMode(false);
              onDone();
            }}
            className="space-y-2 rounded-xl bg-surface-container-low p-3"
          >
            <input type="hidden" name="roomId" value={room.id} />
            <Field label="Alasan kerusakan">
              <textarea
                className={inputClass}
                name="reason"
                rows={2}
                required
                placeholder="AC bocor, pipa, listrik…"
              />
            </Field>
            <button
              type="button"
              onClick={() => setOOOMode(false)}
              className="h-9 w-full rounded-lg bg-surface-container text-label-md text-on-surface"
            >
              Batal
            </button>
          </ActionForm>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setOOOMode(true)}
              className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low text-label-md text-error transition active:scale-95"
            >
              <Wrench className="h-[17px] w-[17px]" strokeWidth={1.9} /> Lapor Rusak (OOO)
            </button>
            {room.status === "CLEAN" ? (
              <span className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low text-label-md text-tertiary">
                <CalendarClock className="h-[17px] w-[17px]" strokeWidth={1.9} /> Siap Dijual
              </span>
            ) : room.status === "OCCUPIED" ? (
              <span className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low text-label-md text-secondary">
                <UserRound className="h-[17px] w-[17px]" strokeWidth={1.9} /> Kamar Terisi
              </span>
            ) : (
              <span className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low text-label-md text-on-surface-variant">
                <CircleSlash className="h-[17px] w-[17px]" strokeWidth={1.9} /> Belum Siap
              </span>
            )}
          </div>
        )
      ) : null}

      {!isHk && !isFo ? (
        <p className="rounded-lg bg-surface-container-low px-3 py-2 text-label-sm text-on-surface-variant">
          Role read-only — tidak ada aksi kamar.
        </p>
      ) : null}
    </div>
  );
}
