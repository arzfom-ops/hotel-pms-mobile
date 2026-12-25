export const GUEST_SIGNATURE_BUCKET = "guest-signatures";
export const GUEST_SIGNATURE_MAX_BYTES = 200 * 1024;
export const SIGNATURE_TOKEN_TTL_MINUTES = 15;
export const SIGNATURE_SIGNED_URL_TTL_SECONDS = 300;

const DATA_URL_PATTERN = /^data:image\/png;base64,(.*)$/i;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Object path for one stay: `{property_id}/{reservation_id}.png`. */
export function signaturePathFor(propertyId: string, reservationId: string): string {
  return `${propertyId}/${reservationId}.png`;
}

/**
 * Decode a signature data URL (or bare base64 string) and enforce the bucket's
 * 200 KB cap. The PNG magic bytes are checked so a renamed file cannot be
 * stored as `image/png`.
 */
export function decodeSignaturePng(raw: unknown): Uint8Array | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = DATA_URL_PATTERN.exec(trimmed);
  const base64 = (match ? match[1] : trimmed).replace(/\s/g, "");
  if (!base64) return null;

  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0 || buffer.length > GUEST_SIGNATURE_MAX_BYTES) return null;
  if (PNG_MAGIC.some((byte, index) => buffer[index] !== byte)) return null;

  return new Uint8Array(buffer);
}
