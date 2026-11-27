import { createHash } from "node:crypto";
import { Request, Response } from "express";
import { z } from "zod";
import { env } from "../../core/config/env";
import { logger } from "../../core/config/logger";
import { notification_type, Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma";
import { claimBidDeduplication, consumeBidRateLimit, getRedis, isRedisConfigured } from "../../core/config/redis";
import { getAuctionRoom, getIO } from "../../core/config/socket";
import { emitAdminActivity } from "../notifications/admin-activity.service";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";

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

function getAllowedImageHosts(): Set<string> {
  const hosts = new Set<string>();
  if (env.CLOUDINARY_CLOUD_NAME) {
    hosts.add("res.cloudinary.com");
  }
  return hosts;
}

function hasAllowedImageHost(url: string): boolean {
  try {
    const parsed = new URL(url);
    return getAllowedImageHosts().has(parsed.hostname);
  } catch {
    return false;
  }
}

function buildBidderAlias(auctionId: string, bidderId: string): string {
  const digest = createHash("sha256").update(`${auctionId}:${bidderId}`).digest("hex").slice(0, 6).toUpperCase();
  return `Bidder-${digest}`;
}

const createAuctionSchema = z.object({
  title: z.string().min(3).max(160),
  description: z.string().min(10).max(10000),
  category: z.enum(AUCTION_CATEGORIES),
  images: z.array(z.string().url().refine(hasAllowedImageHost, "Image host is not allowed")).max(15).optional().default([]),
  startingPrice: z.number().int().positive(),
  reservePrice: z.number().int().positive().optional(),
  buyItNowPrice: z.number().int().positive().optional(),
  minBidIncrement: z.number().int().positive().optional().default(500),
  endTime: z.string().datetime(),
});

const parseBooleanFlag = (value: unknown) => {
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
  }
  if (typeof value === "boolean") {
    return value;
  }
  return undefined;
};

const listAuctionsQuerySchema = z
  .object({
    status: z.enum(AUCTION_STATUSES).optional(),
    category: z.enum(AUCTION_CATEGORIES).optional(),
    sellerId: z.string().uuid().optional(),
    page: z.coerce.number().int().positive().optional().default(1),
    limit: z.coerce.number().int().positive().max(100).optional().default(20),
    priceMin: z.coerce.number().int().min(0).optional(),
    priceMax: z.coerce.number().int().min(0).optional(),
    location: z.string().trim().optional(),
    endingSoon: z.preprocess(parseBooleanFlag, z.boolean()).optional(),
    newlyListed: z.preprocess(parseBooleanFlag, z.boolean()).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.priceMin !== undefined && data.priceMax !== undefined && data.priceMax < data.priceMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "priceMax must be greater than or equal to priceMin",
        path: ["priceMax"],
      });
    }
  });

const auctionIdSchema = z.object({
  id: z.string().uuid(),
});

const imageListSchema = z.array(z.string().url().refine(hasAllowedImageHost, "Image host is not allowed")).max(15);

const updateAuctionSchema = z.object({
  title: z.string().min(3).max(160).optional(),
  description: z.string().min(10).max(10000).optional(),
  category: z.enum(AUCTION_CATEGORIES).optional(),
  images: imageListSchema.optional(),
  startingPrice: z.number().int().positive().optional(),
  reservePrice: z.number().int().positive().optional(),
  buyItNowPrice: z.number().int().positive().optional(),
  minBidIncrement: z.number().int().positive().optional(),
  endTime: z.string().datetime().optional(),
});

const relistAuctionSchema = z.object({
  title: z.string().min(3).max(160).optional(),
  description: z.string().min(10).max(10000).optional(),
  category: z.enum(AUCTION_CATEGORIES).optional(),
  images: imageListSchema.optional(),
  startingPrice: z.number().int().positive().optional(),
  reservePrice: z.number().int().positive().optional(),
  buyItNowPrice: z.number().int().positive().optional(),
  minBidIncrement: z.number().int().positive().optional(),
  endTime: z.string().datetime().optional(),
});

const reserveDecisionSchema = z.object({
  decision: z.enum(["accept", "relist", "cancel"]),
  reason: z.string().min(5).optional(),
});

const placeBidSchema = z.object({
  amount: z.number().int().positive(),
  maxAmount: z.number().int().positive().optional(),
});
const listBidsQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
});
const BID_RATE_LIMIT_PER_MINUTE = 5;
const BID_RATE_LIMIT_WINDOW_SECONDS = 60;
const BID_DEDUPE_TTL_SECONDS = 10;
const SNIPE_EXTENSION_WINDOW_MS = 5 * 60 * 1000;
const SNIPE_EXTENSION_MS = 5 * 60 * 1000;
const AUCTION_CACHE_TTL_SECONDS = 15;

function buildAuctionCacheKey(parsed: z.infer<typeof listAuctionsQuerySchema>): string {
  const normalized: Array<[string, string]> = Object.entries(parsed)
    .map(([key, value]) => [key, typeof value === "boolean" ? String(value) : String(value ?? "")] as [string, string])
    .sort(([a], [b]) => a.localeCompare(b));
  const hashed = normalized.map(([key, value]) => `${key}=${value}`).join("&");
  return `auctions:list:${createdHash(hashed)}`;
}

function createdHash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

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
  winnerId: string | null;
  winning_bid: number | null;
  start_time: Date | null;
  end_time: Date;
  createdAt: Date | null;
  updatedAt: Date | null;
  seller?: { id: string; name: string | null; seller_profile?: { location: string | null } | null };
  _count?: { bids?: number };
  metadata?: Prisma.JsonValue | null;
}) {
  const bidCount = auction._count?.bids ?? 0;
  const finalPrice = auction.winning_bid ?? auction.currentPrice;
  const location = auction.seller?.seller_profile?.location ?? null;
  const reserveMet = auction.reservePrice ? auction.currentPrice >= auction.reservePrice : true;
  const metadataRecord =
    typeof auction.metadata === "object" && auction.metadata !== null && !Array.isArray(auction.metadata)
      ? (auction.metadata as Record<string, unknown>)
      : null;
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
    bidCount,
    finalPrice,
    hasWinner: Boolean(auction.winnerId),
    startTime: auction.start_time,
    endTime: auction.end_time,
    createdAt: auction.createdAt,
    updatedAt: auction.updatedAt,
    seller: auction.seller,
    location,
    reserveMet,
    systemAuction: Boolean(metadataRecord && metadataRecord["systemAuction"]),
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
    bidderAlias: buildBidderAlias(bid.auctionId, bid.bidderId),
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
          select: {
            id: true,
            name: true,
            seller_profile: {
              select: { location: true },
            },
          },
        },
        _count: {
          select: { bids: true },
        },
      },
    });

    res.status(201).json({
      status: "ok",
      message: "Auction created and pending review",
      data: { auction: toAuctionResponse(auction) },
    });

    try {
      const adminIds = await listAdminRecipientIds();
      const created = await createNotifications(
        adminIds.map((adminId) => ({
          recipientId: adminId,
          type: notification_type.new_message,
          message: `New listing pending review: ${auction.title}`,
          auctionId: auction.id,
        })),
      );
      emitAdminNotifications(created);
      const actorLabel = typeof req.user?.name === "string" ? req.user.name : typeof req.user?.email === "string" ? req.user.email : null;
      emitAdminActivity({
        id: `listing:${auction.id}`,
        type: "listing",
        message: `New listing pending review: ${auction.title}`,
        timestamp: new Date().toISOString(),
        actor: actorLabel,
        auctionId: auction.id,
      });
    } catch (notifyError) {
      logger.warn("Failed to notify admins about new listing", { auctionId: auction.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Create auction failed", error, { route: "/api/v1/auctions" });
    res.status(500).json({ status: "error", message: "Failed to create auction" });
  }
}

function isAdminUser(req: Request): boolean {
  return Array.isArray(req.user?.roles) && req.user.roles.includes("admin");
}

function buildAuctionUpdatePayload(data: z.infer<typeof updateAuctionSchema>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (data.title) payload.title = data.title;
  if (data.description) payload.description = data.description;
  if (data.category) payload.category = data.category;
  if (data.images) payload.images = data.images;
  if (data.startingPrice !== undefined) {
    payload.startingPrice = data.startingPrice;
    payload.currentPrice = data.startingPrice;
  }
  if (data.reservePrice !== undefined) payload.reservePrice = data.reservePrice;
  if (data.buyItNowPrice !== undefined) payload.buyItNowPrice = data.buyItNowPrice;
  if (data.minBidIncrement !== undefined) payload.min_bid_increment = data.minBidIncrement;
  if (data.endTime) {
    const parsedEnd = new Date(data.endTime);
    payload.end_time = parsedEnd;
    payload.original_end_time = parsedEnd;
  }
  return payload;
}

function normalizeMetadata(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

const editableStatuses = new Set<AuctionStatus>(["draft", "pending_review", "rejected"]);
const submissionStatuses = new Set<AuctionStatus>(["draft", "rejected"]);
const relistableStatuses = new Set<AuctionStatus>(["ended", "reserve_not_met", "cancelled"]);

export async function updateAuction(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsedId = auctionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedId.error.flatten() });
    return;
  }

  const parsedBody = updateAuctionSchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsedBody.error.flatten() });
    return;
  }

  try {
    const auction = await prisma.auction.findUnique({ where: { id: parsedId.data.id }, select: { id: true, sellerId: true, status: true } });
    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    const isAdmin = isAdminUser(req);
    if (!isAdmin && auction.sellerId !== req.user.id) {
      res.status(403).json({ status: "error", message: "Not authorized" });
      return;
    }

    if (!isAdmin && !editableStatuses.has(auction.status as AuctionStatus)) {
      res.status(400).json({ status: "error", message: "Listing cannot be edited in its current state" });
      return;
    }

    const payload = buildAuctionUpdatePayload(parsedBody.data);
    if (Object.keys(payload).length === 0) {
      res.status(400).json({ status: "error", message: "No changes were provided" });
      return;
    }

    const updated = await prisma.auction.update({
      where: { id: auction.id },
      data: payload as any,
      include: {
        seller: { select: { id: true, name: true } },
        _count: { select: { bids: true } },
      },
    });

    res.json({ status: "ok", data: { auction: toAuctionResponse(updated) } });
  } catch (error) {
    logger.error("Update auction failed", error, { route: "/api/v1/auctions/:id" });
    res.status(500).json({ status: "error", message: "Failed to update auction" });
  }
}

export async function deleteAuction(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsedId = auctionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedId.error.flatten() });
    return;
  }

  try {
    const auction = await prisma.auction.findUnique({ where: { id: parsedId.data.id }, select: { id: true, sellerId: true, status: true } });
    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    const isAdmin = isAdminUser(req);
    if (!isAdmin && auction.sellerId !== req.user.id) {
      res.status(403).json({ status: "error", message: "Not authorized" });
      return;
    }

    if (!isAdmin && auction.status !== "draft" && auction.status !== "rejected") {
      res.status(400).json({ status: "error", message: "Only draft or rejected listings can be deleted" });
      return;
    }

    await prisma.auction.delete({ where: { id: parsedId.data.id } });
    res.status(204).end();
  } catch (error) {
    logger.error("Delete auction failed", error, { route: "/api/v1/auctions/:id" });
    res.status(500).json({ status: "error", message: "Failed to delete auction" });
  }
}

export async function submitAuctionDraft(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsedId = auctionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedId.error.flatten() });
    return;
  }

  try {
    const auction = await prisma.auction.findUnique({ where: { id: parsedId.data.id }, select: { id: true, sellerId: true, status: true } });
    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    const isAdmin = isAdminUser(req);
    if (!isAdmin && auction.sellerId !== req.user.id) {
      res.status(403).json({ status: "error", message: "Not authorized" });
      return;
    }

    if (!submissionStatuses.has(auction.status as AuctionStatus)) {
      res.status(400).json({ status: "error", message: "Only drafts or rejected listings can be submitted" });
      return;
    }

    const updated = await prisma.auction.update({
      where: { id: auction.id },
      data: {
        status: "pending_review",
        rejection_reason: null,
      },
      include: {
        seller: { select: { id: true, name: true } },
        _count: { select: { bids: true } },
      },
    });

    res.json({ status: "ok", data: { auction: toAuctionResponse(updated) } });
  } catch (error) {
    logger.error("Submit auction failed", error, { route: "/api/v1/auctions/:id/submit" });
    res.status(500).json({ status: "error", message: "Failed to submit listing" });
  }
}

export async function relistAuction(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsedId = auctionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedId.error.flatten() });
    return;
  }

  const parsedBody = relistAuctionSchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsedBody.error.flatten() });
    return;
  }

  try {
    const auction = await prisma.auction.findUnique({ where: { id: parsedId.data.id } });
    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    if (!isAdminUser(req) && auction.sellerId !== req.user.id) {
      res.status(403).json({ status: "error", message: "Not authorized" });
      return;
    }

    if (!relistableStatuses.has(auction.status as AuctionStatus)) {
      res.status(400).json({ status: "error", message: "Only ended, reserve-not-met, or cancelled auctions can be relisted" });
      return;
    }

    const now = new Date();
    let newEnd = parsedBody.data.endTime ? new Date(parsedBody.data.endTime) : new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    if (newEnd.getTime() <= now.getTime()) {
      res.status(400).json({ status: "error", message: "endTime must be in the future" });
      return;
    }

    const metadataBase = normalizeMetadata(auction.metadata);
    const relisted = await prisma.auction.create({
      data: {
        sellerId: req.user.id,
        title: parsedBody.data.title ?? auction.title,
        description: parsedBody.data.description ?? auction.description,
        category: parsedBody.data.category ?? auction.category,
        images: parsedBody.data.images ?? auction.images,
        startingPrice: parsedBody.data.startingPrice ?? auction.startingPrice,
        currentPrice: parsedBody.data.startingPrice ?? auction.startingPrice,
        reservePrice: parsedBody.data.reservePrice ?? auction.reservePrice,
        buyItNowPrice: parsedBody.data.buyItNowPrice ?? auction.buyItNowPrice,
        min_bid_increment: parsedBody.data.minBidIncrement ?? auction.min_bid_increment,
        end_time: newEnd,
        original_end_time: newEnd,
        status: "draft",
        metadata: {
          ...metadataBase,
          relistedFrom: auction.id,
          relistedAt: now.toISOString(),
        },
      },
      include: {
        seller: { select: { id: true, name: true } },
        _count: { select: { bids: true } },
      },
    });

    res.status(201).json({ status: "ok", data: { auction: toAuctionResponse(relisted) } });
  } catch (error) {
    logger.error("Relist auction failed", error, { route: "/api/v1/auctions/:id/relist" });
    res.status(500).json({ status: "error", message: "Failed to relist auction" });
  }
}

export async function decideReserve(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsedId = auctionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedId.error.flatten() });
    return;
  }

  const parsedBody = reserveDecisionSchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsedBody.error.flatten() });
    return;
  }

  try {
    const auction = await prisma.auction.findUnique({ where: { id: parsedId.data.id } });
    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    if (!isAdminUser(req) && auction.sellerId !== req.user.id) {
      res.status(403).json({ status: "error", message: "Not authorized" });
      return;
    }

    if (auction.status !== "reserve_not_met") {
      res.status(400).json({ status: "error", message: "Reserve decision can only be applied to auctions marked as reserve_not_met" });
      return;
    }

    let nextStatus: AuctionStatus;
    if (parsedBody.data.decision === "accept") {
      nextStatus = "awaiting_payment";
    } else if (parsedBody.data.decision === "relist") {
      nextStatus = "draft";
    } else {
      nextStatus = "cancelled";
    }

    const metadataBase = normalizeMetadata(auction.metadata);
    const updated = await prisma.auction.update({
      where: { id: auction.id },
      data: {
        status: nextStatus,
        metadata: {
          ...metadataBase,
          reserveDecision: {
            decision: parsedBody.data.decision,
            reason: parsedBody.data.reason ?? null,
            actedAt: new Date().toISOString(),
            actedBy: req.user.id,
          },
        },
      },
      include: {
        seller: { select: { id: true, name: true } },
        _count: { select: { bids: true } },
      },
    });

    res.json({ status: "ok", data: { auction: toAuctionResponse(updated) } });
  } catch (error) {
    logger.error("Reserve decision failed", error, { route: "/api/v1/auctions/:id/reserve-decision" });
    res.status(500).json({ status: "error", message: "Failed to apply reserve decision" });
  }
}

export async function listAuctions(req: Request, res: Response): Promise<void> {
  const parsed = listAuctionsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query params", issues: parsed.error.flatten() });
    return;
  }

  const cacheKey = buildAuctionCacheKey(parsed.data);
  const redis = isRedisConfigured() ? getRedis() : null;
  if (redis) {
    try {
      const cached = await redis.get<unknown>(cacheKey);
      if (cached) {
        const data = (typeof cached === "string" ? JSON.parse(cached) : cached) as {
          items: ReturnType<typeof toAuctionResponse>[];
          pagination: { page: number; limit: number; total: number; totalPages: number };
        };
        res.json({ status: "ok", data });
        return;
      }
    } catch (error) {
      logger.warn("Auction cache read failed", { error });
    }
  }

  const { status, category, sellerId, page, limit, priceMin, priceMax, location, endingSoon, newlyListed } = parsed.data;
  const skip = (page - 1) * limit;
  const now = new Date();
  const soonCutoff = new Date(now.getTime() + 60 * 60 * 1000);
  const freshCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  try {
    const where: Record<string, unknown> = {
      ...(status ? { status } : {}),
      ...(category ? { category } : {}),
      ...(sellerId ? { sellerId } : {}),
      ...(priceMin !== undefined || priceMax !== undefined
        ? {
            currentPrice: {
              ...(priceMin !== undefined ? { gte: priceMin } : {}),
              ...(priceMax !== undefined ? { lte: priceMax } : {}),
            },
          }
        : {}),
      ...(location
        ? {
            seller: {
              seller_profile: {
                location: { contains: location, mode: "insensitive" },
              },
            },
          }
        : {}),
    };

    const endTimeFilter: Record<string, Date> = {};
    if (status === "active" || endingSoon) {
      endTimeFilter.gt = now;
    }
    if (endingSoon) {
      endTimeFilter.lt = soonCutoff;
    }
    if (Object.keys(endTimeFilter).length) {
      where.end_time = endTimeFilter;
    }
    if (newlyListed) {
      where.createdAt = { gte: freshCutoff };
    }

    const [items, total] = await Promise.all([
      prisma.auction.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          seller: {
            select: {
              id: true,
              name: true,
              seller_profile: {
                select: { location: true },
              },
            },
          },
          _count: {
            select: { bids: true },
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
    if (redis) {
      try {
        await redis.set(
          cacheKey,
          JSON.stringify({
            items: items.map(toAuctionResponse),
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.ceil(total / limit),
            },
          }),
          { ex: AUCTION_CACHE_TTL_SECONDS },
        );
      } catch (error) {
        logger.warn("Auction cache write failed", { error });
      }
    }
    return;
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
          select: { id: true, name: true },
        },
        _count: {
          select: { bids: true },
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

export async function listAuctionBids(req: Request, res: Response): Promise<void> {
  const parsedId = auctionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedId.error.flatten() });
    return;
  }

  const parsedQuery = listBidsQuerySchema.safeParse(req.query);
  if (!parsedQuery.success) {
    res.status(400).json({ status: "error", message: "Invalid query params", issues: parsedQuery.error.flatten() });
    return;
  }

  const { page, limit } = parsedQuery.data;
  const skip = (page - 1) * limit;

  try {
    const [auction, items, total] = await Promise.all([
      prisma.auction.findUnique({ where: { id: parsedId.data.id }, select: { id: true } }),
      prisma.bid.findMany({
        where: { auctionId: parsedId.data.id },
        orderBy: { placedAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.bid.count({ where: { auctionId: parsedId.data.id } }),
    ]);

    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    res.json({
      status: "ok",
      data: {
        items: items.map(toBidResponse),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    logger.error("List auction bids failed", error, { route: "/api/v1/auctions/:id/bids" });
    res.status(500).json({ status: "error", message: "Failed to list auction bids" });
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
  const maxAmount = parsedBody.data.maxAmount;
  const requestedMax = Math.max(amount, maxAmount ?? amount);

  if (isRedisConfigured()) {
    try {
      const used = await consumeBidRateLimit(auctionId, bidderId, BID_RATE_LIMIT_WINDOW_SECONDS);
      if (used > BID_RATE_LIMIT_PER_MINUTE) {
        res.status(429).json({
          status: "error",
          message: "Rate limit exceeded: max 5 bids per minute for this auction",
        });
        return;
      }

      const dedupeClaimed = await claimBidDeduplication(auctionId, bidderId, requestedMax, BID_DEDUPE_TTL_SECONDS);
      if (!dedupeClaimed) {
        res.status(409).json({
          status: "error",
          message: "Duplicate bid request detected. Please wait and try again.",
        });
        return;
      }
    } catch (error) {
      logger.warn("Redis bid guards unavailable; proceeding without rate-limit/dedupe", { auctionId, bidderId, error });
    }
  }

  try {
    let lastConflict = false;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const result = await prisma.$transaction(async (tx) => {
        const auction = await tx.auction.findUnique({ where: { id: auctionId }, include: { seller: { select: { id: true, name: true } } } });

        if (!auction) {
          return { kind: "not_found" as const };
        }

        if (auction.sellerId === bidderId) {
          return { kind: "seller_bid_blocked" as const };
        }

        if (auction.status !== "active") {
          return { kind: "not_active" as const };
        }

        const meta = (auction.metadata ?? {}) as Record<string, unknown>;
        if (Boolean(meta.adminFreezeBidding)) {
          return { kind: "frozen" as const };
        }

        if (auction.end_time.getTime() <= Date.now()) {
          return { kind: "ended" as const };
        }

        const minIncrement = auction.min_bid_increment ?? 500;
        const minimumAllowedBid = auction.currentPrice + minIncrement;
        const winningBid = await tx.bid.findFirst({
          where: { auctionId: auction.id, is_winning_bid: true },
          orderBy: [{ placedAt: "desc" }, { amount: "desc" }],
        });
        const incumbentMax = winningBid ? Number(winningBid.maxProxyAmount ?? winningBid.amount) : auction.currentPrice;

        if (winningBid?.bidderId === bidderId) {
          if (requestedMax <= incumbentMax) {
            return { kind: "already_highest" as const };
          }

          await tx.bid.update({
            where: { id: winningBid.id },
            data: { maxProxyAmount: requestedMax, isProxyBid: true } as any,
          });

          return {
            kind: "max_updated" as const,
            bid: winningBid,
            auction,
            maxProxyAmount: requestedMax,
          };
        }

        if (requestedMax < minimumAllowedBid) {
          return { kind: "amount_too_low" as const, minimumAllowedBid };
        }

        const challengerWins = requestedMax > incumbentMax;
        const finalWinnerId = challengerWins ? bidderId : winningBid?.bidderId ?? bidderId;
        const finalPrice = winningBid
          ? challengerWins
            ? Math.min(requestedMax, incumbentMax + minIncrement)
            : Math.min(incumbentMax, requestedMax + minIncrement)
          : amount;
        const remainingMs = auction.end_time.getTime() - Date.now();
        const shouldExtend = remainingMs > 0 && remainingMs <= SNIPE_EXTENSION_WINDOW_MS;
        const extendedEndTime = shouldExtend ? new Date(auction.end_time.getTime() + SNIPE_EXTENSION_MS) : auction.end_time;

        const updateAuction = await tx.auction.updateMany({
          where: {
            id: auction.id,
            currentPrice: auction.currentPrice,
            status: "active",
          },
          data: {
            currentPrice: finalPrice,
            winning_bid: finalPrice,
            winnerId: finalWinnerId,
            end_time: extendedEndTime,
            snipe_extensions: shouldExtend ? { increment: 1 } : undefined,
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
            is_winning_bid: challengerWins || !winningBid,
            maxProxyAmount: maxAmount ?? null,
            isProxyBid: Boolean(maxAmount),
          } as any,
        });

        let autoBid = null as {
          id: string;
          auctionId: string;
          bidderId: string;
          amount: number;
          isProxyBid: boolean | null;
          maxProxyAmount: number | null;
          is_winning_bid: boolean | null;
          placedAt: Date | null;
        } | null;

        if (winningBid && !challengerWins) {
          autoBid = await tx.bid.create({
            data: {
              auctionId: auction.id,
              bidderId: winningBid.bidderId,
              amount: finalPrice,
              is_winning_bid: true,
              maxProxyAmount: winningBid.maxProxyAmount ?? winningBid.amount,
              isProxyBid: true,
            } as any,
          });
        }

        const updatedAuction = await tx.auction.findUnique({
          where: { id: auction.id },
          include: {
            seller: { select: { id: true, name: true } },
          },
        });

        return { kind: "ok" as const, bid, autoBid, auction: updatedAuction!, extended: shouldExtend };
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
      if (result.kind === "frozen") {
        res.status(403).json({ status: "error", message: "Bidding is temporarily frozen for this auction" });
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

      if (result.kind === "already_highest") {
        res.status(409).json({
          status: "error",
          message: "You’re already winning. Increase your max auto-bid if you want us to keep bidding higher for you.",
        });
        return;
      }

      if (result.kind === "max_updated") {
        res.status(200).json({
          status: "ok",
          message: "Proxy max updated",
          data: {
            maxProxyAmount: result.maxProxyAmount,
            auction: toAuctionResponse(result.auction),
          },
        });
        return;
      }

      const bidPayload = {
        bid: toBidResponse(result.bid),
        auction: toAuctionResponse(result.auction),
        ...(result.autoBid ? { autoBid: toBidResponse(result.autoBid) } : {}),
        ...(result.extended ? { antiSniping: { extendedBySeconds: SNIPE_EXTENSION_MS / 1000 } } : {}),
      };
      try {
        const room = getAuctionRoom(auctionId);
        getIO().to(room).emit("bid:placed", bidPayload);
      } catch (socketError) {
        logger.warn("Socket emit failed for bid:placed", { auctionId, error: socketError });
      }

      try {
        const auctionTitle = result.auction?.title ?? "auction";
        const sellerId = result.auction?.sellerId ?? null;
        const adminIds = await listAdminRecipientIds();
        const notificationInputs: Array<{
          recipientId: string;
          type: notification_type;
          message: string;
          auctionId?: string | null;
        }> = [];

        if (sellerId) {
          notificationInputs.push({
            recipientId: sellerId,
            type: notification_type.new_bid_on_listing,
            message: `New bid on your listing: ${auctionTitle}`,
            auctionId: result.auction?.id ?? null,
          });
        }

        notificationInputs.push({
          recipientId: bidderId,
          type: notification_type.new_bid_on_listing,
          message: `Your bid was placed on ${auctionTitle}`,
          auctionId: result.auction?.id ?? null,
        });

        for (const adminId of adminIds) {
          notificationInputs.push({
            recipientId: adminId,
            type: notification_type.new_bid_on_listing,
            message: `Bid placed on ${auctionTitle}`,
            auctionId: result.auction?.id ?? null,
          });
        }

        const uniqueInputs = Array.from(
          new Map(notificationInputs.map((item) => [`${item.recipientId}:${item.type}:${item.message}`, item])).values(),
        );
        const created = await createNotifications(uniqueInputs);
        const adminCreated = created.filter((item) => adminIds.includes(item.recipient_id));
        emitAdminNotifications(adminCreated);

        const actorLabel = typeof req.user?.name === "string" ? req.user.name : typeof req.user?.email === "string" ? req.user.email : null;
        emitAdminActivity({
          id: `bid:${result.bid.id}`,
          type: "bid",
          message: `Bid placed on ${auctionTitle}`,
          timestamp: new Date().toISOString(),
          actor: actorLabel,
          auctionId: result.auction?.id ?? null,
          amount: result.bid.amount,
          currency: "MWK",
        });
      } catch (notifyError) {
        logger.warn("Failed to create bid notifications", { auctionId, error: notifyError });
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
