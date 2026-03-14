import { Request, Response } from "express";
import { escrow_status, notification_type, transaction_status, transaction_type, user_role } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { env } from "../../core/config/env";
import { prisma } from "../../core/config/prisma";
import { logger } from "../../core/config/logger";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";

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

const auctionIdSchema = z.object({ id: z.string().uuid() });
const checkoutBodySchema = z.object({ returnUrl: z.string().url().optional() });
const escrowIdSchema = z.object({ id: z.string().uuid() });
const PAYMENT_FEE_RATE = 0.03;
const MS_PER_HOUR = 60 * 60 * 1000;

function buildCheckoutUrl(transactionId: string, amount: number, returnUrl: string) {
  const base = new URL(env.PAYCHANGU_CHECKOUT_URL!);
  base.searchParams.set("reference", transactionId);
  base.searchParams.set("amount", String(amount));
  base.searchParams.set("currency", "MWK");
  base.searchParams.set("returnUrl", returnUrl);
  return base.toString();
}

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

  const currentUser = req.user;

  try {
    const userId = currentUser.id;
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
          auction: {
            select: {
              id: true,
              title: true,
              seller: { select: { id: true, name: true, email: true, phone: true } },
            },
          },
          escrow_records: {
            orderBy: { created_at: "desc" },
            take: 1,
            select: {
              id: true,
              status: true,
              held_amount: true,
              handover_deadline: true,
              confirmed_at: true,
              released_at: true,
              notes: true,
            },
          },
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
      auction: txn.auction
        ? {
            id: txn.auction.id,
            title: txn.auction.title,
            seller: txn.auction.seller
              ? {
                  id: txn.auction.seller.id,
                  name: txn.auction.seller.name,
                  email: txn.auction.seller.email,
                  phone: txn.auction.seller.phone,
                }
              : null,
          }
        : null,
      grossAmount: txn.grossAmount,
      commissionAmount: txn.commission_amount,
      netAmount: txn.netAmount,
      escrow: txn.escrow_records?.[0]
        ? {
            id: txn.escrow_records[0].id,
            status: txn.escrow_records[0].status,
            heldAmount: txn.escrow_records[0].held_amount,
            handoverDeadline: txn.escrow_records[0].handover_deadline,
            confirmedAt: txn.escrow_records[0].confirmed_at,
            releasedAt: txn.escrow_records[0].released_at,
            notes: txn.escrow_records[0].notes ?? null,
          }
        : null,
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

function ensurePayChanguConfig(res: Response): boolean {
  if (!env.PAYCHANGU_CHECKOUT_URL) {
    res.status(503).json({ status: "error", message: "Payment provider is not configured" });
    return false;
  }
  return true;
}

export async function createBuyerPaymentSession(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  if (!ensurePayChanguConfig(res)) {
    return;
  }

  const currentUser = req.user;

  const parsedId = auctionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid auction id", issues: parsedId.error.flatten() });
    return;
  }

  const parsedBody = checkoutBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsedBody.error.flatten() });
    return;
  }

  try {
    const auction = await prisma.auction.findUnique({
      where: { id: parsedId.data.id },
      include: { seller: { select: { id: true } } },
    });

    if (!auction) {
      res.status(404).json({ status: "error", message: "Auction not found" });
      return;
    }

    if (auction.winnerId !== currentUser.id) {
      res.status(403).json({ status: "error", message: "Only the winning bidder can initiate payment" });
      return;
    }

    const auctionStatus = auction.status ?? "";
    if (!["awaiting_payment", "escrow_held"].includes(auctionStatus)) {
      res.status(400).json({ status: "error", message: "Auction cannot be paid for in its current state" });
      return;
    }

    const amount = auction.winning_bid ?? auction.currentPrice;
    if (!amount || amount <= 0) {
      res.status(400).json({ status: "error", message: "Invalid winning amount" });
      return;
    }

    const existing = await prisma.transaction.findFirst({
      where: {
        auctionId: auction.id,
        payerId: currentUser.id,
        type: transaction_type.winning_bid_payment,
        status: { in: [transaction_status.pending, transaction_status.completed] },
      },
      orderBy: { createdAt: "desc" },
      include: {
        escrow_records: {
          orderBy: { created_at: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            held_amount: true,
            handover_deadline: true,
            confirmed_at: true,
            released_at: true,
          },
        },
      },
    });

    const checkoutReturnUrl = String(parsedBody.data.returnUrl ?? env.PAYCHANGU_RETURN_URL ?? env.FRONTEND_URL);

    if (existing) {
      if (existing.status === transaction_status.completed) {
        res.status(409).json({ status: "error", message: "Payment already completed" });
        return;
      }
      const checkoutUrl = buildCheckoutUrl(existing.id, existing.grossAmount, checkoutReturnUrl);
      res.json({
        status: "ok",
        data: {
          checkoutUrl,
          transactionId: existing.id,
          escrowId: existing.escrow_records?.[0]?.id ?? null,
        },
      });
      return;
    }

    const fee = Math.ceil(amount * PAYMENT_FEE_RATE);
    const grossAmount = amount + fee;
    const releaseWindow = env.ESCROW_RELEASE_WINDOW_HOURS ?? 72;
    const deadline = new Date(Date.now() + releaseWindow * MS_PER_HOUR);

    const { transaction, escrow } = await prisma.$transaction(async (tx) => {
      const createdTransaction = await tx.transaction.create({
        data: {
          type: transaction_type.winning_bid_payment,
          auctionId: auction.id,
          payerId: currentUser.id,
          payeeId: auction.sellerId,
          grossAmount,
          commissionRate: 3,
          commission_amount: fee,
          netAmount: amount,
          status: transaction_status.pending,
        },
      });

      const createdEscrow = await tx.escrow_records.create({
        data: {
          transaction_id: createdTransaction.id,
          auction_id: auction.id,
          buyer_id: currentUser.id,
          seller_id: auction.sellerId,
          held_amount: amount,
          status: escrow_status.held,
          handover_deadline: deadline,
          notes: "Awaiting buyer confirmation",
        },
      });

      await tx.auction.update({
        where: { id: auction.id },
        data: { status: "escrow_held" },
      });

      return { transaction: createdTransaction, escrow: createdEscrow };
    });

    const checkoutUrl = buildCheckoutUrl(transaction.id, transaction.grossAmount, checkoutReturnUrl);
    res.json({
      status: "ok",
      data: {
        checkoutUrl,
        transactionId: transaction.id,
        escrowId: escrow.id,
      },
    });
  } catch (error) {
    logger.error("Buyer payment checkout failed", error, { route: "/api/v1/buyer/auctions/:id/checkout" });
    res.status(500).json({ status: "error", message: "Unable to create payment session" });
  }
}

export async function confirmEscrowReceipt(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const currentUser = req.user;

  const parsed = escrowIdSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid escrow id", issues: parsed.error.flatten() });
    return;
  }

  try {
    const escrow = await prisma.escrow_records.findUnique({
      where: { id: parsed.data.id },
    });

    if (!escrow) {
      res.status(404).json({ status: "error", message: "Escrow record not found" });
      return;
    }

    if (escrow.buyer_id !== currentUser.id) {
      res.status(403).json({ status: "error", message: "Not authorized" });
      return;
    }

    if (escrow.status !== escrow_status.released) {
      res.status(400).json({ status: "error", message: "Escrow is not released yet" });
      return;
    }

    if (escrow.confirmed_at) {
      res.status(409).json({ status: "error", message: "Receipt already confirmed" });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.escrow_records.update({
        where: { id: escrow.id },
        data: { confirmed_at: new Date() },
      });
      if (escrow.transaction_id) {
        await tx.transaction.update({
          where: { id: escrow.transaction_id },
          data: { status: transaction_status.completed },
        });
      }
    });

    const updatedEscrow = await prisma.escrow_records.findUnique({
      where: { id: escrow.id },
    });

    res.json({ status: "ok", data: { escrow: updatedEscrow } });
  } catch (error) {
    logger.error("Buyer escrow confirmation failed", error, { route: "/api/v1/buyer/escrow/:id/confirm" });
    res.status(500).json({ status: "error", message: "Unable to confirm receipt" });
  }
}

const transactionIdSchema = z.object({ transactionId: z.string().uuid() });
const messagePayloadSchema = z.object({ content: z.string().min(1).max(2000) });
const disputePayloadSchema = z.object({
  reason: z.string().min(5).max(500),
  description: z.string().max(1000).optional(),
  evidence: z.array(z.string().url()).optional(),
});
const DISPUTE_WINDOW_MS = 48 * 60 * 60 * 1000;

function isTransactionParticipant(user: Request["user"], transaction: { payerId: string | null; payeeId: string | null } | null) {
  if (!user || !transaction) return false;
  if (user.roles?.includes("admin")) return true;
  return [transaction.payerId, transaction.payeeId].includes(user.id);
}

export async function listTransactionMessages(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = transactionIdSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid transaction id", issues: parsed.error.flatten() });
    return;
  }

  const transaction = await prisma.transaction.findUnique({
    where: { id: parsed.data.transactionId },
    select: { id: true, payerId: true, payeeId: true, auctionId: true },
  });
  if (!transaction) {
    res.status(404).json({ status: "error", message: "Transaction not found" });
    return;
  }

  if (!isTransactionParticipant(req.user, transaction)) {
    res.status(403).json({ status: "error", message: "Not authorized" });
    return;
  }

  const messages = await prisma.messages.findMany({
    where: { transaction_id: transaction.id },
    orderBy: { created_at: "asc" },
    select: {
      id: true,
      content: true,
      sender_id: true,
      recipient_id: true,
      created_at: true,
      is_system_message: true,
    },
  });

  res.json({ status: "ok", data: { messages } });
}

export async function sendTransactionMessage(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsedId = transactionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid transaction id", issues: parsedId.error.flatten() });
    return;
  }

  const parsedBody = messagePayloadSchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid message payload", issues: parsedBody.error.flatten() });
    return;
  }

  const transaction = await prisma.transaction.findUnique({
    where: { id: parsedId.data.transactionId },
    select: { id: true, payerId: true, payeeId: true, auctionId: true },
  });
  if (!transaction) {
    res.status(404).json({ status: "error", message: "Transaction not found" });
    return;
  }

  if (!isTransactionParticipant(req.user, transaction)) {
    res.status(403).json({ status: "error", message: "Not authorized" });
    return;
  }

  if (!transaction.auctionId) {
    res.status(400).json({ status: "error", message: "Transaction missing auction reference" });
    return;
  }

  const recipientId = transaction.payeeId === req.user.id ? transaction.payerId : transaction.payeeId;
  if (!recipientId) {
    res.status(400).json({ status: "error", message: "Unable to determine recipient" });
    return;
  }

  const created = await prisma.messages.create({
    data: {
      transaction_id: transaction.id,
      auction_id: transaction.auctionId,
      sender_id: req.user.id,
      recipient_id: recipientId,
      content: parsedBody.data.content,
    },
  });

  res.json({ status: "ok", data: { message: created } });
}

export async function openTransactionDispute(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsedId = transactionIdSchema.safeParse(req.params);
  if (!parsedId.success) {
    res.status(400).json({ status: "error", message: "Invalid transaction id", issues: parsedId.error.flatten() });
    return;
  }

  const parsedBody = disputePayloadSchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid dispute payload", issues: parsedBody.error.flatten() });
    return;
  }

  const transaction = await prisma.transaction.findUnique({
    where: { id: parsedId.data.transactionId },
    include: {
      escrow_records: {
        orderBy: { created_at: "desc" },
        take: 1,
      },
    },
  });
  if (!transaction) {
    res.status(404).json({ status: "error", message: "Transaction not found" });
    return;
  }

  if (transaction.payerId !== req.user.id) {
    res.status(403).json({ status: "error", message: "Only the buyer can raise a dispute" });
    return;
  }

  const escrow = transaction.escrow_records?.[0];
  if (!escrow?.confirmed_at) {
    res.status(400).json({ status: "error", message: "Escrow has not been confirmed" });
    return;
  }

  const elapsed = Date.now() - new Date(escrow.confirmed_at).getTime();
  if (elapsed > DISPUTE_WINDOW_MS) {
    res.status(400).json({ status: "error", message: "Dispute window has passed" });
    return;
  }

  if (!transaction.auctionId) {
    res.status(400).json({ status: "error", message: "Transaction is missing auction details" });
    return;
  }

  const dispute = await prisma.disputes.create({
    data: {
      transaction_id: transaction.id,
      auction_id: transaction.auctionId,
      raised_by_id: req.user.id,
      raised_by_role: user_role.buyer,
      reason: parsedBody.data.reason,
      description: parsedBody.data.description ?? null,
      evidence: parsedBody.data.evidence ?? [],
      status: "open",
    },
  });

  await prisma.escrow_records.updateMany({
    where: { transaction_id: transaction.id },
    data: { status: escrow_status.disputed },
  });

  const notifications = [];
  if (transaction.payeeId) {
    notifications.push({
      recipientId: transaction.payeeId,
      type: notification_type.dispute_opened,
      message: `Buyer raised a dispute for auction ${transaction.auctionId}.`,
      auctionId: transaction.auctionId,
      transactionId: transaction.id,
    });
  }

  if (notifications.length) {
    await createNotifications(notifications);
  }

  const adminIds = await listAdminRecipientIds();
  if (adminIds.length) {
    const adminNotifs = adminIds.map((adminId) => ({
      recipientId: adminId,
      type: notification_type.dispute_opened,
      message: `Dispute opened for transaction ${transaction.id}.`,
      auctionId: transaction.auctionId,
      transactionId: transaction.id,
    }));
    const created = await createNotifications(adminNotifs);
    emitAdminNotifications(created);
  }

  res.json({ status: "ok", data: { dispute } });
}
