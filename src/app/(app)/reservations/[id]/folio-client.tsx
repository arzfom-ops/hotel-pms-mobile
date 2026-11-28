"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BedDouble,
  CheckCircle2,
  CreditCard,
  MessageCircle,
  Plus,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { SourceBadge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/primitives";
import { cardClass, inputClass, labelClass, primaryButton, secondaryButton } from "@/components/styles";
import { can } from "@/lib/permissions";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { buildReceiptText, buildWhatsAppLink } from "@/lib/receipt";
import type { ChargeCategory, FolioCharge, FolioData, PaymentMethod } from "@/lib/types";
import { addCharge, checkOut, recordPayment } from "@/app/actions/bookings";

const ADD_ONS: { category: ChargeCategory; label: string; description: string; price: number }[] = [
  { category: "EXTRA_BED", label: "Extra Bed", description: "Extra bed", price: 150000 },
  { category: "EARLY_CHECKOUT", label: "Early Check-out", description: "Early check-out fee", price: 200000 },
  { category: "LATE_CHECKOUT", label: "Late Check-out", description: "Late check-out fee", price: 150000 },
  { category: "FNB", label: "F&B", description: "Food & beverage", price: 50000 },
  { category: "MINIBAR", label: "Minibar", description: "Minibar", price: 35000 },
  { category: "LAUNDRY", label: "Laundry", description: "Laundry service", price: 25000 },
];

const PAYMENT_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: "CASH", label: "Cash" },
  { key: "TRANSFER", label: "Transfer" },
  { key: "QRIS", label: "QRIS" },
  { key: "OTA_COLLECT", label: "OTA Collect" },
  { key: "DEPOSIT", label: "Deposit" },
  { key: "DEPOSIT_REFUND", label: "Deposit refund" },
];

const CATEGORY_TONE: Record<string, string> = {
  ROOM: "bg-indigo-50 text-indigo-700",
  FNB: "bg-amber-50 text-amber-700",
  MINIBAR: "bg-violet-50 text-violet-700",
  LAUNDRY: "bg-sky-50 text-sky-700",
  EXTRA_BED: "bg-emerald-50 text-emerald-700",
  EARLY_CHECKOUT: "bg-rose-50 text-rose-700",
  LATE_CHECKOUT: "bg-rose-50 text-rose-700",
};

export function FolioClient({
  folio,
  permissions,
  created,
}: {
  folio: FolioData;
  permissions: string[];
  created: boolean;
}) {
  const [addOnOpen, setAddOnOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const { reservation, guest, room, roomType, summary, charges, payments } = folio;

  const canCashier = can(permissions, "fo.actions");
  const canCheckout = canCashier && reservation.status === "IN_HOUSE";
  const checkoutBlocked = summary.balanceDue > 0 && !summary.hasOtaCollect;

  const receiptText = useMemo(() => buildReceiptText(folio), [folio]);
  const waLink = useMemo(() => buildWhatsAppLink(guest.phone, receiptText), [guest.phone, receiptText]);

  return (
    <div className="space-y-4">
      <PageHeader
        backHref="/dashboard"
        eyebrow={`${reservation.code} · ${reservation.nights} night${reservation.nights > 1 ? "s" : ""}`}
        title={guest.full_name}
        subtitle={`${room ? `Room ${room.room_number} · ` : ""}${roomType.name} · ${guest.phone ?? "no phone"}`}
        action={<SourceBadge source={reservation.source} otaName={reservation.ota_name} />}
      />

      {created ? (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-4 w-4" /> Reservation created. Room charge posted to the folio.
        </p>
      ) : null}

      <section className={`${cardClass} p-3.5`}>
        <div
          className={`flex items-end justify-between gap-2 rounded-xl px-3 py-2.5 ${
            summary.balanceDue > 0 ? "bg-rose-50" : "bg-emerald-50"
          }`}
        >
          <div className="min-w-0">
            <p
              className={`text-[10px] font-bold uppercase tracking-wide ${
                summary.balanceDue > 0 ? "text-rose-700" : "text-emerald-700"
              }`}
            >
              Balance due
            </p>
            <p
              className={`tnum text-2xl font-bold leading-tight ${
                summary.balanceDue > 0 ? "text-rose-700" : "text-emerald-700"
              }`}
            >
              {formatIDR(summary.balanceDue)}
            </p>
          </div>
          <span
            className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
              summary.balanceDue > 0 ? "bg-white/70 text-rose-700" : "bg-white/70 text-emerald-700"
            }`}
          >
            {reservation.status.replaceAll("_", " ")}
          </span>
        </div>

        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          <div className="rounded-xl bg-canvas px-2.5 py-2">
            <p className="text-[9px] font-bold uppercase tracking-wide text-muted">Total tagihan</p>
            <p className="tnum mt-0.5 text-[13px] font-bold leading-tight text-ink">
              {formatIDR(summary.chargesTotal)}
            </p>
          </div>
          <div className="rounded-xl bg-amber-50 px-2.5 py-2">
            <p className="text-[9px] font-bold uppercase tracking-wide text-amber-700">Deposit (liability)</p>
            <p className="tnum mt-0.5 text-[13px] font-bold leading-tight text-amber-700">
              {formatIDR(summary.depositLiability)}
            </p>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
          <div className="flex justify-between">
            <dt className="text-muted">Check-in</dt>
            <dd className="font-semibold text-ink">{formatDate(reservation.check_in)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Check-out</dt>
            <dd className="font-semibold text-ink">{formatDate(reservation.check_out)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Rate / night</dt>
            <dd className="font-semibold text-ink">{formatIDR(reservation.room_rate)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Status</dt>
            <dd className="font-semibold text-ink">{reservation.status.replaceAll("_", " ")}</dd>
          </div>
        </dl>

        {summary.otaReceivable ? (
          <p className="mt-2.5 rounded-lg bg-violet-50 px-2.5 py-1.5 text-[11px] font-medium text-violet-700">
            OTA receivable · {summary.otaReceivable.ota_name} · {formatIDR(summary.otaReceivable.amount)} ·{" "}
            {summary.otaReceivable.status}
          </p>
        ) : null}
      </section>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setAddOnOpen(true)}
          disabled={!canCashier || reservation.status === "CHECKED_OUT"}
          className={`${secondaryButton} whitespace-nowrap px-2 text-[11px]`}
        >
          <Plus className="h-3.5 w-3.5" /> Add-on
        </button>
        <button
          type="button"
          onClick={() => setPaymentOpen(true)}
          disabled={!canCashier || reservation.status === "CHECKED_OUT"}
          className={`${secondaryButton} whitespace-nowrap px-2 text-[11px]`}
        >
          <Wallet className="h-3.5 w-3.5" /> Payment
        </button>
        {waLink ? (
          <a
            href={waLink}
            target="_blank"
            rel="noreferrer"
            className={`${secondaryButton} whitespace-nowrap px-2 text-[11px]`}
          >
            <MessageCircle className="h-3.5 w-3.5" /> Share WhatsApp
          </a>
        ) : (
          <button type="button" disabled className={`${secondaryButton} whitespace-nowrap px-2 text-[11px]`} title="Guest has no phone number">
            <MessageCircle className="h-3.5 w-3.5" /> Share WhatsApp
          </button>
        )}
        <Link href={`/rooms`} className={`${secondaryButton} whitespace-nowrap px-2 text-[11px]`}>
          <BedDouble className="h-3.5 w-3.5" /> Room board
        </Link>
      </div>

      {canCheckout ? (
        <ActionForm
          action={checkOut}
          submitLabel={checkoutBlocked ? "Settle balance before checkout" : "Check-out guest"}
          pendingLabel="Checking out…"
          submitClassName={checkoutBlocked ? `${secondaryButton} opacity-60` : primaryButton}
          className="space-y-2"
        >
          <input type="hidden" name="reservationId" value={reservation.id} />
          {checkoutBlocked ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              Balance due {formatIDR(summary.balanceDue)}. Record a payment, or use OTA Collect if the channel
              settles directly. Check-out is refused while a balance remains.
            </p>
          ) : (
            <p className="text-[11px] text-muted">
              Check-out flags room {room?.room_number ?? "—"} as DIRTY for housekeeping.
            </p>
          )}
        </ActionForm>
      ) : reservation.status === "CONFIRMED" ? (
        <p className="rounded-lg bg-canvas px-3 py-2 text-[11px] text-muted">
          Guest has not checked in yet — open {reservation.code} from Today → Arrivals.
        </p>
      ) : null}

      <section className={`${cardClass} overflow-hidden`}>
        <header className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
            <ReceiptText className="h-3.5 w-3.5" /> Charges
          </h2>
          <span className="tnum text-xs font-bold text-ink">{formatIDR(summary.chargesTotal)}</span>
        </header>
        <ul className="divide-y divide-line">
          {charges.map((charge) => (
            <ChargeRow key={charge.id} charge={charge} />
          ))}
          {charges.length === 0 ? (
            <li className="px-3.5 py-6 text-center text-xs text-muted">No charges posted yet.</li>
          ) : null}
        </ul>
      </section>

      <section className={`${cardClass} overflow-hidden`}>
        <header className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
            <CreditCard className="h-3.5 w-3.5" /> Payments
          </h2>
          <span className="tnum text-xs font-bold text-ink">
            {formatIDR(summary.paymentsReceived + summary.depositLiability)}
          </span>
        </header>
        <ul className="divide-y divide-line">
          {payments.map((payment) => (
            <li key={payment.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">{payment.method.replaceAll("_", " ")}</p>
                <p className="truncate text-[10px] text-muted">
                  {formatDateTime(payment.created_at)}
                  {payment.reference ? ` · ${payment.reference}` : ""}
                </p>
              </div>
              <span
                className={`tnum text-xs font-bold ${
                  payment.method === "DEPOSIT_REFUND" ? "text-rose-600" : "text-emerald-600"
                }`}
              >
                {payment.method === "DEPOSIT_REFUND" ? "-" : "+"}
                {formatIDR(payment.amount)}
              </span>
            </li>
          ))}
          {payments.length === 0 ? (
            <li className="px-3.5 py-6 text-center text-xs text-muted">No payments recorded.</li>
          ) : null}
        </ul>
      </section>

      {reservation.notes ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-800">{reservation.notes}</p>
      ) : null}

      <AddOnSheet open={addOnOpen} onClose={() => setAddOnOpen(false)} reservationId={reservation.id} />
      <PaymentSheet
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        reservationId={reservation.id}
        balanceDue={summary.balanceDue}
        otaName={reservation.ota_name}
      />
    </div>
  );
}

function ChargeRow({ charge }: { charge: FolioCharge }) {
  return (
    <li className="flex items-start justify-between gap-2 px-3.5 py-2.5">
      <div className="min-w-0 flex-1 space-y-1">
        <span
          className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
            CATEGORY_TONE[charge.category] ?? "bg-slate-100 text-slate-600"
          }`}
        >
          {charge.category.replaceAll("_", " ")}
        </span>
        <p className="text-xs font-semibold leading-snug text-ink">{charge.description}</p>
        <p className="text-[10px] text-muted">
          {charge.quantity} × {formatIDR(charge.unit_price)} · tax {formatIDR(charge.tax_amount)}
        </p>
      </div>
      <span className="tnum flex-shrink-0 text-xs font-bold text-ink">
        {formatIDR(charge.amount + charge.tax_amount)}
      </span>
    </li>
  );
}

function AddOnSheet({ open, onClose, reservationId }: { open: boolean; onClose: () => void; reservationId: string }) {
  const [selected, setSelected] = useState(ADD_ONS[0]);
  const [price, setPrice] = useState(String(ADD_ONS[0].price));
  const [description, setDescription] = useState(ADD_ONS[0].description);

  return (
    <BottomSheet open={open} onClose={onClose} title="Post add-on" subtitle="Charged to the guest folio">
      <ActionForm
        action={addCharge}
        submitLabel="Post charge"
        pendingLabel="Posting…"
        onSuccess={onClose}
      >
        <input type="hidden" name="reservationId" value={reservationId} />
        <input type="hidden" name="category" value={selected.category} />
        <div>
          <span className={labelClass}>Quick pick</span>
          <div className="flex flex-wrap gap-1.5">
            {ADD_ONS.map((item) => (
              <button
                key={item.category}
                type="button"
                onClick={() => {
                  setSelected(item);
                  setPrice(String(item.price));
                  setDescription(item.description);
                }}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  selected.category === item.category
                    ? "bg-primary text-white"
                    : "bg-canvas text-slate-600 ring-1 ring-inset ring-line"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className={labelClass}>Description</span>
          <input
            className={inputClass}
            name="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            required
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={labelClass}>Unit price</span>
            <input
              className={inputClass}
              name="unitPrice"
              inputMode="numeric"
              value={price}
              onChange={(event) => setPrice(event.target.value.replace(/[^\d]/g, ""))}
              required
            />
          </label>
          <label className="block">
            <span className={labelClass}>Quantity</span>
            <input className={inputClass} type="number" name="quantity" min={1} step={1} defaultValue={1} />
          </label>
        </div>
        <p className="text-[11px] text-muted">
          Service charge and PB1 are snapshotted from the property tax configuration when posting.
        </p>
      </ActionForm>
    </BottomSheet>
  );
}

function PaymentSheet({
  open,
  onClose,
  reservationId,
  balanceDue,
  otaName,
}: {
  open: boolean;
  onClose: () => void;
  reservationId: string;
  balanceDue: number;
  otaName: string | null;
}) {
  const [method, setMethod] = useState<PaymentMethod>("CASH");

  return (
    <BottomSheet open={open} onClose={onClose} title="Record payment" subtitle="Cashiering & deposit ledger">
      <ActionForm
        action={recordPayment}
        submitLabel={method === "DEPOSIT_REFUND" ? "Record refund" : "Record payment"}
        pendingLabel="Saving…"
        onSuccess={onClose}
      >
        <input type="hidden" name="reservationId" value={reservationId} />
        <input type="hidden" name="method" value={method} />

        <div>
          <span className={labelClass}>Method</span>
          <div className="grid grid-cols-3 gap-1.5">
            {PAYMENT_METHODS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setMethod(item.key)}
                className={`h-9 rounded-lg text-[11px] font-semibold transition ${
                  method === item.key
                    ? "bg-primary text-white"
                    : "bg-canvas text-slate-600 ring-1 ring-inset ring-line"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {method === "OTA_COLLECT" ? (
          <p className="rounded-lg bg-violet-50 px-3 py-2 text-[11px] text-violet-700">
            Creates an UNSETTLED receivable for {otaName ?? "the OTA"}. Finance settles it from Finance →
            Piutang OTA.
          </p>
        ) : null}
        {method === "DEPOSIT" ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
            Deposits sit as a liability until applied to the bill at check-out.
          </p>
        ) : null}

        <label className="block">
          <span className={labelClass}>Amount</span>
          <input
            className={`${inputClass} tnum`}
            name="amount"
            inputMode="numeric"
            defaultValue={balanceDue > 0 ? String(balanceDue) : ""}
            placeholder="0"
            required
          />
        </label>
        <label className="block">
          <span className={labelClass}>Reference</span>
          <input className={inputClass} name="reference" placeholder="Transfer ref, QRIS id, OTA name…" />
        </label>
        <label className="block">
          <span className={labelClass}>Notes</span>
          <input className={inputClass} name="notes" placeholder="Optional" />
        </label>
        <div className="rounded-lg bg-canvas px-3 py-2 text-[11px] text-muted">
          Balance {formatIDR(balanceDue)} · cash payments are attached to the open shift.
        </div>
      </ActionForm>
    </BottomSheet>
  );
}
