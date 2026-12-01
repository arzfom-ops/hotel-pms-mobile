import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";

export function BusinessDateBadge({
  businessDate,
  wallClockDate,
}: {
  businessDate: string;
  wallClockDate: string;
}) {
  const ahead = wallClockDate > businessDate;
  return (
    <span
      title={
        ahead
          ? "Tanggal kalender sudah melewati buku. Jalankan Night Audit untuk menutup hari."
          : "Tanggal buku aktif (hotel day)."
      }
    >
      <Badge tone={ahead ? "amber" : "slate"} className="whitespace-nowrap">
        Buku: {formatDate(businessDate)}
      </Badge>
    </span>
  );
}
