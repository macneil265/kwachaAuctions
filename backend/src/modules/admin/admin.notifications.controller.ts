import { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../../core/config/prisma";
import { logger } from "../../core/config/logger";
import { emitAdminNotifications } from "../notifications/notifications.service";
import { getAuditActor, recordAdminAuditEvent } from "./admin.audit.service";

const broadcastSchema = z.object({
  message: z.string().min(3).max(500),
  role: z.enum(["buyer", "seller", "admin"]).optional(),
});

const targetSchema = z.object({
  message: z.string().min(3).max(500),
  userId: z.string().uuid(),
});

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export async function listNotifications(req: Request, res: Response): Promise<void> {
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }
  try {
    const items = await prisma.notifications.findMany({
      orderBy: { created_at: "desc" },
      take: parsed.data.limit,
      include: { users: { select: { id: true, email: true, name: true } } },
    });
    res.json({
      status: "ok",
      data: {
        items: items.map((n) => ({
          id: n.id,
          message: n.message,
          type: n.type,
          createdAt: n.created_at,
          recipient: n.users,
          isRead: n.is_read ?? false,
        })),
      },
    });
  } catch (error) {
    logger.error("Admin list notifications failed", error, { route: "/api/v1/admin/notifications" });
    res.status(500).json({ status: "error", message: "Failed to list notifications" });
  }
}

export async function broadcastNotification(req: Request, res: Response): Promise<void> {
  const parsed = broadcastSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }
  try {
    const users = await prisma.user.findMany({
      where: parsed.data.role ? { roles: { has: parsed.data.role } } : {},
      select: { id: true },
    });
    const created = await prisma.$transaction(
      users.map((u) =>
        prisma.notifications.create({
          data: {
            recipient_id: u.id,
            message: parsed.data.message,
            type: "new_message",
            channels: ["in_app"],
          },
        }),
      ),
    );
    emitAdminNotifications(created);
    res.json({ status: "ok", message: "Broadcast sent", data: { created: created.length } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "notification.broadcast",
      entityType: "notification",
      metadata: { count: created.length, role: parsed.data.role ?? "all" },
    });
  } catch (error) {
    logger.error("Admin broadcast notification failed", error, { route: "/api/v1/admin/notifications/broadcast" });
    res.status(500).json({ status: "error", message: "Failed to send broadcast" });
  }
}

export async function sendTargetedNotification(req: Request, res: Response): Promise<void> {
  const parsed = targetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }
  try {
    const created = await prisma.notifications.create({
      data: {
        recipient_id: parsed.data.userId,
        message: parsed.data.message,
        type: "new_message",
        channels: ["in_app"],
      },
    });
    emitAdminNotifications([created]);
    res.json({ status: "ok", message: "Notification sent", data: { id: created.id } });
    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "notification.targeted",
      entityType: "notification",
      entityId: created.id,
      metadata: { userId: parsed.data.userId },
    });
  } catch (error) {
    logger.error("Admin targeted notification failed", error, { route: "/api/v1/admin/notifications/target" });
    res.status(500).json({ status: "error", message: "Failed to send notification" });
  }
}

const markReadSchema = z.object({ id: z.string().uuid() });

export async function markNotificationRead(req: Request, res: Response): Promise<void> {
  const parsed = markReadSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid notification ID", issues: parsed.error.flatten() });
    return;
  }

  try {
    await prisma.notifications.update({
      where: { id: parsed.data.id },
      data: { is_read: true },
    });
    res.json({ status: "ok", message: "Marked as read" });
  } catch (error) {
    logger.error("Admin mark notification read failed", error, { route: "/api/v1/admin/notifications/:id/read" });
    res.status(500).json({ status: "error", message: "Failed to mark notification" });
  }
}

// emitAdminNotifications moved to notifications service
