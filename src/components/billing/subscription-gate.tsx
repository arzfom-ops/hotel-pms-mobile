import { AlarmClock, BedDouble, LogOut, MessageCircle } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { PropertySwitcher } from "@/components/shell/property-switcher";
import { formatDate } from "@/lib/format";
import type { MyProperty } from "@/lib/properties";
import {
  formatMonthlyPrice,
  planLabel,
  subscriptionDueAt,
  supportWhatsappUrl,
  type SubscriptionBlockReason,
  type SubscriptionSnapshot,
} from "@/lib/billing";

const COPY: Record<SubscriptionBlockReason, { title: string; body: string }> = {
  SUSPENDED: {
    title: "Langganan Hotel Ditangguhkan",
    body: "Akses workspace dihentikan sementara oleh admin platform. Data hotel tetap aman dan akan kembali aktif setelah tagihan diselesaikan.",
  },
  TRIAL_EXPIRED: {
    title: "Masa Trial 14 Hari Telah Berakhir",
    body: "Terima kasih sudah mencoba Hotel PMS. Aktifkan langganan untuk melanjutkan operasional front desk, kasir dan laporan hotel Anda.",
  },
  SUBSCRIPTION_EXPIRED: {
    title: "Langganan Bulanan Telah Berakhir",
    body: "Masa aktif langganan hotel Anda sudah lewat. Perpanjang langganan untuk membuka kembali seluruh modul tanpa kehilangan data.",
  },
};

export function SubscriptionBlockedScreen({
  propertyName,
  subscription,
  reason,
  properties = [],
}: {
  propertyName: string;
  subscription: SubscriptionSnapshot;
  reason: SubscriptionBlockReason;
  properties?: MyProperty[];
}) {
  const copy = COPY[reason];
  const dueAt = subscriptionDueAt(subscription);
  const otherBranches = properties.filter((property) => !property.isCurrent);
  const whatsappMessage = `Halo Admin Hotel PMS, saya Owner ${propertyName}. Mohon bantu aktivasi/perpanjangan langganan paket ${planLabel(
    subscription.plan,
  )} (${formatMonthlyPrice(subscription.monthlyPrice)}).`;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col justify-center gap-space-md bg-background px-margin-mobile py-10 shadow-[0_0_48px_rgba(11,28,48,0.08)] lg:max-w-xl">
      <div className="rounded-2xl bg-surface-container-lowest p-5 shadow-xl">
        <div className="flex items-center gap-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-error-container text-on-error-container">
            <AlarmClock className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-label-sm uppercase tracking-wider text-on-surface-variant">
              Akses ditangguhkan
            </p>
            <h1 className="truncate text-headline-md text-on-surface">{copy.title}</h1>
          </div>
        </div>

        <p className="mt-3 text-body-sm text-on-surface-variant">{copy.body}</p>

        <dl className="mt-4 space-y-2 rounded-xl bg-surface-container-low p-3 text-body-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-on-surface-variant">Hotel</dt>
            <dd className="truncate font-semibold text-on-surface">{propertyName}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-on-surface-variant">Paket saat ini</dt>
            <dd className="inline-flex items-center gap-1.5 font-semibold text-on-surface">
              <BedDouble className="h-3.5 w-3.5 text-primary" /> {planLabel(subscription.plan)}
              <span className="text-on-surface-variant">
                ({subscription.maxRooms} kamar{subscription.extraRooms > 0 ? ` +${subscription.extraRooms}` : ""})
              </span>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-on-surface-variant">Tagihan bulanan</dt>
            <dd className="tnum font-semibold text-on-surface">{formatMonthlyPrice(subscription.monthlyPrice)}</dd>
          </div>
          {dueAt ? (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-on-surface-variant">Jatuh tempo</dt>
              <dd className="font-semibold text-on-surface">{formatDate(dueAt.slice(0, 10))}</dd>
            </div>
          ) : null}
        </dl>

        {otherBranches.length > 0 ? (
          <div className="mt-4 rounded-xl bg-surface-container-low p-3">
            <p className="text-body-sm text-on-surface-variant">
              Akun Anda masih memiliki cabang lain yang aktif. Pindah properti untuk melanjutkan operasional
              tanpa logout:
            </p>
            <div className="mt-2">
              <PropertySwitcher properties={properties} variant="billing" />
            </div>
          </div>
        ) : null}

        <a
          href={supportWhatsappUrl(whatsappMessage)}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-container px-4 text-label-lg text-on-primary shadow-sm transition hover:bg-primary active:scale-[0.99]"
        >
          <MessageCircle className="h-4 w-4" /> Hubungi Admin via WhatsApp
        </a>

        <form action={signOut} className="mt-2">
          <button
            type="submit"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-surface-container-low px-4 text-label-md text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface"
          >
            <LogOut className="h-4 w-4" /> Logout
          </button>
        </form>
      </div>

      <p className="px-2 text-center text-label-sm text-on-surface-variant">
        Data hotel, tamu, dan riwayat transaksi tetap tersimpan selama langganan tidak aktif.
      </p>
    </div>
  );
}
