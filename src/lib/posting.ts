export function postingDateOf(value: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

export function isPostingLocked(
  businessDate: string | null,
  currentBusinessDate: string,
  shiftVerified = false,
): boolean {
  return shiftVerified || (businessDate !== null && businessDate < currentBusinessDate);
}
