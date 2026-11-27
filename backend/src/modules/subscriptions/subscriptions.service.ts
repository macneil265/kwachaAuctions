import { subscription_plan, type subscription_plan_configs } from "@prisma/client";

export type SubscriptionPlanDefinition = {
  id: string;
  code: subscription_plan;
  name: string;
  description: string | null;
  price_per_cycle: number;
  listing_fee_percent: number;
  perks: string[];
  limits: Record<string, unknown> | null;
  created_at: string | null;
  updated_at: string | null;
};

export const DEFAULT_PLAN_DEFINITIONS: SubscriptionPlanDefinition[] = [
  {
    id: "free-plan",
    code: subscription_plan.free,
    name: "Free",
    description: "Starter tier with basic listing access.",
    price_per_cycle: 0,
    listing_fee_percent: 8,
    perks: ["Up to 5 active listings", "Manual payouts", "Community chat support"],
    limits: { maxActiveListings: 5, antiSnipingExtensions: 2 },
    created_at: null,
    updated_at: null,
  },
  {
    id: "pro-plan",
    code: subscription_plan.pro,
    name: "Pro",
    description: "Unlimited listings plus priority support.",
    price_per_cycle: 4999,
    listing_fee_percent: 6,
    perks: ["Unlimited listings", "Daily payout review", "Priority support queue"],
    limits: { maxActiveListings: null, antiSnipingExtensions: 4, payoutFrequency: "daily" },
    created_at: null,
    updated_at: null,
  },
  {
    id: "business-plan",
    code: subscription_plan.business,
    name: "Business",
    description: "Advanced operations with concierge-level care.",
    price_per_cycle: 8999,
    listing_fee_percent: 4,
    perks: ["Dedicated account manager", "Custom payout cadence", "Bulk upload assistance"],
    limits: { maxActiveListings: null, antiSnipingExtensions: 6, payoutFrequency: "intraday" },
    created_at: null,
    updated_at: null,
  },
];

export function normalizePlanRecord(record: subscription_plan_configs): SubscriptionPlanDefinition {
  const perks =
    Array.isArray(record.perks) && record.perks.every((value) => typeof value === "string")
      ? (record.perks as string[])
      : Array.isArray(record.perks)
      ? record.perks.filter((value: unknown): value is string => typeof value === "string")
      : [];
  const limits = record.limits && typeof record.limits === "object" ? (record.limits as Record<string, unknown>) : null;
  return {
    id: record.id,
    code: record.code,
    name: record.name,
    description: record.description ?? null,
    price_per_cycle: record.price_per_cycle,
    listing_fee_percent: record.listing_fee_percent,
    perks,
    limits,
    created_at: record.created_at ? record.created_at.toISOString() : null,
    updated_at: record.updated_at ? record.updated_at.toISOString() : null,
  };
}

export function mergePlanCatalogWithDefaults(records: SubscriptionPlanDefinition[]): SubscriptionPlanDefinition[] {
  const mapByCode = new Map<subscription_plan, SubscriptionPlanDefinition>();
  records.forEach((record) => {
    mapByCode.set(record.code, record);
  });
  DEFAULT_PLAN_DEFINITIONS.forEach((fallback) => {
    if (!mapByCode.has(fallback.code)) {
      mapByCode.set(fallback.code, fallback);
    }
  });
  const merged = Array.from(mapByCode.values());
  merged.sort((a, b) => a.price_per_cycle - b.price_per_cycle);
  return merged;
}
