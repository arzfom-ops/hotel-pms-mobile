import { formatDate, formatIDR } from "./format";
import { creditTotals } from "./folio";
import { hasVaryingNightlyRates, nightlyBreakdown } from "./nightly";
import { isOtaReservation, OTA_RATE_LABEL } from "./ota";
import type { FolioCharge, FolioData } from "./types";

const round2 = (value: number) => Math.round(value * 100) / 100;
const chargeTotal = (charge: FolioCharge) => round2(charge.amount + charge.tax_amount);

/**
 * WhatsApp bill text ("Kirim Bill (WA)"). For an OTA stay the channel's net room
 * rate stays confidential: the room line reads `OTA` and only the extras the
 * guest pays directly at the hotel appear in Rupiah.
 */
export function buildReceiptText(folio: FolioData): string {
  const { property, guest, reservation, room, roomType, charges, payments, summary } = folio;
  const ota = isOtaReservation(reservation);
  const roomCharges = charges.filter((charge) => charge.category === "ROOM");
  const extras = charges.filter((charge) => charge.category !== "ROOM");
  const extrasTotal = round2(extras.reduce((total, charge) => total + chargeTotal(charge), 0));
  const guestPayments = creditTotals(
    ota ? payments.filter((payment) => payment.method !== "OTA_COLLECT") : payments,
  ).credits;
  const nights = nightlyBreakdown(reservation);
  const lines: string[] = [];

  lines.push(`*${property.name.toUpperCase()}*`);
  if (property.address) lines.push(property.address);
  if (property.phone) lines.push(`Telp ${property.phone}`);
  lines.push("");
  lines.push(`Nota: ${reservation.code}`);
  lines.push(`Tamu: ${guest.full_name}`);
  lines.push(`Kamar: ${room?.room_number ?? "—"} (${roomType.name})`);
  if (reservation.rate_plan_code) lines.push(`Rate Plan: ${reservation.rate_plan_code}`);
  lines.push(`Paket: ${reservation.meal_plan_code}`);
  lines.push(
    `Menginap: ${reservation.nights} malam (${formatDate(reservation.check_in)} – ${formatDate(reservation.check_out)})`,
  );
  lines.push("");
  lines.push("*Rincian tagihan*");
  if (roomCharges.length > 0) {
    const roomTotal = round2(roomCharges.reduce((total, charge) => total + chargeTotal(charge), 0));
    lines.push(`• Kamar (${reservation.nights} malam): ${ota ? OTA_RATE_LABEL : formatIDR(roomTotal)}`);
  }
  for (const charge of extras) {
    lines.push(`• ${charge.description}: ${formatIDR(chargeTotal(charge))}`);
  }
  if (hasVaryingNightlyRates(nights)) {
    lines.push("");
    lines.push("*Rincian per malam*");
    for (const night of nights) {
      lines.push(`• ${formatDate(night.date)}: ${ota ? OTA_RATE_LABEL : formatIDR(night.rate)}`);
    }
  }
  lines.push("");

  if (ota) {
    lines.push(`Subtotal kamar: ${OTA_RATE_LABEL}`);
    lines.push(`Tambahan (F&B, laundry, extra bed, dll): ${formatIDR(extrasTotal)}`);
    lines.push(`*Total dibayar di hotel: ${formatIDR(extrasTotal)}*`);
    if (guestPayments > 0) lines.push(`Pembayaran diterima: ${formatIDR(guestPayments)}`);
    lines.push(
      round2(extrasTotal - guestPayments) > 0
        ? `*Sisa tagihan tambahan: ${formatIDR(extrasTotal - guestPayments)}*`
        : "*Tambahan lunas — terima kasih*",
    );
  } else {
    lines.push(`Subtotal kamar: ${formatIDR(summary.roomCharges)}`);
    lines.push(`Add-on: ${formatIDR(summary.addOnCharges)}`);
    lines.push(`Service + PB1: ${formatIDR(summary.taxTotal)}`);
    lines.push(`*Total tagihan: ${formatIDR(summary.chargesTotal)}*`);
    if (summary.depositLiability > 0) {
      lines.push(`Deposit diterima: ${formatIDR(summary.depositLiability)}`);
    }
    lines.push(`Pembayaran: ${formatIDR(summary.paymentsReceived)}`);
    lines.push(
      summary.balanceDue > 0
        ? `*Sisa tagihan: ${formatIDR(summary.balanceDue)}*`
        : "*Lunas — terima kasih*",
    );
  }
  if (summary.otaReceivable) {
    lines.push("");
    lines.push(
      ota
        ? "Kamar & pajak kamar telah dibayar melalui channel OTA."
        : `Pembayaran ditagihkan ke ${summary.otaReceivable.ota_name} (${summary.otaReceivable.status}).`,
    );
  }
  lines.push("");
  lines.push("Terima kasih telah menginap. Sampai jumpa!");

  return lines.join("\n");
}

export function normalisePhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d]/g, "");
  if (!digits) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  return digits;
}

export function buildWhatsAppLink(phone: string | null, text: string): string | null {
  const number = normalisePhone(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
