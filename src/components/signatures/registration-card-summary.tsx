import { formatDate, formatIDR } from "@/lib/format";
import { resolveHouseRules } from "@/lib/house-rules";
import { OTA_RATE_LABEL } from "@/lib/ota";
import type { SignatureSummary } from "@/lib/types";

/** Registration-card summary shared by the receptionist modal and public page. */
export function RegistrationCardSummary({ summary }: { summary: SignatureSummary }) {
  const houseRules = resolveHouseRules(summary.houseRules);

  return (
    <section className="rounded-xl border border-surface-container bg-surface-container-lowest p-space-sm shadow-sm">
      <p className="text-label-sm uppercase tracking-wider text-on-surface-variant">Kartu Registrasi</p>
      <h3 className="mt-0.5 truncate text-headline-sm text-on-surface">{summary.propertyName}</h3>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-body-sm">
        <SummaryRow label="Tamu" value={summary.guestName} />
        <SummaryRow label="Kamar" value={`${summary.roomNumber} • ${summary.roomType}`} />
        <SummaryRow label="Check-In" value={formatDate(summary.checkIn)} />
        <SummaryRow label="Check-Out" value={formatDate(summary.checkOut)} />
        <SummaryRow label="Durasi" value={`${summary.nights} malam`} />
        <SummaryRow
          label="Total Rate"
          value={summary.ota ? OTA_RATE_LABEL : formatIDR(summary.totalAmount)}
        />
      </dl>
      <div className="mt-2 rounded-lg bg-surface-container-low px-2.5 py-2 text-label-sm text-on-surface-variant">
        <p className="font-semibold text-on-surface">Ketentuan Menginap</p>
        <ol className="no-scrollbar mt-1 max-h-32 list-decimal space-y-0.5 overflow-y-auto pl-4 pr-1 leading-relaxed">
          {houseRules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-label-sm text-on-surface-variant">{label}</dt>
      <dd className="truncate text-on-surface">{value}</dd>
    </div>
  );
}
