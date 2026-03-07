import { auction_status } from "@prisma/client";
import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

const auctionIdSchema = z.object({
  id: z.string().uuid(),
});

const rejectSchema = z.object({
  reason: z.string().min(5).max(500),
});

function toAuctionSummary(auction: {
  id: string;
  sellerId: string;
  title: string;
  status: auction_status | null;
  rejection_reason: string | null;
  createdAt: Date | null;
  seller?: { id: string; name: string; email: string };
}) {
  return {
    id: auction.id,
    sellerId: auction.sellerId,
    title: auction.title,
    status: auction.status,
    rejectionReason: auction.rejection_reason,
    createdAt: auction.createdAt,
    seller: auction.seller,
  };
}

export async function listPendingAuctions(_req: Request, res: Response): Promise<void> {
  try {
    const items = await prisma.auction.findMany({
      where: { status: auction_status.pending_review },
      orderBy: { createdAt: "asc" },
      include: {
        seller: {
          select: { id: true, name: true, email: true },
        },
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

    if (existing.status !== auction_status.pending_review) {
      res.status(400).json({ status: "error", message: "Only pending_review auctions can be approved" });
      return;
    }

    const updated = await prisma.auction.update({
      where: { id: parsed.data.id },
      data: {
        status: auction_status.active,
        start_time: existing.start_time ?? new Date(),
        rejection_reason: null,
      },
      include: {
        seller: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    res.json({
      status: "ok",
      message: "Auction approved and activated",
      data: { auction: toAuctionSummary(updated) },
    });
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

    if (existing.status !== auction_status.pending_review) {
      res.status(400).json({ status: "error", message: "Only pending_review auctions can be rejected" });
      return;
    }

    const updated = await prisma.auction.update({
      where: { id: parsedId.data.id },
      data: {
        status: auction_status.rejected,
        rejection_reason: parsedBody.data.reason,
      },
      include: {
        seller: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    res.json({
      status: "ok",
      message: "Auction rejected",
      data: { auction: toAuctionSummary(updated) },
    });
  } catch (error) {
    logger.error("Reject auction failed", error, { route: "/api/v1/admin/auctions/:id/reject" });
    res.status(500).json({ status: "error", message: "Failed to reject auction" });
  }
}
