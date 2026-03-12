import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

const activityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(40),
});

type ActivityEvent = {
  id: string;
  type: "bid" | "listing" | "payment" | "dispute" | "user" | "notification";
  message: string;
  timestamp: string;
  actor?: string | null;
  auctionId?: string | null;
  amount?: number | null;
  currency?: string | null;
};

function toIso(value: Date | null | undefined): string | null {
  if (!value) return null;
  return value.toISOString();
}

export async function listAdminActivity(req: Request, res: Response): Promise<void> {
  const parsed = activityQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const limit = parsed.data.limit;
  const take = Math.max(5, Math.ceil(limit / 4));

  try {
    const [bids, auctions, users, disputes, transactions] = await prisma.$transaction([
      prisma.bid.findMany({
        take,
        orderBy: { placedAt: "desc" },
        include: {
          auction: { select: { id: true, title: true } },
          bidder: { select: { id: true, email: true, name: true } },
        },
      }),
      prisma.auction.findMany({
        take,
        orderBy: { createdAt: "desc" },
        select: { id: true, title: true, status: true, createdAt: true },
      }),
      prisma.user.findMany({
        take,
        orderBy: { createdAt: "desc" },
        select: { id: true, email: true, name: true, createdAt: true },
      }),
      prisma.disputes.findMany({
        take,
        orderBy: { created_at: "desc" },
        select: { id: true, reason: true, created_at: true, auction_id: true, raised_by_role: true },
      }),
      prisma.transaction.findMany({
        take,
        orderBy: { createdAt: "desc" },
        select: { id: true, type: true, status: true, grossAmount: true, createdAt: true, auctionId: true },
      }),
    ]);

    const events: ActivityEvent[] = [];

    for (const bid of bids) {
      const ts = toIso(bid.placedAt);
      if (!ts) continue;
      const actor = bid.bidder?.name ?? bid.bidder?.email ?? null;
      const auctionTitle = bid.auction?.title ?? "auction";
      events.push({
        id: `bid:${bid.id}`,
        type: "bid",
        message: `Bid placed on ${auctionTitle}`,
        timestamp: ts,
        actor,
        auctionId: bid.auction?.id ?? null,
        amount: bid.amount,
        currency: "MWK",
      });
    }

    for (const auction of auctions) {
      const ts = toIso(auction.createdAt);
      if (!ts) continue;
      events.push({
        id: `listing:${auction.id}`,
        type: "listing",
        message: `Listing created: ${auction.title}`,
        timestamp: ts,
        auctionId: auction.id,
      });
    }

    for (const user of users) {
      const ts = toIso(user.createdAt);
      if (!ts) continue;
      events.push({
        id: `user:${user.id}`,
        type: "user",
        message: `New user: ${user.name ?? user.email ?? "unknown"}`,
        timestamp: ts,
        actor: user.email ?? null,
      });
    }

    for (const dispute of disputes) {
      const ts = toIso(dispute.created_at);
      if (!ts) continue;
      events.push({
        id: `dispute:${dispute.id}`,
        type: "dispute",
        message: `Dispute opened: ${dispute.reason}`,
        timestamp: ts,
        actor: dispute.raised_by_role,
        auctionId: dispute.auction_id,
      });
    }

    for (const txn of transactions) {
      const ts = toIso(txn.createdAt);
      if (!ts) continue;
      events.push({
        id: `payment:${txn.id}`,
        type: "payment",
        message: `Payment ${txn.status ?? "pending"} (${txn.type})`,
        timestamp: ts,
        amount: txn.grossAmount,
        currency: "MWK",
        auctionId: txn.auctionId ?? null,
      });
    }

    events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    res.json({
      status: "ok",
      data: {
        events: events.slice(0, limit),
      },
    });
  } catch (error) {
    logger.error("Admin activity feed failed", error, { route: "/api/v1/admin/activity" });
    res.status(500).json({ status: "error", message: "Failed to load activity feed" });
  }
}
