import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { getAuditActor, recordAdminAuditEvent } from "./admin.audit.service";

const configSchema = z.object({
  commissionFree: z.number().min(0).max(100).default(8),
  commissionPro: z.number().min(0).max(100).default(6),
  commissionBusiness: z.number().min(0).max(100).default(4),
  listingFee: z.number().min(0).default(0),
  minBidIncrement: z.number().min(0).default(500),
  antiSnipingWindowMinutes: z.number().min(0).max(60).default(3),
  antiSnipingExtendMinutes: z.number().min(0).max(30).default(2),
  paymentDeadlineHours: z.number().min(1).max(168).default(72),
  reserveDecisionHours: z.number().min(1).max(168).default(48),
  escrowReleaseHours: z.number().min(1).max(168).default(72),
  disputeWindowHours: z.number().min(1).max(168).default(48),
  maintenanceMode: z.boolean().default(false),
  maintenanceMessage: z.string().max(300).default("We are doing a quick maintenance."),
});

type AdminConfig = z.infer<typeof configSchema>;

export async function getAdminConfig(_req: Request, res: Response): Promise<void> {
  const config = await loadConfig();
  res.json({ status: "ok", data: config });
}

export async function updateAdminConfig(req: Request, res: Response): Promise<void> {
  const current = await loadConfig();
  const parsed = configSchema.safeParse({ ...current, ...req.body });
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid config", issues: parsed.error.flatten() });
    return;
  }
  const data = parsed.data;
  await prisma.app_settings.upsert({
    where: { key: "admin_config" },
    create: { key: "admin_config", value: data as any },
    update: { value: data as any },
  });
  logger.info("Admin config updated", data);
  res.json({ status: "ok", message: "Configuration updated", data });
  const actor = getAuditActor(req);
  void recordAdminAuditEvent({
    ...actor,
    action: "config.updated",
    entityType: "config",
    entityId: "admin_config",
  });
}

async function loadConfig(): Promise<AdminConfig> {
  const record = await prisma.app_settings.findUnique({ where: { key: "admin_config" } });
  if (!record?.value) {
    const defaults = configSchema.parse({});
    await prisma.app_settings.upsert({
      where: { key: "admin_config" },
      create: { key: "admin_config", value: defaults as any },
      update: { value: defaults as any },
    });
    return defaults;
  }
  const merged = { ...configSchema.parse({}), ...(record.value as object) };
  return configSchema.parse(merged);
}
