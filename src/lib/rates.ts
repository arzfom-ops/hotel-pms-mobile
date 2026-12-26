import type { GuestSegment, RatePlan } from "./types";

const round2 = (value: number) => Math.round(value * 100) / 100;

/** A plan with a null room_type_id applies to every room type. */
export function ratePlanAppliesTo(
  plan: Pick<RatePlan, "room_type_id">,
  roomTypeId: string | null | undefined,
): boolean {
  if (!plan.room_type_id) return true;
  return Boolean(roomTypeId) && plan.room_type_id === roomTypeId;
}

/**
 * Applies modifier_type / modifier_value to a room type base rate.
 * PERCENT is a relative change (-10 = 10% discount), AMOUNT is a fixed delta.
 * The result never drops below zero.
 */
export function applyRatePlanModifier(
  baseRate: number,
  plan: Pick<RatePlan, "modifier_type" | "modifier_value"> | null | undefined,
): number {
  const base = Math.max(0, Number(baseRate) || 0);
  if (!plan) return round2(base);
  const modifier = Number(plan.modifier_value) || 0;
  const next =
    plan.modifier_type === "AMOUNT" ? base + modifier : base * (1 + modifier / 100);
  return Math.max(0, round2(next));
}

export function eligibleRatePlans(
  plans: RatePlan[],
  roomTypeId: string | null | undefined,
  options: { activeOnly?: boolean; keepPlanId?: string | null } = {},
): RatePlan[] {
  const { activeOnly = true, keepPlanId } = options;
  return plans.filter(
    (plan) =>
      ratePlanAppliesTo(plan, roomTypeId) &&
      (!activeOnly || plan.is_active || plan.id === keepPlanId),
  );
}

/** A plan's default segment is only useful when the property has it active. */
export function ratePlanSegment(
  plan: Pick<RatePlan, "default_segment"> | null | undefined,
  activeSegments: GuestSegment[],
): GuestSegment | null {
  const segment = plan?.default_segment;
  if (!segment) return null;
  return activeSegments.includes(segment) ? segment : null;
}
