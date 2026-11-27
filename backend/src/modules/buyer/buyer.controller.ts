import { Request, Response } from "express";
import { escrow_status, notification_type, transaction_status, transaction_type, user_role } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { env } from "../../core/config/env";
import { prisma } from "../../core/config/prisma";
import { logger } from "../../core/config/logger";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";
import { hashPassword, verifyPassword } from "../../core/utils/auth";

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
const notificationPrefsSchema = z.object({
  email: z.boolean().optional(),
  sms: z.boolean().optional(),
  push: z.boolean().optional(),
  inApp: z.boolean().optional(),
});
const buyerProfileSchema = z.object({
  name: z.string().min(2).max(128).optional(),
  phone: z.string().min(5).max(32).optional(),
  deliveryAddress: z.string().max(1024).optional(),
  notificationPrefs: notificationPrefsSchema.optional(),
});
const passwordChangeSchema = z.object({
  currentPassword: z.string().min(8).max(100),
  newPassword: z.string().min(8).max(100),
});

const transactionListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const DEFAULT_NOTIFICATION_PREFS = {
  email: true,
  sms: true,
  push: true,
  inApp: true,
};

type NotificationPrefs = z.infer<typeof notificationPrefsSchema>;

type AccountStandingEntry = {
  id: string;
  reason: string | null;
  createdAt: string | null;
};

type SuspensionEntry = AccountStandingEntry & {
  until: string | null;
};

type BanEntry = AccountStandingEntry;

type BidLimitEntry = {
  id: string;
  limit: number | null;
  reason: string | null;
  createdAt: string | null;
};

type BuyerAccountStanding = {
  status: "active" | "warning" | "suspended" | "banned";
  summary: string;
  warnings: AccountStandingEntry[];
  suspensions: SuspensionEntry[];
  bans: BanEntry[];
  strikes: number;
  lastWarningAt: string | null;
  bidLimit: number | null;
  bidLimitHistory: BidLimitEntry[];
};

function normalizeNotificationPrefs(raw?: Prisma.JsonValue | null): NotificationPrefs {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
  const source = raw as Record<string, unknown>;
  const normalized: NotificationPrefs = { ...DEFAULT_NOTIFICATION_PREFS };
  (Object.keys(DEFAULT_NOTIFICATION_PREFS) as Array<keyof NotificationPrefs>).forEach((key) => {
    const value = source[key];
    if (typeof value === "boolean") {
      normalized[key] = value;
    }
  });
  return normalized;
}

function formatEventDate(value?: Date | null): string | null {
  if (!value) return null;
  return new Date(value).toISOString();
}

function parseMetadataReason(metadata?: Prisma.JsonValue | null): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const candidate = (metadata as Record<string, unknown>)["reason"];
  return typeof candidate === "string" ? candidate : null;
}

function parseMetadataUntil(metadata?: Prisma.JsonValue | null): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const candidate = (metadata as Record<string, unknown>)["until"];
  return typeof candidate === "string" ? candidate : null;
}

function parseMetadataLimit(metadata?: Prisma.JsonValue | null): number | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const candidate = (metadata as Record<string, unknown>)["limit"];
  if (typeof candidate === "number" && Number.isFinite(candidate)) return candidate;
  if (typeof candidate === "string" && candidate.trim().length > 0) {
    const parsed = Number(candidate);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return null;
}

function buildAccountStanding(user: {
  is_banned?: boolean | null;
  ban_reason?: string | null;
  suspended_until?: Date | string | null;
  suspension_reason?: string | null;
}, events: Array<{ id: string; action: string; metadata?: Prisma.JsonValue | null; created_at?: Date | null }>): BuyerAccountStanding {
  const warnings = events
    .filter((event) => event.action === "user.warned")
    .map((event) => ({
      id: event.id,
      reason: parseMetadataReason(event.metadata),
      createdAt: formatEventDate(event.created_at),
    }));

  const suspensions = events
    .filter((event) => event.action === "user.suspended")
    .map((event) => ({
      id: event.id,
      reason: parseMetadataReason(event.metadata),
      createdAt: formatEventDate(event.created_at),
      until: parseMetadataUntil(event.metadata),
    }));

  const bans = events
    .filter((event) => event.action === "user.banned" || event.action === "user.unbanned")
    .map((event) => ({
      id: event.id,
      reason: parseMetadataReason(event.metadata),
      createdAt: formatEventDate(event.created_at),
    }));

  const bidLimitEvents = events
    .filter((event) => event.action.startsWith("user.bid_limit"))
    .map((event) => ({
      id: event.id,
      limit: parseMetadataLimit(event.metadata),
      reason: parseMetadataReason(event.metadata),
      createdAt: formatEventDate(event.created_at),
    }));
  bidLimitEvents.sort((a, b) => {
    if (!a.createdAt && !b.createdAt) return 0;
    if (!a.createdAt) return 1;
    if (!b.createdAt) return -1;
    return b.createdAt.localeCompare(a.createdAt);
  });

  const now = Date.now();
  const suspendedUntil = user.suspended_until ? new Date(user.suspended_until) : null;
  const isSuspended = suspendedUntil ? suspendedUntil.getTime() > now : false;
  const isBanned = Boolean(user.is_banned);
  const status = isBanned ? "banned" : isSuspended ? "suspended" : warnings.length > 0 ? "warning" : "active";

  let summary = "Account is in good standing.";
  if (status === "banned") {
    summary = user.ban_reason ? `Banned: ${user.ban_reason}` : "Account has been banned.";
  } else if (status === "suspended") {
    const untilLabel = suspendedUntil ? suspendedUntil.toISOString() : "unknown time";
    const reasonLabel = user.suspension_reason ? ` (${user.suspension_reason})` : "";
    summary = `Suspended until ${untilLabel}${reasonLabel}.`;
  } else if (status === "warning" && warnings[0]?.reason) {
    summary = `Warning: ${warnings[0].reason}`;
  }

  return {
    status,
    summary,
    warnings,
    suspensions,
    bans,
    strikes: warnings.length,
    lastWarningAt: warnings[0]?.createdAt ?? null,
    bidLimit: bidLimitEvents.length > 0 ? bidLimitEvents[0].limit : null,
    bidLimitHistory: bidLimitEvents,
  };
}

type LoadedBuyerProfileData = {
  user: {
    id: string;
    email: string;
    name: string | null;
    phone: string | null;
    notification_prefs: Prisma.JsonValue | null;
    roles: string[];
    is_banned?: boolean | null;
    ban_reason?: string | null;
    suspended_until?: Date | string | null;
    suspension_reason?: string | null;
  };
  profile: { delivery_address: string | null } | null;
  accountStanding: BuyerAccountStanding;
};

async function loadBuyerProfileData(userId: string): Promise<LoadedBuyerProfileData | null> {
  const [user, profile, events] = await prisma.$transaction([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        notification_prefs: true,
        roles: true,
        is_banned: true,
        ban_reason: true,
        suspended_until: true,
        suspension_reason: true,
      },
    }),
    prisma.buyer_profiles.findUnique({
      where: { user_id: userId },
      select: { delivery_address: true },
    }),
    prisma.admin_audit_events.findMany({
      where: {
        entity_type: "user",
        entity_id: userId,
      },
      orderBy: { created_at: "desc" },
      take: 10,
      select: {
        id: true,
        action: true,
        metadata: true,
        created_at: true,
      },
    }),
  ]);

  if (!user) return null;

  return {
    user,
    profile,
    accountStanding: buildAccountStanding(user, events),
  };
}

function formatBuyerProfileResponse(data: LoadedBuyerProfileData) {
  const suspendedUntil = data.user.suspended_until ? new Date(data.user.suspended_until).toISOString() : null;
  const isSuspended = suspendedUntil ? new Date(suspendedUntil).getTime() > Date.now() : false;
  return {
    user: {
      id: data.user.id,
      email: data.user.email,
      name: data.user.name,
      phone: data.user.phone,
      deliveryAddress: data.profile?.delivery_address ?? null,
      notificationPrefs: normalizeNotificationPrefs(data.user.notification_prefs ?? null),
      roles: data.user.roles ?? [],
      isBanned: Boolean(data.user.is_banned),
      banReason: data.user.ban_reason ?? null,
      isSuspended,
      suspensionReason: data.user.suspension_reason ?? null,
      suspensionExpiresAt: suspendedUntil,
    },
    accountStanding: data.accountStanding,
  };
}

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

export async function getBuyerProfile(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }
  const profileData = await loadBuyerProfileData(req.user.id);
  if (!profileData) {
    res.status(404).json({ status: "error", message: "Profile not found" });
    return;
  }
  res.json({ status: "ok", data: formatBuyerProfileResponse(profileData) });
}

export async function updateBuyerProfile(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = buyerProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid profile payload", issues: parsed.error.flatten() });
    return;
  }

  const updates: Prisma.UserUpdateInput = {};
  const normalizedName = parsed.data.name?.trim();
  const normalizedPhone = parsed.data.phone?.trim();
  if (normalizedName) updates.name = normalizedName;
  if (normalizedPhone) updates.phone = normalizedPhone;
  if (parsed.data.notificationPrefs) updates.notification_prefs = parsed.data.notificationPrefs;

  try {
    if (Object.keys(updates).length > 0) {
      await prisma.user.update({
        where: { id: req.user.id },
        data: updates,
      });
    }

    if (parsed.data.deliveryAddress !== undefined) {
      const trimmed = parsed.data.deliveryAddress.trim();
      const addressValue = trimmed.length === 0 ? null : trimmed;
      await prisma.buyer_profiles.upsert({
        where: { user_id: req.user.id },
        create: { user_id: req.user.id, delivery_address: addressValue },
        update: { delivery_address: addressValue },
      });
    }

    const refreshed = await loadBuyerProfileData(req.user.id);
    if (!refreshed) {
      res.status(500).json({ status: "error", message: "Unable to load updated profile" });
      return;
    }

    res.json({ status: "ok", data: formatBuyerProfileResponse(refreshed) });
  } catch (error) {
    logger.error("Buyer profile update failed", error, { route: "/api/v1/buyer/profile" });
    res.status(500).json({ status: "error", message: "Unable to update profile" });
  }
}

export async function changeBuyerPassword(req: Request, res: Response): Promise<void> {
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
    logger.error("Buyer password change failed", error, { route: "/api/v1/buyer/profile/password" });
    res.status(500).json({ status: "error", message: "Unable to change password" });
  }
}

export async function listBuyerTransactions(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = transactionListSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: parsed.error.flatten() });
    return;
  }

  const userId = req.user.id;
  const { page, limit } = parsed.data;
  const skip = (page - 1) * limit;

  try {
    const [total, transactions] = await prisma.$transaction([
      prisma.transaction.count({ where: { payerId: userId } }),
      prisma.transaction.findMany({
        where: { payerId: userId },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          auction: {
            select: {
              id: true,
              title: true,
              seller: { select: { id: true, name: true, email: true, phone: true } },
            },
          },
          escrow_records: {
            orderBy: { created_at: "asc" },
            select: {
              id: true,
              status: true,
              held_amount: true,
              handover_deadline: true,
              confirmed_at: true,
              released_at: true,
              notes: true,
              created_at: true,
            },
          },
        },
      }),
    ]);

    const items = transactions.map((txn) => ({
      id: txn.id,
      type: txn.type,
      status: txn.status,
      createdAt: txn.createdAt?.toISOString() ?? null,
      grossAmount: txn.grossAmount,
      commissionAmount: txn.commission_amount ?? 0,
      netAmount: txn.netAmount,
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
      escrowRecords: txn.escrow_records.map((record) => ({
        id: record.id,
        status: record.status ?? null,
        heldAmount: record.held_amount ?? 0,
        handoverDeadline: record.handover_deadline?.toISOString() ?? null,
        confirmedAt: record.confirmed_at?.toISOString() ?? null,
        releasedAt: record.released_at?.toISOString() ?? null,
        notes: record.notes ?? null,
        createdAt: record.created_at?.toISOString() ?? null,
      })),
    }));

    res.json({
      status: "ok",
      data: {
        transactions: items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (error) {
    logger.error("Buyer transaction list failed", error, { route: "/api/v1/buyer/transactions" });
    res.status(500).json({ status: "error", message: "Failed to load transactions" });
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
