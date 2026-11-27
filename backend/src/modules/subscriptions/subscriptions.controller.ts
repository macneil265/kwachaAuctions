import { Request, Response } from "express";
import { prisma } from "../../core/config/prisma";
import { mergePlanCatalogWithDefaults, normalizePlanRecord } from "./subscriptions.service";

export async function listSubscriptionPlans(_req: Request, res: Response): Promise<void> {
  try {
    const records = await prisma.subscription_plan_configs.findMany({
      orderBy: { price_per_cycle: "asc" },
    });
    const plans = mergePlanCatalogWithDefaults(records.map(normalizePlanRecord));
    res.json({ status: "ok", data: plans });
  } catch (error) {
    console.error("Subscription catalog fetch failed", error);
    res.status(500).json({ status: "error", message: "Unable to load subscription plans" });
  }
}
