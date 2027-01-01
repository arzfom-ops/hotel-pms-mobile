import type { Reservation } from "./types";

/** Rate shown instead of Rupiah on every OTA guest document. */
export const OTA_RATE_LABEL = "OTA";

/**
 * An OTA stay is sold and collected by a channel, so the hotel's net room rate
 * is confidential. Every guest-facing document (confirmation letter, registration
 * card, print bill/folio, WhatsApp bill) hides it; internal folio, cashier,
 * Finance, Income Audit and Reports keep reading the real numbers.
 */
export function isOtaReservation(
  reservation: Pick<Reservation, "segment" | "source"> & { ota_name?: string | null },
): boolean {
  return (
    reservation.segment === "OTA" ||
    reservation.source === "OTA" ||
    Boolean(reservation.ota_name?.trim())
  );
}
