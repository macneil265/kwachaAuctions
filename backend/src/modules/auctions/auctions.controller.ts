import { auction_category, auction_status } from "@prisma/client";
import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

const createAuctionSchema = z.object({
  title: z.string().min(3).max(160),
  description: z.string().min(10).max(10000),
  category: z.nativeEnum(auction_category),
  images: z.array(z.string().url()).max(15).optional().default([]),
  startingPrice: z.number().int().positive(),
  reservePrice: z.number().int().positive().optional(),
  buyItNowPrice: z.number().int().positive().optional(),
  minBidIncrement: z.number().int().positive().optional().default(500),
  endTime: z.string().datetime(),
});

const listAuctionsQuerySchema = z.object({
  status: z.nativeEnum(auction_status).optional(),
  category: z.nativeEnum(auction_category).optional(),
  sellerId: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
});

const auctionIdSchema = z.object({
  id: z.string().uuid(),
});

function toAuctionResponse(auction: {
  id: string;
  sellerId: string;
  title: string;
  description: string;
  category: auction_category;
  images: string[];
  startingPrice: number;
  currentPrice: number;
  reservePrice: number | null;
  buyItNowPrice: number | null;
  min_bid_increment: number | null;
  status: auction_status | null;
  start_time: Date | null;
  end_time: Date;
  createdAt: Date | null;
  updatedAt: Date | null;
  seller?: { id: string; name: string; email: string };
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
        status: auction_status.pending_review,
      },
      include: {
        seller: {
          select: { id: true, name: true, email: true },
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
            select: { id: true, name: true, email: true },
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
          select: { id: true, name: true, email: true },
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
