import { Prisma, notification_type } from "@prisma/client";
import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { emitAdminActivity } from "../notifications/admin-activity.service";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";
import { getAuditActor, recordAdminAuditEvent } from "./admin.audit.service";

type AuctionWithBidCount = Prisma.AuctionGetPayload<{
  include: { _count: { select: { bids: true } } };
}>;

function normalizeMetadata(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

const auctionIdSchema = z.object({
  id: z.string().uuid(),
});

const rejectSchema = z.object({
  reason: z.string().min(5).max(500),
});

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.string().optional(),
  q: z.string().optional(),
});

const extendSchema = z.object({
  minutes: z.coerce.number().int().min(1).max(1440),
});

const cancelSchema = z.object({
  reason: z.string().min(5).max(500),
});

const editSchema = z.object({
  title: z.string().min(3).max(140).optional(),
  description: z.string().min(10).max(5000).optional(),
  category: z.string().min(3).max(40).optional(),
  images: z.array(z.string().min(4)).optional(),
  startingPrice: z.coerce.number().int().min(0).optional(),
  currentPrice: z.coerce.number().int().min(0).optional(),
  reservePrice: z.coerce.number().int().min(0).nullable().optional(),
  buyItNowPrice: z.coerce.number().int().min(0).nullable().optional(),
  minBidIncrement: z.coerce.number().int().min(0).optional(),
  endTime: z.string().datetime().optional(),
});

const flagSchema = z.object({
  flagged: z.boolean(),
  reason: z.string().min(3).max(500).optional(),
  freezeBidding: z.boolean().optional(),
});

const overrideReserveSchema = z.object({
  reason: z.string().min(3).max(500).optional(),
});

const exportSchema = z.object({
  status: z.string().optional(),
  q: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
});

async function getReserveDecisionHours(): Promise<number> {
  try {
    const record = await prisma.app_settings.findUnique({ where: { key: "admin_config" } });
    const value = record?.value as Record<string, unknown> | null;
    const hours = typeof value?.reserveDecisionHours === "number" ? value.reserveDecisionHours : 48;
    return Number.isFinite(hours) && hours > 0 ? hours : 48;
  } catch {
    return 48;
  }
}

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (text.includes('"') || text.includes(",") || text.includes("\n")) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

async function notifyAdmins(message: string, auctionId?: string | null, actor?: string | null) {
  const adminIds = await listAdminRecipientIds();
  const created = await createNotifications(
    adminIds.map((adminId) => ({
      recipientId: adminId,
      type: notification_type.new_message,
      message,
      auctionId: auctionId ?? null,
    })),
  );
  emitAdminNotifications(created);
  emitAdminActivity({
    id: `listing:${auctionId ?? "system"}:${Date.now()}`,
    type: "listing",
    message,
    timestamp: new Date().toISOString(),
    actor: actor ?? null,
    auctionId: auctionId ?? null,
  });
}

async function notifyUser(recipientId: string, type: notification_type, message: string, auctionId?: string | null) {
  await createNotifications([
    {
      recipientId,
      type,
      message,
      auctionId: auctionId ?? null,
    },
  ]);
}

function toAuctionSummary(auction: any) {
  const meta = (auction.metadata ?? {}) as Record<string, unknown>;
  return {
    id: auction.id,
    sellerId: auction.sellerId,
    title: auction.title,
    description: auction.description,
    category: auction.category,
    images: auction.images ?? [],
    startingPrice: auction.startingPrice,
    currentPrice: auction.currentPrice,
    reservePrice: auction.reservePrice ?? null,
    buyItNowPrice: auction.buyItNowPrice ?? null,
    minBidIncrement: auction.min_bid_increment ?? null,
    status: auction.status,
    rejectionReason: auction.rejection_reason ?? auction.rejectionReason ?? null,
    createdAt: auction.createdAt,
    updatedAt: auction.updatedAt ?? null,
    startTime: auction.start_time ?? null,
    endTime: auction.end_time ?? null,
    bidCount: auction._count?.bids ?? 0,
    adminFlagged: Boolean(meta.adminFlagged),
    adminFlagReason: typeof meta.adminFlagReason === "string" ? meta.adminFlagReason : null,
    adminFlaggedAt: typeof meta.adminFlaggedAt === "string" ? meta.adminFlaggedAt : null,
    freezeBidding: Boolean(meta.adminFreezeBidding),
    seller: auction.seller
      ? {
          id: auction.seller.id,
          email: auction.seller.email,
          name: auction.seller.name ?? null,
        }
      : null,
  };
}

export async function listPendingAuctions(_req: Request, res: Response): Promise<void> {
  try {
    const items = await prisma.auction.findMany({
      where: { status: "pending_review" },
      orderBy: { createdAt: "asc" },
      include: {
        seller: {
          select: { id: true, email: true, name: true },
        },
        _count: { select: { bids: true } },
      },
    });

    res.json({
      status: "ok",
      data: {
        items: items.map(toAuctionSummary),
      },
    });
  } catch (error) {
    logger.error("List pending auctions failed", error, { route: "/api/v1/admin/auctions/pending" });
    res.status(500).json({ status: "error", message: "Failed to list pending auctions" });
  }
}

export async function listAuctions(req: Request, res: Response): Promise<void> {
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }
  const { page, limit, status, q } = parsed.data;
  try {
    const where: any = {};
    if (status && status !== "all") where.status = status;
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { id: { equals: q } },
      ];
    }
    const [total, items] = await prisma.$transaction([
      prisma.auction.count({ where }),
      prisma.auction.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          seller: { select: { id: true, email: true, name: true } },
          _count: { select: { bids: true } },
        },
      }),
    ]);

    res.json({
      status: "ok",
      data: {
        items: items.map(toAuctionSummary),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (error) {
    logger.error("List admin auctions failed", error, { route: "/api/v1/admin/auctions" });
    res.status(500).json({ status: "error", message: "Failed to list auctions" });
  }
}

export async function approveAuction(req: Request, res: Response): Promise<void> {
  const parsed = auctionIdSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsed.error.flatten() });
    return;
  }

  try {
    const existing = await prisma.auction.findUnique({ where: { id: parsed.data.id } });
    if (!existing) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    if (existing.status !== "pending_review") {
      res.status(400).json({ status: "error", message: "Only pending_review auctions can be approved" });
      return;
    }

    const updated = await prisma.auction.update({
      where: { id: parsed.data.id },
      data: {
        status: "active",
        start_time: new Date(),
        rejection_reason: null,
      } as any,
      include: {
        seller: {
          select: { id: true, email: true, name: true },
        },
        _count: { select: { bids: true } },
      },
    });

    res.json({
      status: "ok",
      message: "Auction approved and activated",
      data: { auction: toAuctionSummary(updated) },
    });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "auction.approved",
      entityType: "auction",
      entityId: updated.id,
      metadata: { status: updated.status },
    });
    try {
      if (updated.sellerId) {
        await notifyUser(updated.sellerId, notification_type.listing_approved, `Your listing was approved: ${updated.title}`, updated.id);
      }
      await notifyAdmins(`Listing approved: ${updated.title}`, updated.id, actor.actorEmail ?? actor.actorId ?? null);
    } catch (notifyError) {
      logger.warn("Failed to notify about auction approval", { auctionId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Approve auction failed", error, { route: "/api/v1/admin/auctions/:id/approve" });
    res.status(500).json({ status: "error", message: "Failed to approve auction" });
  }
}

export async function rejectAuction(req: Request, res: Response): Promise<void> {
  const parsedId = auctionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedId.error.flatten() });
    return;
  }

  const parsedBody = rejectSchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsedBody.error.flatten() });
    return;
  }

  try {
    const existing = await prisma.auction.findUnique({ where: { id: parsedId.data.id } });
    if (!existing) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    if (existing.status !== "pending_review") {
      res.status(400).json({ status: "error", message: "Only pending_review auctions can be rejected" });
      return;
    }

    const updated = await prisma.auction.update({
      where: { id: parsedId.data.id },
      data: {
        status: "rejected",
        rejection_reason: parsedBody.data.reason,
      } as any,
      include: {
        seller: {
          select: { id: true, email: true, name: true },
        },
        _count: { select: { bids: true } },
      },
    });

    res.json({
      status: "ok",
      message: "Auction rejected",
      data: { auction: toAuctionSummary(updated) },
    });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "auction.rejected",
      entityType: "auction",
      entityId: updated.id,
      metadata: { reason: parsedBody.data.reason },
    });
    try {
      if (updated.sellerId) {
        await notifyUser(
          updated.sellerId,
          notification_type.listing_rejected,
          `Your listing was rejected: ${updated.title}. Reason: ${parsedBody.data.reason}`,
          updated.id,
        );
      }
      await notifyAdmins(`Listing rejected: ${updated.title}`, updated.id, actor.actorEmail ?? actor.actorId ?? null);
    } catch (notifyError) {
      logger.warn("Failed to notify about auction rejection", { auctionId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Reject auction failed", error, { route: "/api/v1/admin/auctions/:id/reject" });
    res.status(500).json({ status: "error", message: "Failed to reject auction" });
  }
}

export async function extendAuction(req: Request, res: Response): Promise<void> {
  const parsedId = auctionIdSchema.safeParse(req.params);
  const parsedBody = extendSchema.safeParse(req.body);
  if (!parsedId.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedId.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }
  try {
    const auctionResult = await prisma.auction.findUnique({
      where: { id: parsedId.data.id },
      include: { _count: { select: { bids: true } } },
    });
    const auction = auctionResult as AuctionWithBidCount | null;
    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }
    if (!["active", "pending_review", "scheduled"].includes(auction.status ?? "")) {
      res.status(400).json({ status: "error", message: "Only active or scheduled auctions can be extended" });
      return;
    }
    const newEnd = new Date(auction.end_time);
    newEnd.setMinutes(newEnd.getMinutes() + parsedBody.data.minutes);
    const updated = await prisma.auction.update({
      where: { id: parsedId.data.id },
      data: { end_time: newEnd },
      include: {
        seller: { select: { id: true, email: true, name: true } },
        _count: { select: { bids: true } },
      },
    });
    res.json({ status: "ok", message: "Auction extended", data: { auction: toAuctionSummary(updated) } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "auction.extended",
      entityType: "auction",
      entityId: updated.id,
      metadata: { minutes: parsedBody.data.minutes },
    });
    try {
      if (updated.sellerId) {
        await notifyUser(
          updated.sellerId,
          notification_type.new_message,
          `Your auction was extended by ${parsedBody.data.minutes} minutes: ${updated.title}`,
          updated.id,
        );
      }
      await notifyAdmins(`Auction extended: ${updated.title}`, updated.id, actor.actorEmail ?? actor.actorId ?? null);
    } catch (notifyError) {
      logger.warn("Failed to notify about auction extension", { auctionId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Extend auction failed", error, { route: "/api/v1/admin/auctions/:id/extend" });
    res.status(500).json({ status: "error", message: "Failed to extend auction" });
  }
}

export async function editAuction(req: Request, res: Response): Promise<void> {
  const parsedId = auctionIdSchema.safeParse(req.params);
  const parsedBody = editSchema.safeParse(req.body);
  if (!parsedId.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedId.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }

  const data: Record<string, unknown> = {};
  if (parsedBody.data.title !== undefined) data.title = parsedBody.data.title;
  if (parsedBody.data.description !== undefined) data.description = parsedBody.data.description;
  if (parsedBody.data.category !== undefined) data.category = parsedBody.data.category;
  if (parsedBody.data.images !== undefined) data.images = parsedBody.data.images;
  if (parsedBody.data.startingPrice !== undefined) data.startingPrice = parsedBody.data.startingPrice;
  if (parsedBody.data.currentPrice !== undefined) data.currentPrice = parsedBody.data.currentPrice;
  if (parsedBody.data.reservePrice !== undefined) data.reservePrice = parsedBody.data.reservePrice;
  if (parsedBody.data.buyItNowPrice !== undefined) data.buyItNowPrice = parsedBody.data.buyItNowPrice;
  if (parsedBody.data.minBidIncrement !== undefined) data.min_bid_increment = parsedBody.data.minBidIncrement;
  if (parsedBody.data.endTime !== undefined) data.end_time = new Date(parsedBody.data.endTime);

  try {
    const updated = await prisma.auction.update({
      where: { id: parsedId.data.id },
      data: data as any,
      include: {
        seller: { select: { id: true, email: true, name: true } },
        _count: { select: { bids: true } },
      },
    });
    res.json({ status: "ok", message: "Auction updated", data: { auction: toAuctionSummary(updated) } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "auction.edited",
      entityType: "auction",
      entityId: updated.id,
      metadata: { fields: Object.keys(data) },
    });
    try {
      if (updated.sellerId) {
        await notifyUser(
          updated.sellerId,
          notification_type.new_message,
          `Your listing was updated by admin: ${updated.title}`,
          updated.id,
        );
      }
      await notifyAdmins(`Listing updated: ${updated.title}`, updated.id, actor.actorEmail ?? actor.actorId ?? null);
    } catch (notifyError) {
      logger.warn("Failed to notify about auction edit", { auctionId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Edit auction failed", error, { route: "/api/v1/admin/auctions/:id/edit" });
    res.status(500).json({ status: "error", message: "Failed to edit auction" });
  }
}

export async function flagAuction(req: Request, res: Response): Promise<void> {
  const parsedId = auctionIdSchema.safeParse(req.params);
  const parsedBody = flagSchema.safeParse(req.body);
  if (!parsedId.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedId.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }

  try {
    const auction = (await prisma.auction.findUnique({
      where: { id: parsedId.data.id },
      include: { _count: { select: { bids: true } } },
    })) as AuctionWithBidCount | null;
    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }
    const current = (auction.metadata ?? {}) as Record<string, unknown>;
    const flagged = parsedBody.data.flagged;
    const reason = parsedBody.data.reason ?? (current.adminFlagReason as string | undefined);
    const freezeBidding = typeof parsedBody.data.freezeBidding === "boolean" ? parsedBody.data.freezeBidding : Boolean(current.adminFreezeBidding);

    const nextMetadata = {
      ...current,
      adminFlagged: flagged,
      adminFlagReason: flagged ? reason ?? "Flagged by admin" : null,
      adminFlaggedAt: flagged ? new Date().toISOString() : null,
      adminFlaggedBy: flagged ? req.user?.id ?? null : null,
      adminFreezeBidding: freezeBidding,
    };

    const updated = await prisma.auction.update({
      where: { id: parsedId.data.id },
      data: { metadata: nextMetadata as any } as any,
      include: {
        seller: { select: { id: true, email: true, name: true } },
        _count: { select: { bids: true } },
      },
    });
    res.json({ status: "ok", message: "Auction flag updated", data: { auction: toAuctionSummary(updated) } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: flagged ? "auction.flagged" : "auction.unflagged",
      entityType: "auction",
      entityId: updated.id,
      metadata: { reason: nextMetadata.adminFlagReason, freezeBidding: nextMetadata.adminFreezeBidding },
    });
    try {
      if (updated.sellerId) {
        const statusMessage = flagged ? "flagged for review" : "cleared from review";
        const freezeMessage = nextMetadata.adminFreezeBidding ? "Bidding has been frozen." : "Bidding is active.";
        await notifyUser(
          updated.sellerId,
          notification_type.new_message,
          `Your listing was ${statusMessage}: ${updated.title}. ${freezeMessage}`,
          updated.id,
        );
      }
      const adminMessage = flagged ? `Listing flagged: ${updated.title}` : `Listing unflagged: ${updated.title}`;
      await notifyAdmins(adminMessage, updated.id, actor.actorEmail ?? actor.actorId ?? null);
    } catch (notifyError) {
      logger.warn("Failed to notify about auction flag update", { auctionId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Flag auction failed", error, { route: "/api/v1/admin/auctions/:id/flag" });
    res.status(500).json({ status: "error", message: "Failed to update flag" });
  }
}

export async function cancelAuction(req: Request, res: Response): Promise<void> {
  const parsedId = auctionIdSchema.safeParse(req.params);
  const parsedBody = cancelSchema.safeParse(req.body);
  if (!parsedId.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedId.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }
  try {
    const auctionResult = await prisma.auction.findUnique({
      where: { id: parsedId.data.id },
      include: { _count: { select: { bids: true } } },
    });
    if (!auctionResult) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }
    const auction = auctionResult;
    if (auction.status === "completed") {
      res.status(400).json({ status: "error", message: "Completed auctions cannot be cancelled" });
      return;
    }
    const now = new Date();
    const bidCount = ((auctionResult as AuctionWithBidCount)._count?.bids ?? 0);
    const cancellationMeta: Record<string, unknown> = {
      ...(normalizeMetadata(auction.metadata)),
      adminCancelReason: parsedBody.data.reason,
      adminCancelledAt: now.toISOString(),
      ...(bidCount > 0
        ? {
            cancellationPenalty: {
              appliedAt: now.toISOString(),
              adminId: req.user?.id ?? null,
              reason: parsedBody.data.reason ?? null,
              bidCount,
            },
          }
        : {}),
    };

    const updated = await prisma.auction.update({
      where: { id: parsedId.data.id },
      data: {
        status: "cancelled",
        rejection_reason: parsedBody.data.reason,
        end_time: new Date(),
        metadata: {
          ...cancellationMeta,
        },
      } as any,
      include: {
        seller: { select: { id: true, email: true, name: true } },
        _count: { select: { bids: true } },
      },
    });
    res.json({ status: "ok", message: "Auction cancelled", data: { auction: toAuctionSummary(updated) } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "auction.cancelled",
      entityType: "auction",
      entityId: updated.id,
      metadata: { reason: parsedBody.data.reason },
    });
    try {
      if (updated.sellerId) {
        await notifyUser(
          updated.sellerId,
          notification_type.new_message,
          `Your auction was cancelled: ${updated.title}. Reason: ${parsedBody.data.reason}`,
          updated.id,
        );
      }
      const bidders = await prisma.bid.findMany({
        where: { auctionId: updated.id },
        select: { bidderId: true },
        distinct: ["bidderId"],
      });
      const bidderIds = bidders.map((b) => b.bidderId).filter(Boolean);
      if (bidderIds.length > 0) {
        await createNotifications(
          bidderIds.map((bidderId) => ({
            recipientId: bidderId,
            type: notification_type.new_message,
            message: `Auction cancelled: ${updated.title}. Reason: ${parsedBody.data.reason}`,
            auctionId: updated.id,
          })),
        );
      }
      await notifyAdmins(`Auction cancelled: ${updated.title}`, updated.id, actor.actorEmail ?? actor.actorId ?? null);
    } catch (notifyError) {
      logger.warn("Failed to notify about auction cancellation", { auctionId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Cancel auction failed", error, { route: "/api/v1/admin/auctions/:id/cancel" });
    res.status(500).json({ status: "error", message: "Failed to cancel auction" });
  }
}

export async function listBidsForAuction(req: Request, res: Response): Promise<void> {
  const parsedId = auctionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedId.error.flatten() });
    return;
  }
  try {
    const bids = await prisma.bid.findMany({
      where: { auctionId: parsedId.data.id },
      orderBy: { placedAt: "desc" },
      include: { bidder: { select: { id: true, email: true, name: true } } },
    });
    res.json({
      status: "ok",
      data: {
        bids: bids.map((b) => ({
          id: b.id,
          amount: b.amount,
          isProxyBid: b.isProxyBid ?? false,
          isWinningBid: b.is_winning_bid ?? false,
          placedAt: b.placedAt,
          bidder: {
            id: b.bidderId,
            email: b.bidder?.email,
            name: b.bidder?.name,
          },
        })),
      },
    });
  } catch (error) {
    logger.error("List bids for auction failed", error, { route: "/api/v1/admin/auctions/:id/bids" });
    res.status(500).json({ status: "error", message: "Failed to list bids" });
  }
}

export async function overrideReserveDecision(req: Request, res: Response): Promise<void> {
  const parsedParams = auctionIdSchema.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedParams.error.flatten() });
    return;
  }

  const parsedBody = overrideReserveSchema.safeParse(req.body ?? {});
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsedBody.error.flatten() });
    return;
  }

  try {
    const auction = await prisma.auction.findUnique({
      where: { id: parsedParams.data.id },
      include: { seller: { select: { id: true, email: true, name: true } }, _count: { select: { bids: true } } },
    });
    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    if (auction.status !== "reserve_not_met") {
      res.status(400).json({ status: "error", message: "Only reserve_not_met auctions can be overridden" });
      return;
    }

    const decisionHours = await getReserveDecisionHours();
    const cutoff = Date.now() - decisionHours * 60 * 60 * 1000;
    if (auction.end_time.getTime() > cutoff) {
      res.status(400).json({ status: "error", message: `Reserve decision window (${decisionHours}h) has not elapsed yet` });
      return;
    }

    let winnerId = auction.winnerId;
    let winningBid = auction.winning_bid ?? null;
    if (!winnerId) {
      const topBid = await prisma.bid.findFirst({
        where: { auctionId: auction.id },
        orderBy: [{ amount: "desc" }, { placedAt: "desc" }],
      });
      if (!topBid) {
        res.status(400).json({ status: "error", message: "No bids available to override reserve" });
        return;
      }
      winnerId = topBid.bidderId;
      winningBid = topBid.amount;
    }

    const meta = (auction.metadata ?? {}) as Record<string, unknown>;
    meta.reserveOverrideAt = new Date().toISOString();
    meta.reserveOverrideReason = parsedBody.data.reason ?? null;
    meta.reserveOverrideBy = req.user?.id ?? null;

    const updated = await prisma.auction.update({
      where: { id: auction.id },
      data: {
        status: "awaiting_payment",
        winnerId,
        winning_bid: winningBid ?? undefined,
        metadata: meta as any,
      } as any,
      include: { seller: { select: { id: true, email: true, name: true } }, _count: { select: { bids: true } } },
    });

    res.json({ status: "ok", data: { auction: toAuctionSummary(updated) } });

    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "auction.reserve_override",
      entityType: "auction",
      entityId: updated.id,
      metadata: { reason: parsedBody.data.reason ?? null },
    });
    try {
      if (updated.sellerId) {
        await notifyUser(
          updated.sellerId,
          notification_type.new_message,
          `Reserve overridden by admin: ${updated.title}. Auction moved to awaiting payment.`,
          updated.id,
        );
      }
      if (winnerId) {
        await notifyUser(
          winnerId,
          notification_type.payment_due,
          `Payment due for auction: ${updated.title}`,
          updated.id,
        );
      }
      await notifyAdmins(`Reserve overridden: ${updated.title}`, updated.id, actor.actorEmail ?? actor.actorId ?? null);
    } catch (notifyError) {
      logger.warn("Failed to notify about reserve override", { auctionId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Override reserve decision failed", error, { route: "/api/v1/admin/auctions/:id/override-reserve" });
    res.status(500).json({ status: "error", message: "Failed to override reserve decision" });
  }
}

export async function exportAuctionsCsv(req: Request, res: Response): Promise<void> {
  const parsed = exportSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const { status, q, limit } = parsed.data;

  try {
    const where: any = {};
    if (status && status !== "all") where.status = status;
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { id: { equals: q } },
      ];
    }

    const items = await prisma.auction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { seller: { select: { id: true, email: true, name: true } }, _count: { select: { bids: true } } },
    });

    const rows = [
      [
        "id",
        "title",
        "status",
        "sellerId",
        "sellerEmail",
        "category",
        "currentPrice",
        "reservePrice",
        "buyItNowPrice",
        "bidCount",
        "endTime",
        "createdAt",
        "flagged",
        "freezeBidding",
      ],
      ...items.map((auction) => {
        const meta = (auction.metadata ?? {}) as Record<string, unknown>;
        return [
          auction.id,
          auction.title,
          auction.status ?? "",
          auction.sellerId,
          auction.seller?.email ?? "",
          auction.category,
          auction.currentPrice,
          auction.reservePrice ?? "",
          auction.buyItNowPrice ?? "",
          auction._count?.bids ?? 0,
          auction.end_time?.toISOString?.() ?? "",
          auction.createdAt?.toISOString?.() ?? "",
          Boolean(meta.adminFlagged),
          Boolean(meta.adminFreezeBidding),
        ];
      }),
    ];

    const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\n");
    const filename = `auctions-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (error) {
    logger.error("Export auctions CSV failed", error, { route: "/api/v1/admin/auctions/export" });
    res.status(500).json({ status: "error", message: "Failed to export auctions" });
  }
}
