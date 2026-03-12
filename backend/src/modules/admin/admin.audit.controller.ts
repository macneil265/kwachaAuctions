import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export async function listAuditEvents(req: Request, res: Response): Promise<void> {
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }
  try {
    const items = await prisma.admin_audit_events.findMany({
      orderBy: { created_at: "desc" },
      take: parsed.data.limit,
    });

    res.json({
      status: "ok",
      data: {
        items: items.map((ev) => ({
          id: ev.id,
          message: ev.action,
          type: ev.entity_type ?? "admin",
          actor: ev.actor_email ?? ev.actor_id ?? undefined,
          createdAt: ev.created_at,
        })),
      },
    });
  } catch (error) {
    logger.error("Admin audit log failed", error, { route: "/api/v1/admin/audit" });
    res.status(500).json({ status: "error", message: "Failed to load audit log" });
  }
}
