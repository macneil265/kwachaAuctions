import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { getAuctionRoom, getIO } from "../../core/config/socket";

const AUCTION_CATEGORIES = ["physical_goods", "digital_assets", "real_estate", "vehicles", "art_collectibles", "general"] as const;
const AUCTION_STATUSES = [
  "draft",
  "pending_review",
  "rejected",
  "scheduled",
  "active",
  "ended",
  "reserve_not_met",
  "awaiting_payment",
  "escrow_held",
  "arranging_handover",
  "completed",
  "cancelled",
] as const;

type AuctionCategory = (typeof AUCTION_CATEGORIES)[number];
type AuctionStatus = (typeof AUCTION_STATUSES)[number];

const createAuctionSchema = z.object({
  title: z.string().min(3).max(160),
  description: z.string().min(10).max(10000),
  category: z.enum(AUCTION_CATEGORIES),
  images: z.array(z.string().url()).max(15).optional().default([]),
  startingPrice: z.number().int().positive(),
  reservePrice: z.number().int().positive().optional(),
  buyItNowPrice: z.number().int().positive().optional(),
  minBidIncrement: z.number().int().positive().optional().default(500),
  endTime: z.string().datetime(),
});

const listAuctionsQuerySchema = z.object({
  status: z.enum(AUCTION_STATUSES).optional(),
  category: z.enum(AUCTION_CATEGORIES).optional(),
  sellerId: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
});

const auctionIdSchema = z.object({
  id: z.string().uuid(),
});

const placeBidSchema = z.object({
  amount: z.number().int().positive(),
});

function toAuctionResponse(auction: {
  id: string;
  sellerId: string;
  title: string;
  description: string;
  category: AuctionCategory;
  images: string[];
  startingPrice: number;
  currentPrice: number;
  reservePrice: number | null;
  buyItNowPrice: number | null;
  min_bid_increment: number | null;
  status: AuctionStatus | null;
  start_time: Date | null;
  end_time: Date;
  createdAt: Date | null;
  updatedAt: Date | null;
  seller?: { id: string; email: string };
}) {
  return {
    id: auction.id,
    sellerId: auction.sellerId,
    title: auction.title,
    description: auction.description,
    category: auction.category,
    images: auction.images,
    startingPrice: auction.startingPrice,
    currentPrice: auction.currentPrice,
    reservePrice: auction.reservePrice,
    buyItNowPrice: auction.buyItNowPrice,
    minBidIncrement: auction.min_bid_increment,
    status: auction.status,
    startTime: auction.start_time,
    endTime: auction.end_time,
    createdAt: auction.createdAt,
    updatedAt: auction.updatedAt,
    seller: auction.seller,
  };
}

function toBidResponse(bid: {
  id: string;
  auctionId: string;
  bidderId: string;
  amount: number;
  isProxyBid: boolean | null;
  maxProxyAmount: number | null;
  is_winning_bid: boolean | null;
  placedAt: Date | null;
}) {
  return {
    id: bid.id,
    auctionId: bid.auctionId,
    bidderId: bid.bidderId,
    amount: bid.amount,
    isProxyBid: Boolean(bid.isProxyBid),
    maxProxyAmount: bid.maxProxyAmount,
    isWinningBid: Boolean(bid.is_winning_bid),
    placedAt: bid.placedAt,
  };
}

export async function createAuction(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = createAuctionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;
  const endTime = new Date(data.endTime);
  if (endTime.getTime() <= Date.now()) {
    res.status(400).json({ status: "error", message: "endTime must be in the future" });
    return;
  }

  if (data.buyItNowPrice !== undefined && data.buyItNowPrice < data.startingPrice) {
    res.status(400).json({ status: "error", message: "buyItNowPrice must be greater than or equal to startingPrice" });
    return;
  }

  try {
    const auction = await prisma.auction.create({
      data: {
        sellerId: req.user.id,
        title: data.title,
        description: data.description,
        category: data.category,
        images: data.images,
        startingPrice: data.startingPrice,
        currentPrice: data.startingPrice,
        reservePrice: data.reservePrice,
        buyItNowPrice: data.buyItNowPrice,
        min_bid_increment: data.minBidIncrement,
        end_time: endTime,
        original_end_time: endTime,
        status: "pending_review",
      } as any,
      include: {
        seller: {
          select: { id: true, email: true },
        },
      },
    });

    res.status(201).json({
      status: "ok",
      message: "Auction created and pending review",
      data: { auction: toAuctionResponse(auction) },
    });
  } catch (error) {
    logger.error("Create auction failed", error, { route: "/api/v1/auctions" });
    res.status(500).json({ status: "error", message: "Failed to create auction" });
  }
}

export async function listAuctions(req: Request, res: Response): Promise<void> {
  const parsed = listAuctionsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query params", issues: parsed.error.flatten() });
    return;
  }

  const { status, category, sellerId, page, limit } = parsed.data;
  const skip = (page - 1) * limit;

  try {
    const where = {
      ...(status ? { status } : {}),
      ...(category ? { category } : {}),
      ...(sellerId ? { sellerId } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.auction.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          seller: {
            select: { id: true, email: true },
          },
        },
      }),
      prisma.auction.count({ where }),
    ]);

    res.json({
      status: "ok",
      data: {
        items: items.map(toAuctionResponse),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    logger.error("List auctions failed", error, { route: "/api/v1/auctions" });
    res.status(500).json({ status: "error", message: "Failed to list auctions" });
  }
}

export async function getAuctionById(req: Request, res: Response): Promise<void> {
  const parsed = auctionIdSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsed.error.flatten() });
    return;
  }

  try {
    const auction = await prisma.auction.findUnique({
      where: { id: parsed.data.id },
      include: {
        seller: {
          select: { id: true, email: true },
        },
      },
    });

    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    res.json({
      status: "ok",
      data: { auction: toAuctionResponse(auction) },
    });
  } catch (error) {
    logger.error("Get auction failed", error, { route: "/api/v1/auctions/:id" });
    res.status(500).json({ status: "error", message: "Failed to get auction" });
  }
}

export async function placeBid(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsedId = auctionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedId.error.flatten() });
    return;
  }

  const parsedBody = placeBidSchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsedBody.error.flatten() });
    return;
  }

  const auctionId = parsedId.data.id;
  const bidderId = req.user.id;
  const amount = parsedBody.data.amount;

  try {
    let lastConflict = false;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const result = await prisma.$transaction(async (tx) => {
        const auction = await tx.auction.findUnique({
          where: { id: auctionId },
          include: {
            seller: { select: { id: true, email: true } },
          },
        });

        if (!auction) {
          return { kind: "not_found" as const };
        }

        if (auction.sellerId === bidderId) {
          return { kind: "seller_bid_blocked" as const };
        }

        if (auction.status !== "active") {
          return { kind: "not_active" as const };
        }

        if (auction.end_time.getTime() <= Date.now()) {
          return { kind: "ended" as const };
        }

        const minIncrement = auction.min_bid_increment ?? 500;
        const minimumAllowedBid = auction.currentPrice + minIncrement;

        if (amount < minimumAllowedBid) {
          return { kind: "amount_too_low" as const, minimumAllowedBid };
        }

        const updateAuction = await tx.auction.updateMany({
          where: {
            id: auction.id,
            currentPrice: auction.currentPrice,
            status: "active",
          },
          data: {
            currentPrice: amount,
            winning_bid: amount,
            winnerId: bidderId,
          } as any,
        });

        if (updateAuction.count === 0) {
          return { kind: "conflict" as const };
        }

        await tx.bid.updateMany({
          where: { auctionId: auction.id, is_winning_bid: true },
          data: { is_winning_bid: false } as any,
        });

        const bid = await tx.bid.create({
          data: {
            auctionId: auction.id,
            bidderId,
            amount,
            is_winning_bid: true,
          } as any,
        });

        const updatedAuction = await tx.auction.findUnique({
          where: { id: auction.id },
          include: {
            seller: { select: { id: true, email: true } },
          },
        });

        return { kind: "ok" as const, bid, auction: updatedAuction! };
      });

      if (result.kind === "conflict") {
        lastConflict = true;
        continue;
      }

      if (result.kind === "not_found") {
        res.status(404).json({ status: "error", message: "Auction not found" });
        return;
      }

      if (result.kind === "seller_bid_blocked") {
        res.status(403).json({ status: "error", message: "Sellers cannot bid on their own auctions" });
        return;
      }

      if (result.kind === "not_active") {
        res.status(400).json({ status: "error", message: "Only active auctions can receive bids" });
        return;
      }

      if (result.kind === "ended") {
        res.status(400).json({ status: "error", message: "Auction has already ended" });
        return;
      }

      if (result.kind === "amount_too_low") {
        res.status(400).json({
          status: "error",
          message: "Bid amount is too low",
          data: { minimumAllowedBid: result.minimumAllowedBid },
        });
        return;
      }

      const bidPayload = {
        bid: toBidResponse(result.bid),
        auction: toAuctionResponse(result.auction),
      };
      try {
        const room = getAuctionRoom(auctionId);
        getIO().to(room).emit("bid:placed", bidPayload);
      } catch (socketError) {
        logger.warn("Socket emit failed for bid:placed", { auctionId, error: socketError });
      }

      res.status(201).json({
        status: "ok",
        message: "Bid placed successfully",
        data: bidPayload,
      });

      return;
    }

    if (lastConflict) {
      res.status(409).json({
        status: "error",
        message: "Auction price changed while placing bid. Refresh and try again.",
      });
      return;
    }

    res.status(500).json({ status: "error", message: "Failed to place bid" });
  } catch (error) {
    logger.error("Place bid failed", error, { route: "/api/v1/auctions/:id/bids" });
    res.status(500).json({ status: "error", message: "Failed to place bid" });
  }
}
