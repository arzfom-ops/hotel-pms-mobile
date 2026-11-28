"use client";

import { useState } from "react";
import { Banknote, Clock3, EyeOff, Landmark, Lock, ShieldCheck, Wallet } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Badge, ShiftStatusBadge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/ui/primitives";
import { cardClass, inputClass, labelClass, secondaryButton } from "@/components/styles";
import { can } from "@/lib/permissions";
import { formatDateTime, formatIDR, shiftLabel } from "@/lib/format";
import type { FinanceData } from "@/lib/types";
import { closeShift, openShift, settleReceivable, verifyShift } from "@/app/actions/finance";

type Tab = "shift" | "ota";

export function FinanceClient({ data }: { data: FinanceData }) {
  const [tab, setTab] = useState<Tab>("shift");
  const [otaFilter, setOtaFilter] = useState<string>("all");
  const [settleTarget, setSettleTarget] = useState<FinanceData["receivables"][number] | null>(null);

  const canVerify = can(data.permissions, "finance.verify");
  const closedShifts = data.shifts.filter((shift) => shift.id !== data.activeShift?.id);
  const receivables =
    otaFilter === "all" ? data.receivables : data.receivables.filter((item) => item.otaName === otaFilter);
  const unsettled = data.receivables.filter((item) => item.status === "UNSETTLED");
  const unsettledTotal = unsettled.reduce((total, item) => total + item.amount, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Cashier & receivables"
        title="Finance"
        subtitle={`${unsettled.length} open OTA item${unsettled.length === 1 ? "" : "s"} · ${formatIDR(unsettledTotal)}`}
        action={
          data.activeShift ? (
            <Badge tone="emerald">Shift open</Badge>
          ) : (
            <Badge tone="amber">No shift</Badge>
          )
        }
      />

      <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1 ring-1 ring-inset ring-line">
        {[
          { key: "shift" as Tab, label: "Shift Handover", icon: Clock3 },
          { key: "ota" as Tab, label: "Piutang OTA", icon: Landmark },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-[11px] font-semibold transition ${
              tab === item.key ? "bg-primary text-white shadow-sm" : "text-muted"
            }`}
          >
            <item.icon className="h-3.5 w-3.5" />
            {item.label}
          </button>
        ))}
      </div>

      {tab === "shift" ? (
        <div className="space-y-4">
          {data.activeShift ? (
            <section className={`${cardClass} p-3.5`}>
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-sm font-bold text-ink">
                    Shift {shiftLabel(data.activeShift.opened_at)} · open
                  </h2>
                  <p className="text-[11px] text-muted">Opened {formatDateTime(data.activeShift.opened_at)}</p>
                </div>
                <ShiftStatusBadge status={data.activeShift.status} />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-1.5">
                <div className="rounded-lg bg-canvas px-2.5 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-wide text-muted">Opening cash</p>
                  <p className="tnum text-xs font-bold text-ink">{formatIDR(data.activeShift.opening_cash)}</p>
                </div>
                <div className="rounded-lg bg-canvas px-2.5 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-wide text-muted">Cash payments</p>
                  <p className="tnum text-xs font-bold text-ink">{data.activeShiftPaymentCount} txn</p>
                </div>
              </div>

              <div className="mt-3 rounded-xl border border-dashed border-line p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
                  <EyeOff className="h-3.5 w-3.5 text-primary" /> Blind cash count
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  Enter the physical cash in the drawer. Expected cash stays hidden until Finance opens the
                  handover — variance is calculated on submit.
                </p>
                <ActionForm
                  action={closeShift}
                  submitLabel="Close shift & submit count"
                  pendingLabel="Submitting…"
                  className="mt-3 space-y-2.5"
                >
                  <input type="hidden" name="shiftId" value={data.activeShift.id} />
                  <label className="block">
                    <span className={labelClass}>Actual cash counted</span>
                    <input
                      className={`${inputClass} tnum`}
                      name="actualCash"
                      inputMode="numeric"
                      placeholder="0"
                      required
                    />
                  </label>
                  <label className="block">
                    <span className={labelClass}>Closing notes</span>
                    <input className={inputClass} name="closingNotes" placeholder="Optional handover note" />
                  </label>
                </ActionForm>
              </div>
            </section>
          ) : (
            <section className={`${cardClass} p-3.5`}>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                <Wallet className="h-4 w-4 text-primary" /> No shift is open
              </h2>
              <p className="mt-1 text-[11px] text-muted">
                Open a shift to start capturing cash payments. Cash recorded outside a shift stays in the folio
                but is not counted at handover.
              </p>
              <ActionForm
                action={openShift}
                submitLabel="Open shift"
                pendingLabel="Opening…"
                className="mt-3 space-y-2.5"
              >
                <label className="block">
                  <span className={labelClass}>Opening cash (float)</span>
                  <input className={inputClass} name="openingCash" inputMode="numeric" placeholder="0" />
                </label>
              </ActionForm>
            </section>
          )}

          <section className="space-y-2">
            <h2 className="px-1 text-[11px] font-bold uppercase tracking-wide text-muted">Handover history</h2>
            {closedShifts.length === 0 ? (
              <EmptyState title="No handovers yet" hint="Closed shifts will appear here for verification." />
            ) : (
              closedShifts.map((shift) => (
                <article key={shift.id} className={`${cardClass} p-3`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-ink">
                        Shift {shiftLabel(shift.opened_at)}
                        {shift.closed_at ? ` · closed ${formatDateTime(shift.closed_at)}` : ""}
                      </p>
                      <p className="text-[10px] text-muted">Opened {formatDateTime(shift.opened_at)}</p>
                    </div>
                    <ShiftStatusBadge status={shift.status} />
                  </div>

                  <div className="mt-2 grid grid-cols-3 gap-1.5 text-[10px]">
                    <div className="rounded-lg bg-canvas px-2 py-1.5">
                      <p className="font-semibold uppercase tracking-wide text-muted">Expected</p>
                      <p className="tnum text-[11px] font-bold text-ink">
                        {shift.expected_cash === null ? "—" : formatIDR(shift.expected_cash)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-canvas px-2 py-1.5">
                      <p className="font-semibold uppercase tracking-wide text-muted">Actual</p>
                      <p className="tnum text-[11px] font-bold text-ink">
                        {shift.actual_cash === null ? "—" : formatIDR(shift.actual_cash)}
                      </p>
                    </div>
                    <div
                      className={`rounded-lg px-2 py-1.5 ${
                        (shift.variance ?? 0) === 0
                          ? "bg-emerald-50"
                          : (shift.variance ?? 0) > 0
                            ? "bg-amber-50"
                            : "bg-rose-50"
                      }`}
                    >
                      <p className="font-semibold uppercase tracking-wide text-muted">Variance</p>
                      <p className="tnum text-[11px] font-bold text-ink">
                        {shift.variance === null ? "—" : formatIDR(shift.variance)}
                      </p>
                    </div>
                  </div>

                  {shift.closing_notes ? (
                    <p className="mt-2 text-[10px] text-muted">Note: {shift.closing_notes}</p>
                  ) : null}
                  {shift.audit_notes ? (
                    <p className="mt-1 rounded bg-blue-50 px-2 py-1 text-[10px] text-blue-700">
                      Audit: {shift.audit_notes}
                    </p>
                  ) : null}

                  {shift.status === "PENDING_VERIFICATION" ? (
                    canVerify ? (
                      <ActionForm
                        action={verifyShift}
                        submitLabel="Verify handover"
                        pendingLabel="Verifying…"
                        submitClassName={`${secondaryButton} mt-2 h-9 w-full text-[11px]`}
                        className="mt-2 space-y-2"
                      >
                        <input type="hidden" name="shiftId" value={shift.id} />
                        <input
                          className={`${inputClass} h-9 py-1.5 text-[11px]`}
                          name="auditNotes"
                          placeholder="Audit note (optional)"
                        />
                      </ActionForm>
                    ) : (
                      <p className="mt-2 flex items-center gap-1.5 rounded bg-amber-50 px-2 py-1.5 text-[10px] text-amber-800">
                        <Lock className="h-3 w-3" /> Waiting for Finance verification.
                      </p>
                    )
                  ) : null}

                  {shift.status === "VERIFIED" ? (
                    <p className="mt-2 flex items-center gap-1.5 text-[10px] text-emerald-700">
                      <ShieldCheck className="h-3 w-3" /> Verified{" "}
                      {shift.verified_at ? formatDateTime(shift.verified_at) : ""}
                    </p>
                  ) : null}
                </article>
              ))
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            {["all", ...data.otaNames].map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setOtaFilter(name)}
                className={`h-8 flex-shrink-0 rounded-full px-3 text-[11px] font-semibold transition ${
                  otaFilter === name
                    ? "bg-primary text-white"
                    : "bg-surface text-slate-500 ring-1 ring-inset ring-line"
                }`}
              >
                {name === "all" ? "All OTA" : name}
              </button>
            ))}
          </div>

          {receivables.length === 0 ? (
            <EmptyState
              title="No OTA receivables"
              hint="OTA Collect payments create a receivable automatically."
              icon={<Banknote className="h-5 w-5" />}
            />
          ) : (
            <div className="space-y-2">
              {receivables.map((item) => (
                <article key={item.id} className={`${cardClass} p-3`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-ink">{item.guestName}</p>
                      <p className="truncate text-[10px] text-muted">
                        {item.otaName} · {item.reservationCode}
                      </p>
                    </div>
                    <Badge tone={item.status === "UNSETTLED" ? "rose" : "emerald"}>
                      {item.status === "UNSETTLED" ? "Unsettled" : "Settled"}
                    </Badge>
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[9px] font-bold uppercase tracking-wide text-muted">Amount</p>
                      <p className="tnum text-sm font-bold text-ink">{formatIDR(item.amount)}</p>
                    </div>
                    {item.status === "UNSETTLED" ? (
                      canVerify ? (
                        <button
                          type="button"
                          onClick={() => setSettleTarget(item)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-[11px] font-semibold text-white"
                        >
                          Mark as settled
                        </button>
                      ) : (
                        <span className="text-[10px] text-muted">Finance action</span>
                      )
                    ) : (
                      <div className="text-right">
                        <p className="text-[9px] font-bold uppercase tracking-wide text-muted">Bank ref</p>
                        <p className="text-[11px] font-semibold text-emerald-700">
                          {item.bankReference ?? "—"}
                        </p>
                      </div>
                    )}
                  </div>
                  {item.settledAt ? (
                    <p className="mt-1 text-[10px] text-muted">Settled {formatDateTime(item.settledAt)}</p>
                  ) : (
                    <p className="mt-1 text-[10px] text-muted">Check-out {item.checkOut || "—"}</p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      <BottomSheet
        open={settleTarget !== null}
        onClose={() => setSettleTarget(null)}
        title="Settle OTA receivable"
        subtitle={settleTarget ? `${settleTarget.otaName} · ${settleTarget.reservationCode}` : undefined}
      >
        {settleTarget ? (
          <ActionForm
            action={settleReceivable}
            submitLabel="Confirm settlement"
            pendingLabel="Saving…"
            onSuccess={() => setSettleTarget(null)}
          >
            <input type="hidden" name="receivableId" value={settleTarget.id} />
            <div className="rounded-xl bg-canvas p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Amount</p>
              <p className="tnum text-lg font-bold text-ink">{formatIDR(settleTarget.amount)}</p>
            </div>
            <label className="block">
              <span className={labelClass}>Bank reference</span>
              <input
                className={inputClass}
                name="bankReference"
                placeholder="e.g. BR-20261128-0031"
                required
              />
            </label>
            <p className="text-[11px] text-muted">
              Settling closes the receivable for reporting. The OTA payment stays attached to the folio.
            </p>
          </ActionForm>
        ) : null}
      </BottomSheet>
    </div>
  );
}
