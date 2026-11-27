import { notification_type } from "@prisma/client";
import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { signImpersonationToken } from "../../core/utils/auth";
import { emitAdminActivity } from "../notifications/admin-activity.service";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";
import { getAuditActor, recordAdminAuditEvent } from "./admin.audit.service";

const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  role: z.enum(["buyer", "seller", "admin"]).optional(),
  search: z.string().trim().min(1).max(120).optional(),
  verified: z.enum(["true", "false"]).optional(),
  banned: z.enum(["true", "false"]).optional(),
  suspended: z.enum(["true", "false"]).optional(),
});

const userIdParamsSchema = z.object({
  id: z.string().uuid(),
});

const updateUserRolesBodySchema = z.object({
  roles: z.array(z.enum(["buyer", "seller", "admin"])).min(1).max(3),
});

const banBodySchema = z.object({
  reason: z.string().min(5).max(500),
});

const warnBodySchema = z.object({
  reason: z.string().min(3).max(500),
});

const suspendBodySchema = z.object({
  reason: z.string().min(3).max(500),
  durationHours: z.coerce.number().int().min(1).max(720),
});

const bidLimitBodySchema = z.object({
  limit: z.number().int().min(0).nullable().optional(),
  reason: z.string().trim().min(3).max(200).optional(),
});

const profileQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

const impersonateSchema = z.object({
  reason: z.string().min(3).max(200).optional(),
});

const exportUsersSchema = z.object({
  role: z.enum(["buyer", "seller", "admin"]).optional(),
  search: z.string().trim().min(1).max(120).optional(),
  verified: z.enum(["true", "false"]).optional(),
  banned: z.enum(["true", "false"]).optional(),
  suspended: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
});

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (text.includes('"') || text.includes(",") || text.includes("\n")) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

async function notifyUserAction(userId: string, message: string, actor?: { actorEmail: string | null; actorId: string | null }) {
  await createNotifications([
    {
      recipientId: userId,
      type: notification_type.new_message,
      message,
    },
  ]);

  const adminIds = await listAdminRecipientIds();
  const adminCreated = await createNotifications(
    adminIds.map((adminId) => ({
      recipientId: adminId,
      type: notification_type.new_message,
      message,
    })),
  );
  emitAdminNotifications(adminCreated);
  emitAdminActivity({
    id: `user:${userId}:${Date.now()}`,
    type: "user",
    message,
    timestamp: new Date().toISOString(),
    actor: actor?.actorEmail ?? actor?.actorId ?? null,
  });
}

function normalizeRoles(roles: Array<"buyer" | "seller" | "admin">): Array<"buyer" | "seller" | "admin"> {
  const unique = Array.from(new Set(roles));
  if (!unique.includes("buyer")) {
    unique.unshift("buyer");
  }
  return unique;
}

function isSuspendedUntil(raw: unknown): boolean {
  if (!raw) return false;
  const value = raw instanceof Date ? raw : new Date(String(raw));
  if (Number.isNaN(value.getTime())) return false;
  return value.getTime() > Date.now();
}

export async function listUsers(req: Request, res: Response): Promise<void> {
  const parsed = listUsersQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const { page, limit, role, search, verified, banned, suspended } = parsed.data;
  const skip = (page - 1) * limit;
  const now = new Date();
  const where = {
    ...(role ? { roles: { has: role } } : {}),
    ...(search
      ? {
          OR: [{ email: { contains: search, mode: "insensitive" as const } }, { name: { contains: search, mode: "insensitive" as const } }],
        }
      : {}),
    ...(verified ? { is_verified: verified === "true" } : {}),
    ...(banned ? { is_banned: banned === "true" } : {}),
    ...(suspended === "true"
      ? { suspended_until: { gt: now } }
      : suspended === "false"
        ? { OR: [{ suspended_until: null }, { suspended_until: { lte: now } }] }
        : {}),
  };

  try {
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          name: true,
          roles: true,
          is_verified: true,
          is_banned: true,
          ban_reason: true,
          suspended_until: true,
          suspension_reason: true,
          createdAt: true,
          authIdentities: {
            select: { provider: true },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    res.json({
      status: "ok",
      data: {
        items: items.map((user) => ({
          id: user.id,
          email: user.email,
          name: user.name,
          roles: user.roles,
          isVerified: Boolean(user.is_verified),
          isBanned: Boolean(user.is_banned),
          banReason: user.ban_reason ?? null,
          isSuspended: isSuspendedUntil(user.suspended_until),
          suspendedUntil: user.suspended_until ?? null,
          suspensionReason: user.suspension_reason ?? null,
          createdAt: user.createdAt,
          authProviders: user.authIdentities.map((identity) => identity.provider),
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (error) {
    logger.error("Admin list users failed", error, { route: "/api/v1/admin/users" });
    res.status(500).json({ status: "error", message: "Failed to list users" });
  }
}

export async function updateUserRoles(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ status: "error", message: "Invalid user id", issues: parsedParams.error.flatten() });
    return;
  }

  const parsedBody = updateUserRolesBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsedBody.error.flatten() });
    return;
  }

  try {
    const updated = await prisma.user.update({
      where: { id: parsedParams.data.id },
      data: { roles: normalizeRoles(parsedBody.data.roles) as any },
      select: {
        id: true,
        email: true,
        name: true,
        roles: true,
        is_verified: true,
        is_banned: true,
        createdAt: true,
      },
    });

    res.json({
      status: "ok",
      message: "User roles updated",
      data: {
        user: {
          id: updated.id,
          email: updated.email,
          name: updated.name,
          roles: updated.roles,
          isVerified: Boolean(updated.is_verified),
          isBanned: Boolean(updated.is_banned),
          createdAt: updated.createdAt,
        },
      },
    });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "user.roles_updated",
      entityType: "user",
      entityId: updated.id,
      metadata: { roles: updated.roles },
    });
  } catch (error) {
    logger.error("Admin update user roles failed", error, { route: "/api/v1/admin/users/:id/roles" });
    res.status(500).json({ status: "error", message: "Failed to update roles" });
  }
}

export async function verifyUser(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ status: "error", message: "Invalid user id", issues: parsedParams.error.flatten() });
    return;
  }
  try {
    const updated = await prisma.user.update({
      where: { id: parsedParams.data.id },
      data: { is_verified: true },
      select: { id: true, email: true, name: true, roles: true, is_verified: true, is_banned: true, createdAt: true },
    });
    res.json({ status: "ok", message: "User verified", data: { user: updated } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "user.verified",
      entityType: "user",
      entityId: updated.id,
    });
    try {
      await notifyUserAction(updated.id, "Your account has been verified by an admin.", actor);
    } catch (notifyError) {
      logger.warn("Failed to notify about user verification", { userId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin verify user failed", error, { route: "/api/v1/admin/users/:id/verify" });
    res.status(500).json({ status: "error", message: "Failed to verify user" });
  }
}

export async function banUser(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  const parsedBody = banBodySchema.safeParse(req.body);
  if (!parsedParams.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedParams.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }
  try {
    const updated = await prisma.user.update({
      where: { id: parsedParams.data.id },
      data: { is_banned: true, ban_reason: parsedBody.data.reason },
      select: { id: true, email: true, name: true, roles: true, is_verified: true, is_banned: true, ban_reason: true, createdAt: true },
    });
    res.json({ status: "ok", message: "User banned", data: { user: updated } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "user.banned",
      entityType: "user",
      entityId: updated.id,
      metadata: { reason: parsedBody.data.reason },
    });
    try {
      await notifyUserAction(updated.id, `Your account has been banned. Reason: ${parsedBody.data.reason}`, actor);
    } catch (notifyError) {
      logger.warn("Failed to notify about user ban", { userId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin ban user failed", error, { route: "/api/v1/admin/users/:id/ban" });
    res.status(500).json({ status: "error", message: "Failed to ban user" });
  }
}

export async function suspendUser(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  const parsedBody = suspendBodySchema.safeParse(req.body);
  if (!parsedParams.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedParams.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }
  const until = new Date(Date.now() + parsedBody.data.durationHours * 60 * 60 * 1000);
  try {
    const updated = await prisma.user.update({
      where: { id: parsedParams.data.id },
      data: { suspended_until: until, suspension_reason: parsedBody.data.reason },
      select: { id: true, email: true, name: true, roles: true, suspended_until: true, suspension_reason: true, is_banned: true, createdAt: true },
    });
    res.json({
      status: "ok",
      message: "User suspended",
      data: {
        user: {
          id: updated.id,
          email: updated.email,
          name: updated.name,
          roles: updated.roles,
          suspendedUntil: updated.suspended_until,
          suspensionReason: updated.suspension_reason,
        },
      },
    });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "user.suspended",
      entityType: "user",
      entityId: updated.id,
      metadata: { until: until.toISOString(), reason: parsedBody.data.reason },
    });
    try {
      await notifyUserAction(updated.id, `Your account has been suspended until ${until.toISOString()}. Reason: ${parsedBody.data.reason}`, actor);
    } catch (notifyError) {
      logger.warn("Failed to notify about user suspension", { userId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin suspend user failed", error, { route: "/api/v1/admin/users/:id/suspend" });
    res.status(500).json({ status: "error", message: "Failed to suspend user" });
  }
}

export async function unsuspendUser(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ status: "error", message: "Invalid user id", issues: parsedParams.error.flatten() });
    return;
  }
  try {
    const updated = await prisma.user.update({
      where: { id: parsedParams.data.id },
      data: { suspended_until: null, suspension_reason: null },
      select: { id: true, email: true, name: true, roles: true, suspended_until: true, suspension_reason: true, createdAt: true },
    });
    res.json({ status: "ok", message: "User suspension lifted", data: { user: updated } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "user.unsuspended",
      entityType: "user",
      entityId: updated.id,
    });
    try {
      await notifyUserAction(updated.id, "Your account suspension has been lifted.", actor);
    } catch (notifyError) {
      logger.warn("Failed to notify about suspension lift", { userId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin unsuspend user failed", error, { route: "/api/v1/admin/users/:id/unsuspend" });
    res.status(500).json({ status: "error", message: "Failed to lift suspension" });
  }
}

export async function unbanUser(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ status: "error", message: "Invalid user id", issues: parsedParams.error.flatten() });
    return;
  }
  try {
    const updated = await prisma.user.update({
      where: { id: parsedParams.data.id },
      data: { is_banned: false, ban_reason: null },
      select: { id: true, email: true, name: true, roles: true, is_verified: true, is_banned: true, ban_reason: true, createdAt: true },
    });
    res.json({ status: "ok", message: "User unbanned", data: { user: updated } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "user.unbanned",
      entityType: "user",
      entityId: updated.id,
    });
    try {
      await notifyUserAction(updated.id, "Your account ban has been lifted.", actor);
    } catch (notifyError) {
      logger.warn("Failed to notify about user unban", { userId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin unban user failed", error, { route: "/api/v1/admin/users/:id/unban" });
    res.status(500).json({ status: "error", message: "Failed to unban user" });
  }
}

export async function warnUser(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  const parsedBody = warnBodySchema.safeParse(req.body);
  if (!parsedParams.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedParams.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }
  // For now, just acknowledge; could integrate notifications later.
  res.json({ status: "ok", message: "Warning recorded (no-op storage)", data: { userId: parsedParams.data.id, reason: parsedBody.data.reason } });
  const actor = getAuditActor(req);
  void recordAdminAuditEvent({
    ...actor,
    action: "user.warned",
    entityType: "user",
    entityId: parsedParams.data.id,
    metadata: { reason: parsedBody.data.reason },
  });
  try {
    await notifyUserAction(parsedParams.data.id, `Admin warning: ${parsedBody.data.reason}`, actor);
  } catch (notifyError) {
    logger.warn("Failed to notify about user warning", { userId: parsedParams.data.id, error: notifyError });
  }
}

export async function resetBidLimit(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ status: "error", message: "Invalid user id", issues: parsedParams.error.flatten() });
    return;
  }
  const parsedBody = bidLimitBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: parsedBody.error.flatten() });
    return;
  }

  const limitValue = parsedBody.data.limit ?? null;
  const reason = parsedBody.data.reason?.trim() || (limitValue === null ? "Bid limit removed" : "Bid limit updated");
  const message =
    limitValue !== null
      ? `Bid limit set to ${limitValue.toLocaleString()}`
      : "Bid limit cleared by admin";

  res.json({ status: "ok", message });
  const actor = getAuditActor(req);
  void recordAdminAuditEvent({
    ...actor,
    action: "user.bid_limit_reset",
    entityType: "user",
    entityId: parsedParams.data.id,
    metadata: { limit: limitValue, reason },
  });
  try {
    await notifyUserAction(
      parsedParams.data.id,
      limitValue !== null ? `Your bid limit is now ${limitValue.toLocaleString()}.` : "Your bid limit has been cleared.",
      actor,
    );
  } catch (notifyError) {
    logger.warn("Failed to notify about bid limit reset", { userId: parsedParams.data.id, error: notifyError });
  }
}

export async function getUserSummary(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ status: "error", message: "Invalid user id", issues: parsedParams.error.flatten() });
    return;
  }
  const userId = parsedParams.data.id;
  try {
    const [auctions, bids, disputes] = await prisma.$transaction([
      prisma.auction.count({ where: { sellerId: userId } }),
      prisma.bid.count({ where: { bidderId: userId } }),
      prisma.disputes.count({ where: { raised_by_id: userId } }),
    ]);
    res.json({
      status: "ok",
      data: { auctions, bids, disputes },
    });
  } catch (error) {
    logger.error("Admin user summary failed", error, { route: "/api/v1/admin/users/:id/summary" });
    res.status(500).json({ status: "error", message: "Failed to load summary" });
  }
}

export async function getUserProfile(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  const parsedQuery = profileQuerySchema.safeParse(req.query);
  if (!parsedParams.success || !parsedQuery.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedParams.error?.flatten(), ...parsedQuery.error?.flatten() } });
    return;
  }

  const userId = parsedParams.data.id;
  const limit = parsedQuery.data.limit;

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        roles: true,
        is_verified: true,
        is_banned: true,
        ban_reason: true,
        suspended_until: true,
        suspension_reason: true,
        createdAt: true,
      },
    });

    if (!user) {
      res.status(404).json({ status: "error", message: "User not found" });
      return;
    }

    const [auctions, bids, transactions, messages, disputes] = await prisma.$transaction([
      prisma.auction.findMany({
        where: { sellerId: userId },
        orderBy: { createdAt: "desc" },
        take: limit,
        include: { _count: { select: { bids: true } } },
      }),
      prisma.bid.findMany({
        where: { bidderId: userId },
        orderBy: { placedAt: "desc" },
        take: limit,
        include: { auction: { select: { id: true, title: true } } },
      }),
      prisma.transaction.findMany({
        where: { OR: [{ payerId: userId }, { payeeId: userId }] },
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.messages.findMany({
        where: { OR: [{ sender_id: userId }, { recipient_id: userId }] },
        orderBy: { created_at: "desc" },
        take: limit,
      }),
      prisma.disputes.findMany({
        where: { raised_by_id: userId },
        orderBy: { created_at: "desc" },
        take: limit,
      }),
    ]);

    res.json({
      status: "ok",
      data: {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          roles: user.roles,
          isVerified: Boolean(user.is_verified),
          isBanned: Boolean(user.is_banned),
          banReason: user.ban_reason ?? null,
          isSuspended: isSuspendedUntil(user.suspended_until),
          suspendedUntil: user.suspended_until ?? null,
          suspensionReason: user.suspension_reason ?? null,
          createdAt: user.createdAt,
        },
        auctions: auctions.map((auction) => ({
          id: auction.id,
          title: auction.title,
          status: auction.status,
          currentPrice: auction.currentPrice,
          reservePrice: auction.reservePrice ?? null,
          buyItNowPrice: auction.buyItNowPrice ?? null,
          bidCount: auction._count?.bids ?? 0,
          endTime: auction.end_time,
          createdAt: auction.createdAt,
        })),
        bids: bids.map((bid) => ({
          id: bid.id,
          auctionId: bid.auctionId,
          auctionTitle: bid.auction?.title ?? null,
          amount: bid.amount,
          isProxyBid: Boolean(bid.isProxyBid),
          isWinningBid: Boolean(bid.is_winning_bid),
          placedAt: bid.placedAt,
        })),
        transactions: transactions.map((tx) => ({
          id: tx.id,
          type: tx.type,
          status: tx.status,
          auctionId: tx.auctionId,
          payerId: tx.payerId,
          payeeId: tx.payeeId,
          grossAmount: tx.grossAmount,
          netAmount: tx.netAmount,
          createdAt: tx.createdAt,
        })),
        messages: messages.map((msg) => ({
          id: msg.id,
          auctionId: msg.auction_id,
          transactionId: msg.transaction_id,
          content: msg.content ?? null,
          imageUrl: msg.image_url ?? null,
          isSystem: Boolean(msg.is_system_message),
          isRead: Boolean(msg.is_read),
          direction: msg.sender_id === userId ? "sent" : "received",
          counterpartyId: msg.sender_id === userId ? msg.recipient_id : msg.sender_id,
          createdAt: msg.created_at,
        })),
        disputes: disputes.map((d) => ({
          id: d.id,
          reason: d.reason,
          status: d.status,
          auctionId: d.auction_id,
          transactionId: d.transaction_id,
          raisedByRole: d.raised_by_role,
          createdAt: d.created_at,
        })),
      },
    });
  } catch (error) {
    logger.error("Admin user profile failed", error, { route: "/api/v1/admin/users/:id/profile" });
    res.status(500).json({ status: "error", message: "Failed to load user profile" });
  }
}

export async function impersonateUser(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  const parsedBody = impersonateSchema.safeParse(req.body ?? {});
  if (!parsedParams.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedParams.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: parsedParams.data.id },
      select: { id: true, email: true, name: true },
    });
    if (!user) {
      res.status(404).json({ status: "error", message: "User not found" });
      return;
    }

    const token = signImpersonationToken({
      sub: user.id,
      email: user.email,
      impersonatedBy: req.user?.id ?? "unknown",
      readOnly: true,
    });

    res.json({
      status: "ok",
      data: { token, user },
    });

    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "user.impersonated",
      entityType: "user",
      entityId: user.id,
      metadata: { reason: parsedBody.data.reason ?? null },
    });
  } catch (error) {
    logger.error("Admin impersonate user failed", error, { route: "/api/v1/admin/users/:id/impersonate" });
    res.status(500).json({ status: "error", message: "Failed to impersonate user" });
  }
}

export async function exportUsersCsv(req: Request, res: Response): Promise<void> {
  const parsed = exportUsersSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const { role, search, verified, banned, suspended, limit } = parsed.data;
  const now = new Date();
  const where = {
    ...(role ? { roles: { has: role } } : {}),
    ...(search
      ? {
          OR: [{ email: { contains: search, mode: "insensitive" as const } }, { name: { contains: search, mode: "insensitive" as const } }],
        }
      : {}),
    ...(verified ? { is_verified: verified === "true" } : {}),
    ...(banned ? { is_banned: banned === "true" } : {}),
    ...(suspended === "true"
      ? { suspended_until: { gt: now } }
      : suspended === "false"
        ? { OR: [{ suspended_until: null }, { suspended_until: { lte: now } }] }
        : {}),
  };

  try {
    const users = await prisma.user.findMany({
      where,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        name: true,
        roles: true,
        is_verified: true,
        is_banned: true,
        ban_reason: true,
        suspended_until: true,
        suspension_reason: true,
        createdAt: true,
      },
    });

    const rows = [
      ["id", "email", "name", "roles", "verified", "banned", "banReason", "suspendedUntil", "suspensionReason", "createdAt"],
      ...users.map((user) => [
        user.id,
        user.email,
        user.name,
        user.roles.join("|"),
        user.is_verified ? "true" : "false",
        user.is_banned ? "true" : "false",
        user.ban_reason ?? "",
        user.suspended_until?.toISOString?.() ?? "",
        user.suspension_reason ?? "",
        user.createdAt?.toISOString?.() ?? "",
      ]),
    ];

    const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\n");
    const filename = `users-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (error) {
    logger.error("Admin export users failed", error, { route: "/api/v1/admin/users/export" });
    res.status(500).json({ status: "error", message: "Failed to export users" });
  }
}
