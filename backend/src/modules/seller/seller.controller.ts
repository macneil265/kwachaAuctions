import { Request, Response } from "express";
import { auction_status, escrow_status, notification_type, subscription_plan, subscription_status, transaction_status, transaction_type } from "@prisma/client";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { emitAdminActivity } from "../notifications/admin-activity.service";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";
import { hashPassword, verifyPassword } from "../../core/utils/auth";

const formatDateLabel = (value: Date) => {
  return value.toLocaleDateString("en-MW", { month: "short", day: "numeric" });
};

export async function getSellerOverview(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const sellerId = req.user.id;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [totalListings, activeListings, pendingApprovals, totalEarnings, monthTransactions, pendingEscrow] =
      await prisma.$transaction([
        prisma.auction.count({ where: { sellerId } }),
        prisma.auction.count({ where: { sellerId, status: auction_status.active } }),
        prisma.auction.count({ where: { sellerId, status: auction_status.pending_review } }),
        prisma.transaction.aggregate({
          _sum: { netAmount: true },
          where: {
            payeeId: sellerId,
            status: transaction_status.completed,
            createdAt: { gte: monthStart },
          },
        }),
        prisma.transaction.findMany({
          where: {
            payeeId: sellerId,
            status: transaction_status.completed,
            createdAt: { gte: monthStart },
          },
          orderBy: { createdAt: "asc" },
          select: { netAmount: true, createdAt: true },
        }),
        prisma.escrow_records.aggregate({
          _count: true,
          _sum: { held_amount: true },
          where: {
            seller_id: sellerId,
            status: escrow_status.held,
          },
        }),
      ]);

    const timelineMap = new Map<string, { label: string; value: number }>();
    monthTransactions.forEach((txn) => {
      if (!txn.createdAt) return;
      const dayKey = txn.createdAt.toISOString().slice(0, 10);
      const label = formatDateLabel(txn.createdAt);
      const existing = timelineMap.get(dayKey);
      if (existing) {
        existing.value += txn.netAmount;
      } else {
        timelineMap.set(dayKey, { label, value: txn.netAmount });
      }
    });

    const earningsTimeline = Array.from(timelineMap.values());

    res.json({
      status: "ok",
      data: {
        totalListings,
        activeListings,
        pendingApprovals,
        earningsThisMonth: totalEarnings._sum.netAmount ?? 0,
        earningsTimeline,
        pendingEscrowCount: pendingEscrow._count,
        pendingEscrowAmount: pendingEscrow._sum.held_amount ?? 0,
      },
    });
  } catch (error) {
    console.error("Seller overview failed", error);
    res.status(500).json({ status: "error", message: "Failed to load seller overview" });
  }
}

const notificationPrefsSchema = z.object({
  email: z.boolean().optional(),
  sms: z.boolean().optional(),
  push: z.boolean().optional(),
  inApp: z.boolean().optional(),
});

const sellerProfileSchema = z.object({
  name: z.string().min(2).max(128).optional(),
  phone: z.string().min(5).max(32).optional(),
  notificationPrefs: notificationPrefsSchema.optional(),
  location: z.string().max(128).optional(),
  idDocumentUrl: z.string().url().optional(),
  bankName: z.string().max(128).optional(),
  bankAccount: z.string().max(64).optional(),
  mobileMoney: z.string().max(64).optional(),
});

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(8).max(100),
  newPassword: z.string().min(8).max(100),
});

const payoutRequestSchema = z.object({
  amount: z.number().int().positive().optional(),
  method: z.enum(["mobile_money", "bank"]),
  destination: z.string().min(4).max(256),
});

const cancelAuctionSchema = z.object({
  reason: z.string().max(500).optional(),
});

const auctionIdParamSchema = z.object({ id: z.string().uuid() });
const cancellableStatuses: Set<auction_status> = new Set(["active", "scheduled"]);

export async function getSellerProfile(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const [profile, user] = await prisma.$transaction([
      prisma.seller_profiles.findUnique({ where: { user_id: req.user.id } }),
      prisma.user.findUnique({
        where: { id: req.user.id },
        select: { name: true, email: true, phone: true, notification_prefs: true },
      }),
    ]);
    res.json({ status: "ok", data: { profile, user } });
  } catch (error) {
    console.error("Seller profile fetch failed", error);
    res.status(500).json({ status: "error", message: "Unable to load profile" });
  }
}

export async function getSellerSubscription(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const subscription = await prisma.subscriptions.findFirst({
      where: { user_id: req.user.id },
      orderBy: [
        { current_period_end: "desc" },
        { created_at: "desc" },
      ],
    });

    const payload = subscription ?? {
      id: req.user.id,
      user_id: req.user.id,
      plan: subscription_plan.free,
      status: subscription_status.active,
      price_per_cycle: 0,
      current_period_start: null,
      current_period_end: null,
      paychangu_subscription_id: null,
      features: null,
      created_at: null,
      updated_at: null,
    };

    res.json({ status: "ok", data: payload });
  } catch (error) {
    console.error("Seller subscription fetch failed", error);
    res.status(500).json({ status: "error", message: "Unable to load subscription" });
  }
}

export async function updateSellerProfile(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = sellerProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid profile payload", issues: parsed.error.flatten() });
    return;
  }

  try {
    const { name, phone, notificationPrefs, ...profileFields } = parsed.data;
    let updatedUser = null;
    if (name || phone || notificationPrefs) {
      updatedUser = await prisma.user.update({
        where: { id: req.user.id },
        data: {
          ...(name ? { name } : {}),
          ...(phone ? { phone } : {}),
          ...(notificationPrefs ? { notification_prefs: notificationPrefs } : {}),
        },
        select: { name: true, email: true, phone: true, notification_prefs: true },
      });
    } else {
      updatedUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { name: true, email: true, phone: true, notification_prefs: true },
      });
    }

    const profile = await prisma.seller_profiles.upsert({
      where: { user_id: req.user.id },
      create: { user_id: req.user.id, ...profileFields },
      update: profileFields,
    });
    res.json({ status: "ok", data: { profile, user: updatedUser } });
  } catch (error) {
    console.error("Seller profile update failed", error);
    res.status(500).json({ status: "error", message: "Unable to update profile" });
  }
}

export async function changeSellerPassword(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = passwordChangeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: parsed.error.flatten() });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { passwordHash: true },
    });
    if (!user) {
      res.status(404).json({ status: "error", message: "User not found" });
      return;
    }

    const currentValid = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
    if (!currentValid) {
      res.status(400).json({ status: "error", message: "Current password is incorrect" });
      return;
    }

    const updatedHash = await hashPassword(parsed.data.newPassword);
    await prisma.user.update({
      where: { id: req.user.id },
      data: { passwordHash: updatedHash },
    });

    res.json({ status: "ok", message: "Password updated" });
  } catch (error) {
    console.error("Seller password change failed", error);
    res.status(500).json({ status: "error", message: "Unable to change password" });
  }
}

export async function listSellerPayouts(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const items = await prisma.seller_payout_requests.findMany({
      where: { seller_id: req.user.id },
      orderBy: { created_at: "desc" },
    });
    res.json({ status: "ok", data: { items } });
  } catch (error) {
    console.error("Seller payout list failed", error);
    res.status(500).json({ status: "error", message: "Failed to load payout history" });
  }
}

export async function requestSellerPayout(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = payoutRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid payout payload", issues: parsed.error.flatten() });
    return;
  }

  try {
    const balance = await prisma.escrow_records.aggregate({
      _sum: { held_amount: true },
      where: { seller_id: req.user.id, status: escrow_status.held },
    });
    const available = balance._sum.held_amount ?? 0;
    const desired = parsed.data.amount ?? available;

    if (available <= 0 || desired <= 0) {
      res.status(400).json({ status: "error", message: "No funds available for payout" });
      return;
    }

    if (desired > available) {
      res.status(400).json({ status: "error", message: "Requested amount exceeds available balance" });
      return;
    }

    const request = await prisma.seller_payout_requests.create({
      data: {
        seller_id: req.user.id,
        amount: desired,
        method: parsed.data.method,
        destination: parsed.data.destination.trim(),
        metadata: { requestedAt: new Date().toISOString() },
      },
    });
    res.status(201).json({ status: "ok", data: { request } });
  } catch (error) {
    console.error("Seller payout request failed", error);
    res.status(500).json({ status: "error", message: "Unable to request payout" });
  }
}

export async function cancelSellerAuction(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const params = auctionIdParamSchema.safeParse(req.params);
  const body = cancelAuctionSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...params.error?.flatten(), ...body.error?.flatten() } });
    return;
  }

  const auction = await prisma.auction.findUnique({
    where: { id: params.data.id },
    select: {
      id: true,
      status: true,
      sellerId: true,
      title: true,
      metadata: true,
      _count: { select: { bids: true } },
    },
  });
  if (!auction) {
    res.status(404).json({ status: "error", message: "Auction not found" });
    return;
  }

  const isAdmin = req.user.roles?.includes("admin");
  if (!isAdmin && auction.sellerId !== req.user.id) {
    res.status(403).json({ status: "error", message: "Not authorized" });
    return;
  }

  if (!auction.status || !cancellableStatuses.has(auction.status)) {
    res.status(400).json({ status: "error", message: "Auction cannot be cancelled at this stage" });
    return;
  }

  const bidCount = auction._count?.bids ?? 0;
  if (bidCount > 0 && !isAdmin) {
    res.status(400).json({
      status: "error",
      message: "Auctions with bids cannot be cancelled from the seller dashboard; contact admin.",
    });
    return;
  }

  const metadataBase = (auction.metadata ?? {}) as Record<string, unknown>;
  const cancellationPayload = {
    reason: body.data.reason ?? null,
    actorId: req.user.id,
    actorEmail: req.user.email ?? null,
    createdAt: new Date().toISOString(),
  };

  const updated = await prisma.auction.update({
    where: { id: auction.id },
    data: {
      status: "cancelled",
      metadata: {
        ...metadataBase,
        cancellation: cancellationPayload,
      },
    },
  });

  try {
    const adminIds = await listAdminRecipientIds();
    if (adminIds.length) {
      const adminMessages = adminIds.map((adminId) => ({
        recipientId: adminId,
        type: notification_type.new_message,
        message: `Seller cancelled ${auction.title ?? auction.id}.`,
        auctionId: auction.id,
      }));
      const created = await createNotifications(adminMessages);
      emitAdminNotifications(created);
    }
    emitAdminActivity({
      id: `auction-cancel:${auction.id}:${Date.now()}`,
      type: "listing",
      message: `Auction ${auction.id} cancelled by seller ${req.user.id}`,
      timestamp: new Date().toISOString(),
      entityType: "auction",
      entityId: auction.id,
      metadata: { reason: body.data.reason ?? null, bidCount },
    });
  } catch (notifyError) {
    logger.warn("Seller cancel notifications failed", { auctionId: auction.id, error: notifyError });
  }

  res.json({ status: "ok", data: { auctionId: updated.id } });
}

const transactionIdParamSchema = z.object({ transactionId: z.string().uuid() });
const handoverReadySchema = z.object({ note: z.string().max(400).optional().transform((value) => value?.trim()).optional() });

type SellerHandoverItem = {
  transactionId: string;
  auctionId: string | null;
  auctionTitle: string | null;
  status: transaction_status | null;
  createdAt: string | null;
  buyer: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
  } | null;
  escrow: {
    id: string;
    status: escrow_status | null;
    heldAmount: number;
    handoverDeadline: string | null;
    releasedAt: string | null;
    confirmedAt: string | null;
    notes: string | null;
  };
};

export async function listSellerHandovers(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const sellerId = req.user.id;
    const transactions = await prisma.transaction.findMany({
      where: { payeeId: sellerId, type: transaction_type.winning_bid_payment },
      orderBy: { createdAt: "desc" },
      include: {
        payer: { select: { id: true, name: true, email: true, phone: true } },
        auction: { select: { id: true, title: true } },
        escrow_records: {
          orderBy: { created_at: "desc" },
          take: 1,
        },
      },
    });

    const handovers = transactions
      .map((txn) => {
        const escrow = txn.escrow_records[0];
        if (!escrow) return null;
        return {
          transactionId: txn.id,
          auctionId: txn.auctionId ?? null,
          auctionTitle: txn.auction?.title ?? null,
          status: txn.status ?? null,
          createdAt: txn.createdAt ? txn.createdAt.toISOString() : null,
          buyer: txn.payer
            ? {
                id: txn.payer.id,
                name: txn.payer.name,
                email: txn.payer.email,
                phone: txn.payer.phone ?? null,
              }
            : null,
          escrow: {
            id: escrow.id,
            status: escrow.status ?? null,
            heldAmount: escrow.held_amount,
            handoverDeadline: escrow.handover_deadline ? escrow.handover_deadline.toISOString() : null,
            releasedAt: escrow.released_at ? escrow.released_at.toISOString() : null,
            confirmedAt: escrow.confirmed_at ? escrow.confirmed_at.toISOString() : null,
            notes: escrow.notes ?? null,
          },
        };
      })
      .filter((item): item is SellerHandoverItem => Boolean(item));

    res.json({ status: "ok", data: { handovers } });
  } catch (error) {
    console.error("Seller handovers failed", error);
    res.status(500).json({ status: "error", message: "Unable to load handovers" });
  }
}

export async function markSellerHandoverReady(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const sellerId = req.user.id;

  const parsedParams = transactionIdParamSchema.safeParse(req.params);
  const parsedBody = handoverReadySchema.safeParse(req.body ?? {});
  if (!parsedParams.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedParams.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }

  try {
    const transaction = await prisma.transaction.findUnique({
      where: { id: parsedParams.data.transactionId },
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

    if (transaction.payeeId !== req.user.id) {
      res.status(403).json({ status: "error", message: "Not authorized" });
      return;
    }

    const escrow = transaction.escrow_records[0];
    if (!escrow) {
      res.status(404).json({ status: "error", message: "Escrow record not found" });
      return;
    }

    if (escrow.status !== escrow_status.released) {
      res.status(400).json({ status: "error", message: "Escrow has not been released yet" });
      return;
    }

    if (!transaction.auctionId) {
      res.status(400).json({ status: "error", message: "Transaction missing auction reference" });
      return;
    }

    const auctionId = transaction.auctionId;

    const noteText = parsedBody.data.note;
    const readyMessage = noteText
      ? `Seller ready for collection/delivery: ${noteText}`
      : "Seller marked the item ready for collection/delivery.";

    const updatedEscrow = await prisma.$transaction(async (tx) => {
      const updated = await tx.escrow_records.update({
        where: { id: escrow.id },
        data: { notes: readyMessage },
      });

      if (transaction.payerId) {
        await tx.messages.create({
          data: {
            transaction_id: transaction.id,
            auction_id: auctionId,
            sender_id: sellerId,
            recipient_id: transaction.payerId,
            content: readyMessage,
            is_system_message: true,
          },
        });
      }

      return updated;
    });

    const buyerNotifications = [] as Parameters<typeof createNotifications>[0];
    if (transaction.payerId) {
      buyerNotifications.push({
        recipientId: transaction.payerId,
        type: notification_type.new_message,
        message: `Seller is ready for pickup for auction ${auctionId}.`,
        auctionId,
        transactionId: transaction.id,
      });
    }

    if (buyerNotifications.length > 0) {
      await createNotifications(buyerNotifications);
    }

    const adminIds = await listAdminRecipientIds();
    if (adminIds.length) {
      const adminNotifs = adminIds.map((adminId) => ({
        recipientId: adminId,
        type: notification_type.new_message,
        message: `Seller marked ${auctionId} ready for collection/delivery.`,
        auctionId,
        transactionId: transaction.id,
      }));
      const createdAdmin = await createNotifications(adminNotifs);
      emitAdminNotifications(createdAdmin);
    }

    emitAdminActivity({
      id: `handover-ready:${transaction.id}`,
      type: "payment",
      message: `Seller ready for handover (${auctionId}).`,
      timestamp: new Date().toISOString(),
      amount: transaction.netAmount ?? null,
      currency: "MWK",
      auctionId,
    });

    res.status(200).json({
      status: "ok",
      data: {
        escrow: {
          id: updatedEscrow.id,
          notes: updatedEscrow.notes,
        },
      },
    });
  } catch (error) {
    console.error("Seller handover ready failed", error, { transactionId: parsedParams.data.transactionId });
    res.status(500).json({ status: "error", message: "Unable to mark handover ready" });
  }
}
