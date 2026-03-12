import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  unread: z.enum(["true", "false"]).optional(),
});

const idSchema = z.object({
  id: z.string().uuid(),
});

export async function listUserNotifications(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const { limit, unread } = parsed.data;
  try {
    const items = await prisma.notifications.findMany({
      where: {
        recipient_id: req.user.id,
        ...(unread === "true" ? { is_read: false } : {}),
      },
      orderBy: { created_at: "desc" },
      take: limit,
    });

    res.json({
      status: "ok",
      data: {
        items: items.map((n) => ({
          id: n.id,
          message: n.message,
          type: n.type,
          createdAt: n.created_at,
          isRead: n.is_read ?? false,
          auctionId: n.auction_id ?? null,
          transactionId: n.transaction_id ?? null,
        })),
      },
    });
  } catch (error) {
    logger.error("List user notifications failed", error, { route: "/api/v1/notifications" });
    res.status(500).json({ status: "error", message: "Failed to load notifications" });
  }
}

export async function markNotificationRead(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = idSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid notification id", issues: parsed.error.flatten() });
    return;
  }

  try {
    const existing = await prisma.notifications.findFirst({
      where: { id: parsed.data.id, recipient_id: req.user.id },
    });
    if (!existing) {
      res.status(404).json({ status: "error", message: "Notification not found" });
      return;
    }

    const updated = await prisma.notifications.update({
      where: { id: existing.id },
      data: { is_read: true },
    });

    res.json({
      status: "ok",
      data: {
        notification: {
          id: updated.id,
          isRead: updated.is_read ?? false,
        },
      },
    });
  } catch (error) {
    logger.error("Mark notification read failed", error, { route: "/api/v1/notifications/:id/read" });
    res.status(500).json({ status: "error", message: "Failed to update notification" });
  }
}

export async function markAllNotificationsRead(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const result = await prisma.notifications.updateMany({
      where: { recipient_id: req.user.id, is_read: false },
      data: { is_read: true },
    });
    res.json({ status: "ok", data: { updated: result.count } });
  } catch (error) {
    logger.error("Mark all notifications read failed", error, { route: "/api/v1/notifications/read-all" });
    res.status(500).json({ status: "error", message: "Failed to update notifications" });
  }
}
