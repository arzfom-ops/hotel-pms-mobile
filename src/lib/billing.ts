/**
 * Partner SaaS pricing engine.
 *
 * Pure module (no Supabase, no React) shared by the public registration form,
 * the partner Settings screen, server actions and the platform owner console,
 * so a price is always computed the same way in every surface.
 */

export type SubscriptionPlan = "STARTER" | "BASIC" | "GROWTH" | "STANDARD" | "PRO";
export type SubscriptionStatus = "TRIAL" | "ACTIVE" | "SUSPENDED";

export interface PlanDefinition {
  key: SubscriptionPlan;
  label: string;
  baseRooms: number;
  basePrice: number;
}

/** Add-on applied to every plan: +Rp 15.000 per extra room per month. */
export const EXTRA_ROOM_PRICE = 15_000;
export const TRIAL_DAYS = 14;
export const BILLING_CYCLE_DAYS = 30;

export const PLAN_CATALOG: Record<SubscriptionPlan, PlanDefinition> = {
  STARTER: { key: "STARTER", label: "Starter", baseRooms: 5, basePrice: 50_000 },
  BASIC: { key: "BASIC", label: "Basic", baseRooms: 10, basePrice: 100_000 },
  GROWTH: { key: "GROWTH", label: "Growth", baseRooms: 15, basePrice: 125_000 },
  STANDARD: { key: "STANDARD", label: "Standard", baseRooms: 20, basePrice: 150_000 },
  PRO: { key: "PRO", label: "Pro", baseRooms: 50, basePrice: 200_000 },
};

export const PLAN_KEYS: SubscriptionPlan[] = ["STARTER", "BASIC", "GROWTH", "STANDARD", "PRO"];

const STATUS_KEYS: SubscriptionStatus[] = ["TRIAL", "ACTIVE", "SUSPENDED"];

export function isSubscriptionPlan(value: unknown): value is SubscriptionPlan {
  return typeof value === "string" && (PLAN_KEYS as string[]).includes(value);
}

export function isSubscriptionStatus(value: unknown): value is SubscriptionStatus {
  return typeof value === "string" && (STATUS_KEYS as string[]).includes(value);
}

/** Unknown or missing plans degrade to STARTER instead of throwing. */
export function planDefinition(plan: string | null | undefined): PlanDefinition {
  return isSubscriptionPlan(plan) ? PLAN_CATALOG[plan] : PLAN_CATALOG.STARTER;
}

export function planLabel(plan: string | null | undefined): string {
  return planDefinition(plan).label;
}

function normaliseExtraRooms(extraRooms: number | null | undefined): number {
  const value = Math.floor(Number(extraRooms ?? 0));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function maxRoomsFor(plan: string | null | undefined, extraRooms: number | null | undefined): number {
  return planDefinition(plan).baseRooms + normaliseExtraRooms(extraRooms);
}

export function monthlyPriceFor(plan: string | null | undefined, extraRooms: number | null | undefined): number {
  return planDefinition(plan).basePrice + normaliseExtraRooms(extraRooms) * EXTRA_ROOM_PRICE;
}

export interface PlanQuote {
  plan: SubscriptionPlan;
  extraRooms: number;
  maxRooms: number;
  monthlyPrice: number;
}

export function quotePlan(plan: string, extraRooms: number | null | undefined): PlanQuote {
  const definition = planDefinition(plan);
  const extras = normaliseExtraRooms(extraRooms);
  return {
    plan: definition.key,
    extraRooms: extras,
    maxRooms: definition.baseRooms + extras,
    monthlyPrice: definition.basePrice + extras * EXTRA_ROOM_PRICE,
  };
}

/**
 * Cheapest (plan, extraRooms) combination that still covers `roomCount`.
 *
 * The add-on is linear while the plan ladder jumps in price, so the cheapest
 * offer is not always the smallest plan: 12 rooms cost Rp 125.000 on GROWTH
 * but Rp 130.000 on BASIC + 2 extra rooms, and 55 rooms fit PRO + 5 extras
 * (Rp 275.000) far below STANDARD + 35 extras.
 */
export function recommendPlanForRooms(roomCount: number): PlanQuote {
  const target = Math.max(1, Math.ceil(Number(roomCount) || 0));

  let best: PlanQuote | null = null;
  for (const key of PLAN_KEYS) {
    const definition = PLAN_CATALOG[key];
    const extras = Math.max(0, target - definition.baseRooms);
    const quote: PlanQuote = {
      plan: key,
      extraRooms: extras,
      maxRooms: definition.baseRooms + extras,
      monthlyPrice: definition.basePrice + extras * EXTRA_ROOM_PRICE,
    };
    if (
      best === null ||
      quote.monthlyPrice < best.monthlyPrice ||
      (quote.monthlyPrice === best.monthlyPrice && quote.extraRooms < best.extraRooms)
    ) {
      best = quote;
    }
  }

  return best as PlanQuote;
}

export function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

/** "Rp 50.000 / bulan" — the canonical price wording used across the app. */
export function formatMonthlyPrice(value: number): string {
  return `${formatRupiah(value)} / bulan`;
}

export interface SubscriptionSnapshot {
  plan: SubscriptionPlan;
  extraRooms: number;
  status: SubscriptionStatus;
  maxRooms: number;
  monthlyPrice: number;
  trialEndsAt: string | null;
  subscriptionEndsAt: string | null;
}

interface SubscriptionSource {
  subscription_plan?: string | null;
  extra_rooms?: number | null;
  subscription_status?: string | null;
  trial_ends_at?: string | null;
  subscription_ends_at?: string | null;
}

/**
 * Normalises the subscription columns of a property row. Rows created before
 * the v1.11 migration (or a rolled-back migration) degrade to a live plan
 * instead of locking a paying partner out of their own workspace.
 */
export function subscriptionOf(property: SubscriptionSource): SubscriptionSnapshot {
  const plan = planDefinition(property.subscription_plan);
  const extraRooms = normaliseExtraRooms(property.extra_rooms);
  return {
    plan: plan.key,
    extraRooms,
    status: isSubscriptionStatus(property.subscription_status) ? property.subscription_status : "ACTIVE",
    maxRooms: plan.baseRooms + extraRooms,
    monthlyPrice: plan.basePrice + extraRooms * EXTRA_ROOM_PRICE,
    trialEndsAt: property.trial_ends_at ?? null,
    subscriptionEndsAt: property.subscription_ends_at ?? null,
  };
}

export type SubscriptionBlockReason = "SUSPENDED" | "TRIAL_EXPIRED" | "SUBSCRIPTION_EXPIRED";

/** The date the current cycle ends, whichever column applies to the status. */
export function subscriptionDueAt(subscription: SubscriptionSnapshot): string | null {
  return subscription.status === "TRIAL" ? subscription.trialEndsAt : subscription.subscriptionEndsAt;
}

export function subscriptionBlockReason(
  subscription: SubscriptionSnapshot,
  now: Date = new Date(),
): SubscriptionBlockReason | null {
  if (subscription.status === "SUSPENDED") return "SUSPENDED";

  const dueAt = subscriptionDueAt(subscription);
  if (!dueAt) return null;

  const due = Date.parse(dueAt);
  if (Number.isNaN(due)) return null;
  if (due >= now.getTime()) return null;

  return subscription.status === "TRIAL" ? "TRIAL_EXPIRED" : "SUBSCRIPTION_EXPIRED";
}

export function daysUntil(iso: string | null, now: Date = new Date()): number | null {
  if (!iso) return null;
  const due = Date.parse(iso);
  if (Number.isNaN(due)) return null;
  return Math.ceil((due - now.getTime()) / 86_400_000);
}

export function subscriptionStatusLabel(status: SubscriptionStatus): string {
  if (status === "TRIAL") return "Trial";
  if (status === "SUSPENDED") return "Suspended";
  return "Aktif";
}

/** Platform owner support line shown on every billing screen. */
export const SUPPORT_WHATSAPP_NUMBER = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "6281234567890").replace(
  /[^\d]/g,
  "",
);

export function supportWhatsappUrl(message: string): string {
  return `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
