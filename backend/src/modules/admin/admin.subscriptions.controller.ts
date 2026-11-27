import { Request, Response } from "express";
import { Prisma, subscription_plan } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../core/config/prisma";
import { mergePlanCatalogWithDefaults, normalizePlanRecord } from "../subscriptions/subscriptions.service";

const planPayloadSchema = z.object({
  code: z.nativeEnum(subscription_plan),
  name: z.string().min(2).max(128),
  description: z.string().max(400).optional(),
  pricePerCycle: z.number().int().min(0),
  listingFeePercent: z.number().min(0).max(100),
  perks: z.array(z.string().min(1).max(256)).optional(),
  limits: z.record(z.string(), z.unknown()).optional(),
});

const planUpdateSchema = planPayloadSchema.partial();
const planIdParamSchema = z.object({ planId: z.string().uuid() });

function jsonInput(value?: Record<string, unknown> | null): Prisma.InputJsonValue | (typeof Prisma.JsonNull) | undefined {
  if (value === undefined) return undefined;
  return value === null ? Prisma.JsonNull : (value as Prisma.InputJsonValue);
}

function buildUpdatePayload(parsed: z.infer<typeof planUpdateSchema>): Prisma.subscription_plan_configsUpdateInput {
  const payload: Prisma.subscription_plan_configsUpdateInput = {};
  if (parsed.code) payload.code = parsed.code;
  if (parsed.name) payload.name = parsed.name;
  if (parsed.description !== undefined) payload.description = parsed.description ?? null;
  if (parsed.pricePerCycle !== undefined) payload.price_per_cycle = parsed.pricePerCycle;
  if (parsed.listingFeePercent !== undefined) payload.listing_fee_percent = parsed.listingFeePercent;
  if (parsed.perks !== undefined) payload.perks = parsed.perks;
  if (parsed.limits !== undefined) payload.limits = jsonInput(parsed.limits);
  return payload;
}

export async function listAdminSubscriptionPlans(_req: Request, res: Response): Promise<void> {
  try {
    const records = await prisma.subscription_plan_configs.findMany({
      orderBy: { price_per_cycle: "asc" },
    });
    const plans = mergePlanCatalogWithDefaults(records.map(normalizePlanRecord));
    res.json({ status: "ok", data: plans });
  } catch (error) {
    console.error("Admin subscription list failed", error);
    res.status(500).json({ status: "error", message: "Unable to load subscription plans" });
  }
}

export async function createAdminSubscriptionPlan(req: Request, res: Response): Promise<void> {
  const parsed = planPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid subscription payload", issues: parsed.error.flatten() });
    return;
  }

  try {
    const created = await prisma.subscription_plan_configs.create({
      data: {
        code: parsed.data.code,
        name: parsed.data.name,
        description: parsed.data.description ?? null,
        price_per_cycle: parsed.data.pricePerCycle,
        listing_fee_percent: parsed.data.listingFeePercent,
        perks: parsed.data.perks ?? [],
        limits: jsonInput(parsed.data.limits),
      },
    });
    res.status(201).json({ status: "ok", data: normalizePlanRecord(created) });
  } catch (error) {
    console.error("Create subscription plan failed", error);
    res.status(500).json({ status: "error", message: "Unable to create subscription plan" });
  }
}

export async function updateAdminSubscriptionPlan(req: Request, res: Response): Promise<void> {
  const params = planIdParamSchema.safeParse(req.params);
  const payload = planUpdateSchema.safeParse(req.body);
  if (!params.success || !payload.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...params.error?.flatten(), ...payload.error?.flatten() } });
    return;
  }

  try {
    const updated = await prisma.subscription_plan_configs.update({
      where: { id: params.data.planId },
      data: buildUpdatePayload(payload.data),
    });
    res.json({ status: "ok", data: normalizePlanRecord(updated) });
  } catch (error) {
    console.error("Update subscription plan failed", error);
    res.status(500).json({ status: "error", message: "Unable to update subscription plan" });
  }
}

export async function deleteAdminSubscriptionPlan(req: Request, res: Response): Promise<void> {
  const params = planIdParamSchema.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ status: "error", message: "Invalid plan identifier", issues: params.error.flatten() });
    return;
  }

  try {
    await prisma.subscription_plan_configs.delete({
      where: { id: params.data.planId },
    });
    const remaining = await prisma.subscription_plan_configs.findMany({
      orderBy: { price_per_cycle: "asc" },
    });
    const plans = mergePlanCatalogWithDefaults(remaining.map(normalizePlanRecord));
    res.json({ status: "ok", data: plans });
  } catch (error) {
    console.error("Delete subscription plan failed", error);
    res.status(500).json({ status: "error", message: "Unable to delete subscription plan" });
  }
}
