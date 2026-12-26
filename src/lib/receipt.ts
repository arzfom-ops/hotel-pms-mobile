import { formatDate, formatIDR } from "./format";
import type { FolioData, Guest, Property, Reservation } from "./types";

export function buildReceiptText(folio: FolioData): string {
  const { property, guest, reservation, room, roomType, charges, summary } = folio;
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
  for (const charge of charges) {
    const total = charge.amount + charge.tax_amount;
    lines.push(`• ${charge.description}: ${formatIDR(total)}`);
  }
  lines.push("");
  lines.push(`Subtotal kamar: ${formatIDR(summary.roomCharges)}`);
  lines.push(`Add-on: ${formatIDR(summary.addOnCharges)}`);
  lines.push(`Service + PB1: ${formatIDR(summary.taxTotal)}`);
  lines.push(`*Total tagihan: ${formatIDR(summary.chargesTotal)}*`);
  if (summary.depositLiability > 0) lines.push(`Deposit diterima: ${formatIDR(summary.depositLiability)}`);
  lines.push(`Pembayaran: ${formatIDR(summary.paymentsReceived)}`);
  lines.push(
    summary.balanceDue > 0
      ? `*Sisa tagihan: ${formatIDR(summary.balanceDue)}*`
      : "*Lunas — terima kasih*",
  );
  if (summary.otaReceivable) {
    lines.push("");
    lines.push(`Pembayaran ditagihkan ke ${summary.otaReceivable.ota_name} (${summary.otaReceivable.status}).`);
  }
  lines.push("");
  lines.push("Terima kasih telah menginap. Sampai jumpa!");

  return lines.join("\n");
}

function guaranteeLine(guaranteeType: Reservation["guarantee_type"]): string {
  switch (guaranteeType) {
    case "SIX_PM_RELEASE":
      return "6 PM Release — Kamar ditahan hingga pukul 18:00 pada hari kedatangan";
    case "TENTATIVE":
      return "Tentative (menunggu konfirmasi)";
    default:
      return "Terkonfirmasi (Guaranteed)";
  }
}

export function buildBookingConfirmationText(input: {
  property: Property;
  reservation: Reservation;
  guest: Guest;
  roomTypeName?: string | null;
}): string {
  const { property, reservation, guest, roomTypeName } = input;
  const deposit = Math.max(0, Number(reservation.deposit_amount) || 0);
  const remaining = Math.max(0, Number(reservation.total_amount) - deposit);
  const lines: string[] = [];

  lines.push(`*${property.name.toUpperCase()}*`);
  if (property.address) lines.push(property.address);
  if (property.phone) lines.push(`Telp/WA: ${property.phone}`);
  lines.push("");
  lines.push("*KONFIRMASI RESERVASI*");
  lines.push(`Booking Code: *${reservation.code}*`);
  lines.push(`Status: ${guaranteeLine(reservation.guarantee_type)}`);
  lines.push("");
  lines.push(`Nama Tamu: ${guest.full_name}`);
  lines.push(`Check-In: ${formatDate(reservation.check_in)} (14:00)`);
  lines.push(`Check-Out: ${formatDate(reservation.check_out)} (12:00)`);
  lines.push(`Lama Menginap: ${reservation.nights} malam`);
  lines.push(`Kategori Kamar: ${roomTypeName ?? "Sesuai ketersediaan"}`);
  lines.push(`Meal Plan: ${reservation.meal_plan_code}`);
  if (reservation.rate_plan_code) lines.push(`Rate Plan: ${reservation.rate_plan_code}`);
  lines.push("");
  lines.push(`Total Estimasi: ${formatIDR(reservation.total_amount)}`);
  lines.push(`Deposit Diterima: ${formatIDR(deposit)}`);
  lines.push(`Sisa Pembayaran saat Check-In: ${formatIDR(remaining)}`);
  lines.push("");
  lines.push("Terima kasih atas kepercayaan Anda. Kami menantikan kedatangan Anda.");
  lines.push("Jika ada pertanyaan, silakan hubungi kami.");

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
