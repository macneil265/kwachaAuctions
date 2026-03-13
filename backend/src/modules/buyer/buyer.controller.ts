import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma";
import { logger } from "../../core/config/logger";

type AuctionWithSellerCount = Prisma.AuctionGetPayload<{
  include: { seller: { select: { id: true; name: true } }; _count: { select: { bids: true } } };
}>;

type BidWithAuction = Prisma.BidGetPayload<{
  include: {
    auction: {
      include: {
        seller: { select: { id: true; name: true } };
        _count: { select: { bids: true } };
      };
    };
  };
}>;

function toAuctionPayload(auction: AuctionWithSellerCount) {
  return {
    id: auction.id,
    title: auction.title,
    category: auction.category,
    currentPrice: auction.currentPrice,
    reservePrice: auction.reservePrice,
    buyItNowPrice: auction.buyItNowPrice,
    minBidIncrement: auction.min_bid_increment,
    status: auction.status,
    endTime: auction.end_time,
    startTime: auction.start_time,
    images: auction.images,
    seller: auction.seller,
    bidCount: auction._count?.bids ?? 0,
  };
}

export async function getBuyerDashboard(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const userId = req.user.id;
    const [rawBidsRaw, watchlistEntries, wonAuctionsRaw, purchases] = await Promise.all([
      prisma.bid.findMany({
        where: { bidderId: userId },
        orderBy: [{ auctionId: "asc" }, { amount: "desc" }, { placedAt: "desc" }],
        include: {
          auction: {
            include: {
              seller: { select: { id: true, name: true } },
              _count: { select: { bids: true } },
            },
          },
        },
      }),
      prisma.watchlist.findMany({
        where: { user_id: userId },
        include: {
          auctions: {
            include: {
              seller: { select: { id: true, name: true } },
              _count: { select: { bids: true } },
            },
          },
        },
      }),
      prisma.auction.findMany({
        where: {
          winnerId: userId,
          status: { in: ["awaiting_payment", "escrow_held"] },
        },
        orderBy: { end_time: "desc" },
        include: {
          seller: { select: { id: true, name: true } },
          _count: { select: { bids: true } },
        },
      }),
      prisma.transaction.findMany({
        where: { payerId: userId },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: {
          auction: { select: { id: true, title: true } },
        },
      }),
    ]);

    const rawBids = rawBidsRaw as BidWithAuction[];
    const wonAuctions = wonAuctionsRaw as AuctionWithSellerCount[];

    const activeBidMap = new Map<string, { auction: ReturnType<typeof toAuctionPayload>; amount: number; isWinning: boolean; placedAt: Date | null }>;
    rawBids.forEach((bid) => {
      const auctionPayload = toAuctionPayload(bid.auction as AuctionWithSellerCount);
      if (!auctionPayload) return;
      const existing = activeBidMap.get(auctionPayload.id);
      const shouldReplace =
        !existing ||
        bid.amount > existing.amount ||
        (bid.amount === existing.amount && (bid.placedAt?.getTime() ?? 0) > (existing.placedAt?.getTime() ?? 0));
      if (shouldReplace) {
        activeBidMap.set(auctionPayload.id, {
          auction: auctionPayload,
          amount: bid.amount,
          isWinning: Boolean(bid.is_winning_bid),
          placedAt: bid.placedAt,
        });
      }
    });

    const activeBids = Array.from(activeBidMap.values())
      .filter(({ auction }) => auction.status === "active")
      .map((entry) => ({
        auction: entry.auction,
        amount: entry.amount,
        isWinning: entry.isWinning,
        placedAt: entry.placedAt,
      }));

    const watchlist = watchlistEntries
      .map((entry) => entry.auctions)
      .filter((auction): auction is AuctionWithSellerCount => Boolean(auction))
      .map((auction) => toAuctionPayload(auction))
      .sort((a, b) => (a.endTime?.getTime() ?? 0) - (b.endTime?.getTime() ?? 0));

    const wonList = wonAuctions.map((auction) => toAuctionPayload(auction));

    const recentPurchases = purchases.map((txn) => ({
      id: txn.id,
      type: txn.type,
      amount: txn.grossAmount,
      status: txn.status,
      createdAt: txn.createdAt,
      auction: txn.auction,
    }));

    res.json({
      status: "ok",
      data: {
        activeBids,
        watchlist,
        wonAuctions: wonList,
        recentPurchases,
      },
    });
  } catch (error) {
    logger.error("Buyer dashboard failed", error, { route: "/api/v1/buyer/dashboard" });
    res.status(500).json({ status: "error", message: "Failed to load buyer dashboard" });
  }
}
