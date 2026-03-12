import { notification_type } from "@prisma/client";
import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { emitAdminActivity } from "../notifications/admin-activity.service";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";
import { getAuditActor, recordAdminAuditEvent } from "./admin.audit.service";

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["open", "under_review", "resolved", "escalated"]).optional(),
  search: z.string().trim().min(1).max(120).optional(),
});

const idParamsSchema = z.object({
  id: z.string().uuid(),
});

const ruleBodySchema = z.object({
  outcome: z.enum(["buyer", "seller", "partial"]),
  notes: z.string().min(3).max(500).optional(),
});

const requestInfoSchema = z.object({
  message: z.string().min(3).max(500),
});

const closeBodySchema = z.object({
  notes: z.string().min(3).max(500).optional(),
});

function toDisputeListItem(d: any) {
  return {
    id: d.id,
    status: d.status,
    reason: d.reason,
    raisedByRole: d.raised_by_role,
    createdAt: d.created_at,
    auctionId: d.auction_id,
    payerId: d.transaction?.payerId ?? null,
    payeeId: d.transaction?.payeeId ?? null,
  };
}

async function getDisputeContext(id: string) {
  return prisma.disputes.findUnique({
    where: { id },
    include: {
      users_disputes_raised_by_idTousers: { select: { id: true, email: true, name: true } },
      auctions: { select: { id: true, title: true, sellerId: true } },
      transactions: { select: { id: true, payerId: true, payeeId: true } },
    },
  });
}

export async function listDisputes(req: Request, res: Response): Promise<void> {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }
  const { page, limit, status, search } = parsed.data;
  const where: any = {};
  if (status) where.status = status;
  if (search) {
    where.OR = [
      { reason: { contains: search, mode: "insensitive" } },
      { id: { equals: search } },
      { auction_id: { equals: search } },
    ];
  }
  try {
    const [total, items] = await prisma.$transaction([
      prisma.disputes.count({ where }),
      prisma.disputes.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          transactions: { select: { payerId: true, payeeId: true } },
        },
      }),
    ]);
    res.json({
      status: "ok",
      data: {
        items: items.map((d) => ({
          id: d.id,
          status: d.status,
          reason: d.reason,
          raisedByRole: d.raised_by_role,
          createdAt: d.created_at,
          auctionId: d.auction_id,
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (error) {
    logger.error("Admin list disputes failed", error, { route: "/api/v1/admin/disputes" });
    res.status(500).json({ status: "error", message: "Failed to list disputes" });
  }
}

export async function getDispute(req: Request, res: Response): Promise<void> {
  const parsed = idParamsSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid dispute id", issues: parsed.error.flatten() });
    return;
  }
  try {
    const d = await prisma.disputes.findUnique({
      where: { id: parsed.data.id },
      include: {
        users_disputes_raised_by_idTousers: { select: { id: true, email: true, name: true } },
        auctions: { select: { id: true, title: true } },
        transactions: { select: { id: true, grossAmount: true, netAmount: true, status: true } },
      },
    });
    if (!d) {
      res.status(404).json({ status: "error", message: "Dispute not found" });
      return;
    }
    res.json({
      status: "ok",
      data: {
        id: d.id,
        status: d.status,
        reason: d.reason,
        description: d.description,
        raisedByRole: d.raised_by_role,
        createdAt: d.created_at,
        auctionId: d.auction_id,
        transactionId: d.transaction_id,
        raisedBy: d.users_disputes_raised_by_idTousers,
        auction: d.auctions,
        transaction: d.transactions,
        evidence: d.evidence ?? [],
      },
    });
  } catch (error) {
    logger.error("Admin get dispute failed", error, { route: "/api/v1/admin/disputes/:id" });
    res.status(500).json({ status: "error", message: "Failed to load dispute" });
  }
}

export async function requestMoreInfo(req: Request, res: Response): Promise<void> {
  const parsedId = idParamsSchema.safeParse(req.params);
  const parsedBody = requestInfoSchema.safeParse(req.body);
  if (!parsedId.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedId.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }
  // Stub: no persistence yet.
  res.json({ status: "ok", message: "Requested more info", data: { id: parsedId.data.id, message: parsedBody.data.message } });
  const actor = getAuditActor(req);
  void recordAdminAuditEvent({
    ...actor,
    action: "dispute.request_info",
    entityType: "dispute",
    entityId: parsedId.data.id,
    metadata: { message: parsedBody.data.message },
  });
  try {
    const context = await getDisputeContext(parsedId.data.id);
    const auctionTitle = context?.auctions?.title ?? "auction";
    const message = `More info requested on dispute for ${auctionTitle}: ${parsedBody.data.message}`;
    const notifications: Array<{ recipientId: string; type: notification_type; message: string; auctionId?: string | null }> = [];

    if (context?.raised_by_id) {
      notifications.push({
        recipientId: context.raised_by_id,
        type: notification_type.dispute_opened,
        message,
        auctionId: context.auction_id ?? null,
      });
    }

    if (notifications.length > 0) {
      await createNotifications(notifications);
    }

    const adminIds = await listAdminRecipientIds();
    const adminCreated = await createNotifications(
      adminIds.map((adminId) => ({
        recipientId: adminId,
        type: notification_type.new_message,
        message,
        auctionId: context?.auction_id ?? null,
      })),
    );
    emitAdminNotifications(adminCreated);
    emitAdminActivity({
      id: `dispute:request:${parsedId.data.id}`,
      type: "dispute",
      message,
      timestamp: new Date().toISOString(),
      actor: actor.actorEmail ?? actor.actorId ?? null,
      auctionId: context?.auction_id ?? null,
    });
  } catch (notifyError) {
    logger.warn("Failed to notify about dispute info request", { disputeId: parsedId.data.id, error: notifyError });
  }
}

export async function ruleDispute(req: Request, res: Response): Promise<void> {
  const parsedId = idParamsSchema.safeParse(req.params);
  const parsedBody = ruleBodySchema.safeParse(req.body);
  if (!parsedId.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedId.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }
  try {
    const updated = await prisma.disputes.update({
      where: { id: parsedId.data.id },
      data: {
        status: "resolved",
        resolution: parsedBody.data.outcome,
        admin_notes: parsedBody.data.notes ?? null,
        resolved_at: new Date(),
      } as any,
    });
    res.json({ status: "ok", message: "Dispute resolved", data: { id: updated.id, status: updated.status, resolution: updated.resolution } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "dispute.ruled",
      entityType: "dispute",
      entityId: updated.id,
      metadata: { outcome: parsedBody.data.outcome },
    });
    try {
      const context = await getDisputeContext(updated.id);
      const auctionTitle = context?.auctions?.title ?? "auction";
      const message = `Dispute resolved for ${auctionTitle}. Outcome: ${parsedBody.data.outcome}.`;
      const recipientIds = new Set<string>();
      if (context?.raised_by_id) recipientIds.add(context.raised_by_id);
      if (context?.auctions?.sellerId) recipientIds.add(context.auctions.sellerId);
      if (context?.transactions?.payerId) recipientIds.add(context.transactions.payerId);
      if (context?.transactions?.payeeId) recipientIds.add(context.transactions.payeeId);

      if (recipientIds.size > 0) {
        await createNotifications(
          Array.from(recipientIds).map((recipientId) => ({
            recipientId,
            type: notification_type.dispute_resolved,
            message,
            auctionId: context?.auction_id ?? null,
            transactionId: context?.transaction_id ?? null,
          })),
        );
      }

      const adminIds = await listAdminRecipientIds();
      const adminCreated = await createNotifications(
        adminIds.map((adminId) => ({
          recipientId: adminId,
          type: notification_type.new_message,
          message,
          auctionId: context?.auction_id ?? null,
          transactionId: context?.transaction_id ?? null,
        })),
      );
      emitAdminNotifications(adminCreated);
      emitAdminActivity({
        id: `dispute:resolved:${updated.id}`,
        type: "dispute",
        message,
        timestamp: new Date().toISOString(),
        actor: actor.actorEmail ?? actor.actorId ?? null,
        auctionId: context?.auction_id ?? null,
      });
    } catch (notifyError) {
      logger.warn("Failed to notify about dispute resolution", { disputeId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin rule dispute failed", error, { route: "/api/v1/admin/disputes/:id/rule" });
    res.status(500).json({ status: "error", message: "Failed to resolve dispute" });
  }
}

export async function escalateDispute(req: Request, res: Response): Promise<void> {
  const parsedId = idParamsSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid dispute id", issues: parsedId.error.flatten() });
    return;
  }
  // Stub: just mark escalated
  try {
    const updated = await prisma.disputes.update({
      where: { id: parsedId.data.id },
      data: { status: "escalated" },
    });
    res.json({ status: "ok", message: "Dispute escalated", data: { id: updated.id, status: updated.status } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "dispute.escalated",
      entityType: "dispute",
      entityId: updated.id,
    });
    try {
      const context = await getDisputeContext(updated.id);
      const auctionTitle = context?.auctions?.title ?? "auction";
      const message = `Dispute escalated for ${auctionTitle}.`;
      const recipientIds = new Set<string>();
      if (context?.raised_by_id) recipientIds.add(context.raised_by_id);
      if (context?.auctions?.sellerId) recipientIds.add(context.auctions.sellerId);
      if (context?.transactions?.payerId) recipientIds.add(context.transactions.payerId);
      if (context?.transactions?.payeeId) recipientIds.add(context.transactions.payeeId);

      if (recipientIds.size > 0) {
        await createNotifications(
          Array.from(recipientIds).map((recipientId) => ({
            recipientId,
            type: notification_type.dispute_opened,
            message,
            auctionId: context?.auction_id ?? null,
            transactionId: context?.transaction_id ?? null,
          })),
        );
      }

      const adminIds = await listAdminRecipientIds();
      const adminCreated = await createNotifications(
        adminIds.map((adminId) => ({
          recipientId: adminId,
          type: notification_type.new_message,
          message,
          auctionId: context?.auction_id ?? null,
          transactionId: context?.transaction_id ?? null,
        })),
      );
      emitAdminNotifications(adminCreated);
      emitAdminActivity({
        id: `dispute:escalated:${updated.id}`,
        type: "dispute",
        message,
        timestamp: new Date().toISOString(),
        actor: actor.actorEmail ?? actor.actorId ?? null,
        auctionId: context?.auction_id ?? null,
      });
    } catch (notifyError) {
      logger.warn("Failed to notify about dispute escalation", { disputeId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin escalate dispute failed", error, { route: "/api/v1/admin/disputes/:id/escalate" });
    res.status(500).json({ status: "error", message: "Failed to escalate dispute" });
  }
}

export async function closeDispute(req: Request, res: Response): Promise<void> {
  const parsedId = idParamsSchema.safeParse(req.params);
  const parsedBody = closeBodySchema.safeParse(req.body);
  if (!parsedId.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedId.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }
  try {
    const updated = await prisma.disputes.update({
      where: { id: parsedId.data.id },
      data: {
        status: "resolved",
        resolution: parsedBody.data.notes ?? "closed",
        resolved_at: new Date(),
      } as any,
    });
    res.json({ status: "ok", message: "Dispute closed", data: { id: updated.id, status: updated.status } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "dispute.closed",
      entityType: "dispute",
      entityId: updated.id,
      metadata: { notes: parsedBody.data.notes ?? null },
    });
    try {
      const context = await getDisputeContext(updated.id);
      const auctionTitle = context?.auctions?.title ?? "auction";
      const message = `Dispute closed for ${auctionTitle}.`;
      const recipientIds = new Set<string>();
      if (context?.raised_by_id) recipientIds.add(context.raised_by_id);
      if (context?.auctions?.sellerId) recipientIds.add(context.auctions.sellerId);
      if (context?.transactions?.payerId) recipientIds.add(context.transactions.payerId);
      if (context?.transactions?.payeeId) recipientIds.add(context.transactions.payeeId);

      if (recipientIds.size > 0) {
        await createNotifications(
          Array.from(recipientIds).map((recipientId) => ({
            recipientId,
            type: notification_type.dispute_resolved,
            message,
            auctionId: context?.auction_id ?? null,
            transactionId: context?.transaction_id ?? null,
          })),
        );
      }

      const adminIds = await listAdminRecipientIds();
      const adminCreated = await createNotifications(
        adminIds.map((adminId) => ({
          recipientId: adminId,
          type: notification_type.new_message,
          message,
          auctionId: context?.auction_id ?? null,
          transactionId: context?.transaction_id ?? null,
        })),
      );
      emitAdminNotifications(adminCreated);
      emitAdminActivity({
        id: `dispute:closed:${updated.id}`,
        type: "dispute",
        message,
        timestamp: new Date().toISOString(),
        actor: actor.actorEmail ?? actor.actorId ?? null,
        auctionId: context?.auction_id ?? null,
      });
    } catch (notifyError) {
      logger.warn("Failed to notify about dispute closure", { disputeId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin close dispute failed", error, { route: "/api/v1/admin/disputes/:id/close" });
    res.status(500).json({ status: "error", message: "Failed to close dispute" });
  }
}
