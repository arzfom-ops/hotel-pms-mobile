"use client";

import { useEffect, useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Field } from "@/components/ui/primitives";
import { inputClass, labelClass } from "@/components/styles";
import { formatIDR } from "@/lib/format";
import type { FolioData, MoveTargetRoom, RateAction, Room, RoomType } from "@/lib/types";
import { moveRoom } from "@/app/actions/reservation-admin";
import { OLD_ROOM_STATUS_OPTIONS, RATE_ACTION_HINT, RATE_ACTION_LABEL } from "./reservation-labels";

export function RoomMoveSheet({
  open,
  onClose,
  reservation,
  currentRoom,
  currentRoomType,
  targets,
}: {
  open: boolean;
  onClose: () => void;
  reservation: FolioData["reservation"];
  currentRoom: Room | null;
  currentRoomType: RoomType;
  targets: MoveTargetRoom[];
}) {
  const oldRate = Number(reservation.room_rate);
  const [toRoomId, setToRoomId] = useState("");
  const [oldRoomStatus, setOldRoomStatus] = useState("DIRTY");
  const [rateAction, setRateAction] = useState<RateAction>("KEEP_OLD");
  const [customRate, setCustomRate] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (!open) return;
    const first = targets[0];
    setToRoomId(first?.id ?? "");
    setOldRoomStatus("DIRTY");
    setRateAction(first && first.roomTypeId !== reservation.room_type_id ? "USE_NEW" : "KEEP_OLD");
    setCustomRate(String(oldRate));
    setReason("");
  }, [open, targets, reservation.room_type_id, oldRate]);

  const target = targets.find((item) => item.id === toRoomId) ?? null;
  const newRate =
    rateAction === "KEEP_OLD"
      ? oldRate
      : rateAction === "USE_NEW"
        ? target?.baseRate ?? oldRate
        : Number(customRate) || 0;
  const typeChanged = target ? target.roomTypeId !== reservation.room_type_id : false;

  const selectTarget = (id: string) => {
    setToRoomId(id);
    const next = targets.find((item) => item.id === id);
    setRateAction(next && next.roomTypeId !== reservation.room_type_id ? "USE_NEW" : "KEEP_OLD");
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Pindah Kamar"
      subtitle="Kamar lama, tarif, dan alasan tercatat di riwayat."
    >
      {targets.length === 0 ? (
        <p className="rounded-xl bg-error-container px-3 py-3 text-body-sm text-on-error-container">
          Tidak ada kamar Vacant Clean yang bebas dari tanggal buku sampai check-out tamu. Selesaikan
          housekeeping atau tunggu kamar tersedia.
        </p>
      ) : (
        <ActionForm
          action={moveRoom}
          submitLabel="Pindahkan Kamar"
          pendingLabel="Memproses…"
          onSuccess={onClose}
          submitClassName="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-secondary px-4 text-label-lg text-on-secondary shadow-sm transition hover:opacity-90 disabled:opacity-60"
        >
          <input type="hidden" name="reservationId" value={reservation.id} />
          <input type="hidden" name="toRoomId" value={toRoomId} />
          <input type="hidden" name="oldRoomStatus" value={oldRoomStatus} />
          <input type="hidden" name="rateAction" value={rateAction} />
          <input type="hidden" name="customRate" value={rateAction === "CUSTOM" ? customRate : ""} />
          <input type="hidden" name="reason" value={reason} />

          <div className="rounded-xl bg-surface-container-low px-3 py-2 text-body-sm">
            <p className="text-label-sm uppercase tracking-wider text-on-surface-variant">Kamar saat ini</p>
            <p className="font-semibold text-on-surface">
              {currentRoom?.room_number ?? "—"} · {currentRoomType.name} · {formatIDR(oldRate)} / malam
            </p>
          </div>

          <Field label="Kamar Tujuan (Vacant Clean)">
            <select
              className={inputClass}
              value={toRoomId}
              onChange={(event) => selectTarget(event.target.value)}
            >
              {targets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.roomNumber} · {item.roomTypeName} · {formatIDR(item.baseRate)}
                </option>
              ))}
            </select>
          </Field>

          {target ? (
            <p
              className={`rounded-lg px-3 py-2 text-body-sm ${
                typeChanged
                  ? "bg-secondary-fixed text-on-secondary-fixed-variant"
                  : "bg-surface-container text-on-surface-variant"
              }`}
            >
              {typeChanged
                ? `Kategori berubah: ${currentRoomType.name} → ${target.roomTypeName}. Pilih penanganan tarif di bawah.`
                : "Kategori kamar sama. Tarif dapat dipertahankan atau diubah."}
            </p>
          ) : null}

          <div>
            <span className={labelClass}>Status Kamar Lama</span>
            <div className="space-y-1.5">
              {OLD_ROOM_STATUS_OPTIONS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setOldRoomStatus(option.key)}
                  aria-pressed={oldRoomStatus === option.key}
                  className={`w-full rounded-lg px-3 py-2 text-left transition ${
                    oldRoomStatus === option.key
                      ? "bg-primary-fixed text-on-primary-fixed"
                      : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                  }`}
                >
                  <span className="block text-label-md font-semibold">{option.label}</span>
                  <span className="block text-label-sm opacity-80">{option.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className={labelClass}>Penanganan Tarif</span>
            <div className="space-y-1.5">
              {(["KEEP_OLD", "USE_NEW", "CUSTOM"] as RateAction[]).map((action) => (
                <button
                  key={action}
                  type="button"
                  onClick={() => setRateAction(action)}
                  aria-pressed={rateAction === action}
                  className={`w-full rounded-lg px-3 py-2 text-left transition ${
                    rateAction === action
                      ? "bg-primary-fixed text-on-primary-fixed"
                      : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-label-md font-semibold">{RATE_ACTION_LABEL[action]}</span>
                    {action === "USE_NEW" && target ? (
                      <span className="tnum text-label-sm">{formatIDR(target.baseRate)}</span>
                    ) : null}
                  </span>
                  <span className="block text-label-sm opacity-80">{RATE_ACTION_HINT[action]}</span>
                </button>
              ))}
            </div>
          </div>

          {rateAction === "CUSTOM" ? (
            <Field label="Tarif Custom per Malam">
              <input
                className={inputClass}
                inputMode="numeric"
                value={customRate}
                onChange={(event) => setCustomRate(event.target.value.replace(/[^\d]/g, ""))}
                placeholder="Contoh: 450000"
              />
            </Field>
          ) : null}

          <div className="rounded-lg bg-surface-container-low px-3 py-2 text-label-sm">
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Tarif lama</span>
              <span className="tnum text-on-surface">{formatIDR(oldRate)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span className="text-on-surface">Tarif baru</span>
              <span className={`tnum ${newRate !== oldRate ? "text-primary" : "text-on-surface"}`}>
                {formatIDR(newRate)}
              </span>
            </div>
            <p className="mt-1 text-outline">
              Perubahan tarif hanya berlaku untuk malam yang belum diposting. Night Audit tetap menjadi
              satu-satunya pemosting pendapatan kamar.
            </p>
          </div>

          <Field label="Alasan Pindah Kamar (wajib)">
            <textarea
              className={inputClass}
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Contoh: AC kamar lama bocor, tamu minta kamar lebih besar, kompensasi upgrade…"
              required
            />
          </Field>
        </ActionForm>
      )}
    </BottomSheet>
  );
}
