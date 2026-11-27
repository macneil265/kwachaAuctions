"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  adminCreateSubscriptionPlan,
  adminDeleteSubscriptionPlan,
  adminListSubscriptionPlans,
  adminUpdateSubscriptionPlan,
  type SubscriptionPlanDefinition,
  type SubscriptionPlanPayload,
} from "@/lib/api-subscriptions";

const PLAN_OPTIONS: Array<{ value: SubscriptionPlanPayload["code"]; label: string }> = [
  { value: "free", label: "Free" },
  { value: "pro", label: "Pro" },
  { value: "business", label: "Business" },
];

const LIMIT_LABELS: Record<string, string> = {
  maxActiveListings: "Max active listings",
  antiSnipingExtensions: "Anti-sniping extensions",
  payoutFrequency: "Payout frequency",
};

function describeLimitKey(key: string) {
  const fallback = key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replace(/^\w/, (char) => char.toUpperCase());
  return LIMIT_LABELS[key] ?? fallback;
}

function summarizeLimits(limits?: Record<string, unknown> | null) {
  if (!limits) {
    return [];
  }
  return Object.entries(limits).map(([key, value]) => ({
    key,
    label: describeLimitKey(key),
    value: value === null || value === undefined || value === "" ? "None" : String(value),
  }));
}

const INITIAL_FORM: SubscriptionPlanPayload = {
  code: "free",
  name: "",
  pricePerCycle: 0,
  listingFeePercent: 0,
};

export default function AdminSubscriptionPlansPage() {
  const [plans, setPlans] = useState<SubscriptionPlanDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanDefinition | null>(null);
  const [form, setForm] = useState<SubscriptionPlanPayload>(INITIAL_FORM);
  const [description, setDescription] = useState("");
  const [perksValue, setPerksValue] = useState("");
  const [limitsValue, setLimitsValue] = useState("");
  const [mutating, setMutating] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  const loadPlans = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await adminListSubscriptionPlans();
      setPlans(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load subscription plans.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const handleSelectPlan = useCallback((plan: SubscriptionPlanDefinition) => {
    setSelectedPlan(plan);
    setForm({
      code: plan.code,
      name: plan.name,
      pricePerCycle: plan.price_per_cycle,
      listingFeePercent: plan.listing_fee_percent,
      description: plan.description ?? "",
    });
    setDescription(plan.description ?? "");
    setPerksValue(plan.perks.join("\n"));
    setLimitsValue(plan.limits ? JSON.stringify(plan.limits, null, 2) : "");
    setSuccess(null);
    setError(null);
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedPlan(null);
    setForm(INITIAL_FORM);
    setDescription("");
    setPerksValue("");
    setLimitsValue("");
    setSuccess(null);
    setError(null);
  }, []);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setMutating(true);
      setError(null);
      setSuccess(null);
      const perks = perksValue
        .split("\n")
        .map((item) => item.trim())
        .filter(Boolean);
      let parsedLimits: Record<string, unknown> | null = null;
      if (limitsValue.trim()) {
        try {
          parsedLimits = JSON.parse(limitsValue);
        } catch {
          setError("Limits must be valid JSON.");
          setMutating(false);
          return;
        }
      }

      const payload: SubscriptionPlanPayload = {
        ...form,
        description: description.trim() ? description.trim() : undefined,
        perks,
        limits: parsedLimits,
      };

      try {
        const saved = selectedPlan
          ? await adminUpdateSubscriptionPlan(selectedPlan.id, payload)
          : await adminCreateSubscriptionPlan(payload);
        setSuccess(selectedPlan ? "Plan updated" : "Plan created");
        setSelectedPlan(saved);
        setPlans((current) => {
          const filtered = current.filter((item) => item.id !== saved.id);
          return [...filtered, saved].sort((a, b) => a.price_per_cycle - b.price_per_cycle);
        });
        setForm({
          code: saved.code,
          name: saved.name,
          pricePerCycle: saved.price_per_cycle,
          listingFeePercent: saved.listing_fee_percent,
        });
        setDescription(saved.description ?? "");
        setPerksValue(saved.perks.join("\n"));
        setLimitsValue(saved.limits ? JSON.stringify(saved.limits, null, 2) : "");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to save subscription plan.");
      } finally {
        setMutating(false);
      }
    },
    [description, form, limitsValue, perksValue, selectedPlan],
  );

  const handleDelete = useCallback(async () => {
    if (!selectedPlan) return;
    setMutating(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await adminDeleteSubscriptionPlan(selectedPlan.id);
      setPlans(updated);
      handleClearSelection();
      setSuccess("Plan deleted");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete plan.");
    } finally {
      setMutating(false);
    }
  }, [handleClearSelection, selectedPlan]);

  const formReadOnly = mutating;

  return (
    <div className="admin-subscription-page">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-[0.18em]" style={{ color: "var(--admin-muted)" }}>
          Subscription Catalog
        </p>
        <h1 className="text-2xl font-semibold" style={{ color: "var(--admin-text)" }}>
          Manage plan definitions
        </h1>
        <p className="text-sm" style={{ color: "var(--admin-muted)" }}>
          CRUD access to the Free, Pro, and Business tiers so pricing, fees, and perks stay aligned with operations.
        </p>
      </header>

      <div className="admin-subscription-shell">
        <div className="admin-subscription-list">
        {loading ? (
          <p className="admin-subscription-message">Loading plans…</p>
        ) : plans.length === 0 ? (
          <p className="admin-subscription-message">No subscription plans defined yet.</p>
        ) : (
          plans.map((plan) => (
            <button
              type="button"
              key={plan.id}
              onClick={() => handleSelectPlan(plan)}
              className={`admin-subscription-item${selectedPlan?.id === plan.id ? " is-selected" : ""}`}
            >
              <div className="admin-subscription-item-header">
                <span>{plan.name}</span>
                <span>MK{plan.price_per_cycle.toLocaleString()}</span>
              </div>
              <p className="admin-subscription-item-meta">
                {plan.listing_fee_percent}% listing fee — {plan.perks.length} perks
              </p>
              {(() => {
                const limitEntries = summarizeLimits(plan.limits);
                if (limitEntries.length === 0) {
                  return <p className="admin-subscription-limits-empty">No limits configured</p>;
                }
                return (
                  <div className="admin-subscription-limits">
                    {limitEntries.map((entry) => (
                      <p key={entry.key} className="admin-subscription-limit">
                        <span className="admin-subscription-limit-label">{entry.label}</span>
                        <span className="admin-subscription-limit-value">{entry.value}</span>
                      </p>
                    ))}
                  </div>
                );
              })()}
            </button>
          ))
        )}
        </div>

        <form className="admin-subscription-form" onSubmit={handleSubmit}>
          <div className="admin-subscription-form-grid">
            <label className="admin-subscription-field">
              <span>Plan code</span>
              <select
                value={form.code}
                onChange={(event) => setForm((prev) => ({ ...prev, code: event.target.value as SubscriptionPlanPayload["code"] }))}
                disabled={formReadOnly}
                className="admin-subscription-select"
              >
                {PLAN_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="admin-subscription-field">
              <span>Plan name</span>
              <Input
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                disabled={formReadOnly}
              />
            </label>
            <label className="admin-subscription-field">
              <span>Price per cycle (MK)</span>
              <Input
                type="number"
                value={form.pricePerCycle}
                onChange={(event) => setForm((prev) => ({ ...prev, pricePerCycle: Number(event.target.value) }))}
                disabled={formReadOnly}
              />
            </label>
            <label className="admin-subscription-field">
              <span>Listing fee (%)</span>
              <Input
                type="number"
                value={form.listingFeePercent}
                onChange={(event) => setForm((prev) => ({ ...prev, listingFeePercent: Number(event.target.value) }))}
                disabled={formReadOnly}
              />
            </label>
          </div>

          <label className="admin-subscription-field">
            <span>Description</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={formReadOnly}
              className="admin-subscription-textarea"
              placeholder="Short descriptor for this tier."
            />
          </label>

          <label className="admin-subscription-field">
            <span>Perks (one per line)</span>
            <textarea
              value={perksValue}
              onChange={(event) => setPerksValue(event.target.value)}
              disabled={formReadOnly}
              className="admin-subscription-textarea"
            />
          </label>

          <details className="admin-subscription-details">
            <summary>Limits (JSON) — advanced</summary>
            <p className="admin-subscription-detail-hint">
              Use JSON to define custom limit metadata (maxActiveListings, antiSnipingExtensions, payoutFrequency, etc.).
            </p>
            <textarea
              value={limitsValue}
              onChange={(event) => setLimitsValue(event.target.value)}
              disabled={formReadOnly}
              className="admin-subscription-textarea"
              placeholder='{"maxActiveListings": 5}'
            />
          </details>

          {(error || success) && (
            <p className={`admin-subscription-message${error ? " admin-subscription-message--error" : " admin-subscription-message--success"}`}>
              {error ?? success}
            </p>
          )}

          <div className="admin-subscription-actions">
            <Button type="submit" disabled={formReadOnly}>
              {selectedPlan ? "Update plan" : "Create plan"}
            </Button>
            {selectedPlan ? (
              <Button type="button" variant="outline" onClick={handleDelete} disabled={formReadOnly}>
                Delete plan
              </Button>
            ) : null}
            <Button type="button" variant="ghost" onClick={handleClearSelection} disabled={formReadOnly}>
              Reset form
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
