"use client";

import { ArrowRight, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import type { FolioTimelineEntry } from "@/lib/types";
import {
  CHANGE_ACTION_LABEL,
  CHANGE_ACTION_TONE,
  CHANGE_FIELD_LABEL,
  RATE_ACTION_LABEL,
  changeValue,
  oldRoomStatusLabel,
} from "./reservation-labels";

export function ReservationTimeline({
  entries,
  timezone,
}: {
  entries: FolioTimelineEntry[];
  timezone: string;
}) {
  return (
    <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <History className="h-5 w-5 text-primary" strokeWidth={1.9} />
          <h2 className="text-headline-sm text-on-surface">Riwayat Pindah Kamar &amp; Perubahan</h2>
        </div>
        <span className="rounded-full bg-surface-container px-2 py-0.5 text-label-sm text-on-surface-variant">
          {entries.length} entri
        </span>
      </div>

      {entries.length === 0 ? (
        <p className="mt-3 rounded-lg bg-surface-container-low px-3 py-6 text-center text-body-sm text-on-surface-variant">
          Belum ada pindah kamar atau perubahan reservasi.
        </p>
      ) : (
        <ol className="mt-3 space-y-2.5">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-lg bg-surface-container-low p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Badge tone={CHANGE_ACTION_TONE[entry.actionType]}>
                    {CHANGE_ACTION_LABEL[entry.actionType]}
                  </Badge>
                  <span className="truncate text-label-sm text-on-surface-variant">{entry.actorName}</span>
                </div>
                <span className="text-label-sm text-outline">
                  {formatDate(entry.businessDate)} · {formatDateTime(entry.createdAt, timezone)}
                </span>
              </div>

              {entry.kind === "ROOM_MOVE" ? (
                <div className="mt-2 space-y-1 text-body-sm">
                  <p className="flex flex-wrap items-center gap-1.5 text-on-surface">
                    <span className="font-semibold">Kamar {entry.oldRoomNumber}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-outline" />
                    <span className="font-semibold text-primary">Kamar {entry.newRoomNumber}</span>
                  </p>
                  <p className="text-on-surface-variant">
                    Kamar lama: {oldRoomStatusLabel(entry.oldRoomStatus)} · Tarif:{" "}
                    {entry.rateAction ? RATE_ACTION_LABEL[entry.rateAction] : "—"}
                  </p>
                  {entry.oldRate !== undefined &&
                  entry.newRate !== undefined &&
                  entry.oldRate !== entry.newRate ? (
                    <p className="tnum text-on-surface-variant">
                      {formatIDR(entry.oldRate)} <ArrowRight className="inline h-3 w-3" />{" "}
                      <span className="font-semibold text-on-surface">{formatIDR(entry.newRate)}</span> / malam
                    </p>
                  ) : null}
                </div>
              ) : (
                <ul className="mt-2 space-y-1 text-body-sm">
                  {Object.entries(entry.changes)
                    .slice(0, 8)
                    .map(([field, diff]) => (
                      <li key={field} className="flex flex-wrap items-center gap-1.5">
                        <span className="text-on-surface-variant">
                          {CHANGE_FIELD_LABEL[field] ?? field}:
                        </span>
                        <span className="text-on-surface">{changeValue(field, diff.old)}</span>
                        <ArrowRight className="h-3 w-3 text-outline" />
                        <span className="font-semibold text-on-surface">
                          {changeValue(field, diff.new)}
                        </span>
                      </li>
                    ))}
                  {Object.keys(entry.changes).length > 8 ? (
                    <li className="text-label-sm text-outline">
                      +{Object.keys(entry.changes).length - 8} perubahan lain
                    </li>
                  ) : null}
                  {Object.keys(entry.changes).length === 0 ? (
                    <li className="text-on-surface-variant">Perubahan tersimpan.</li>
                  ) : null}
                </ul>
              )}

              {entry.reason ? (
                <p className="mt-2 rounded-md bg-surface-container px-2.5 py-1.5 text-body-sm text-on-surface">
                  <span className="font-semibold">Alasan:</span> {entry.reason}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
