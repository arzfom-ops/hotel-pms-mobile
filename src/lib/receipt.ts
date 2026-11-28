import { formatDate, formatIDR } from "./format";
import type { FolioData } from "./types";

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
