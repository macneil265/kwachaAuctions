import { ApiError, ApiOk, ApiRequestError, API_BASE_URL, fetchWithSession } from "./api";

export type SubscriptionPlanCode = "free" | "pro" | "business";

export interface SubscriptionPlanDefinition {
  id: string;
  code: SubscriptionPlanCode;
  name: string;
  description: string | null;
  price_per_cycle: number;
  listing_fee_percent: number;
  perks: string[];
  limits: Record<string, unknown> | null;
  created_at: string | null;
  updated_at: string | null;
}

export type SubscriptionPlanPayload = {
  code: SubscriptionPlanCode;
  name: string;
  description?: string;
  pricePerCycle: number;
  listingFeePercent: number;
  perks?: string[];
  limits?: Record<string, unknown> | null;
};

export const FALLBACK_SUBSCRIPTION_PLAN_DEFINITIONS: SubscriptionPlanDefinition[] = [
  {
    id: "free-plan",
    code: "free",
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
    code: "pro",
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
    code: "business",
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

async function parseSubscriptionResponse<T>(response: Response, fallback: string): Promise<T> {
  const payload = (await response.json().catch(() => null)) as ApiOk<T> | ApiError | null;
  if (!payload) {
    throw new ApiRequestError("Invalid response from server", response.status);
  }

  if (!response.ok || payload.status === "error") {
    const message = payload.status === "error" ? payload.message : fallback;
    throw new ApiRequestError(message ?? fallback, response.status, payload.status === "error" ? payload.data : undefined);
  }

  return payload.data;
}

export async function fetchPublicSubscriptionPlans(): Promise<SubscriptionPlanDefinition[]> {
  const response = await fetch(`${API_BASE_URL}/subscriptions/plans`, {
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
  });
  return parseSubscriptionResponse(response, "Failed to load subscription plans");
}

export async function adminListSubscriptionPlans(): Promise<SubscriptionPlanDefinition[]> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/subscriptions`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseSubscriptionResponse(response, "Failed to load admin subscription plans");
}

export async function adminCreateSubscriptionPlan(payload: SubscriptionPlanPayload): Promise<SubscriptionPlanDefinition> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/subscriptions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseSubscriptionResponse(response, "Failed to create subscription plan");
}

export async function adminUpdateSubscriptionPlan(planId: string, payload: SubscriptionPlanPayload): Promise<SubscriptionPlanDefinition> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/subscriptions/${planId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseSubscriptionResponse(response, "Failed to update subscription plan");
}

export async function adminDeleteSubscriptionPlan(planId: string): Promise<SubscriptionPlanDefinition[]> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/subscriptions/${planId}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
  });
  return parseSubscriptionResponse(response, "Failed to delete subscription plan");
}
