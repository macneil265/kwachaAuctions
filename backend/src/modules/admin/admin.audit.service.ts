import { Request } from "express";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

type AuditInput = {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: unknown;
};

export function getAuditActor(req: Request): { actorId: string | null; actorEmail: string | null } {
  return {
    actorId: req.user?.id ?? null,
    actorEmail: req.user?.email ?? null,
  };
}

export async function recordAdminAuditEvent(input: AuditInput): Promise<void> {
  try {
    await prisma.admin_audit_events.create({
      data: {
        actor_id: input.actorId ?? null,
        actor_email: input.actorEmail ?? null,
        action: input.action,
        entity_type: input.entityType ?? null,
        entity_id: input.entityId ?? null,
        metadata: input.metadata ?? undefined,
      },
    });
  } catch (error) {
    logger.warn("Admin audit log write failed", { error: (error as Error).message });
  }
}
