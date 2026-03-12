import { notification_type } from "@prisma/client";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { getAdminRoom, getIO, getUserRoom } from "../../core/config/socket";

type NotificationCreateInput = {
  recipientId: string;
  type: notification_type;
  message: string;
  auctionId?: string | null;
  transactionId?: string | null;
  channels?: string[];
};

type NotificationRecord = {
  id: string;
  message: string;
  type: string;
  created_at: Date | null;
  recipient_id: string;
  is_read: boolean | null;
};

export async function createNotifications(inputs: NotificationCreateInput[]): Promise<NotificationRecord[]> {
  if (inputs.length === 0) return [];
  const created = await prisma.$transaction(
    inputs.map((input) =>
      prisma.notifications.create({
        data: {
          recipient_id: input.recipientId,
          type: input.type,
          message: input.message,
          auction_id: input.auctionId ?? null,
          transaction_id: input.transactionId ?? null,
          channels: input.channels ?? ["in_app"],
        },
      }),
    ),
  );
  emitUserNotifications(created);
  return created;
}

export async function listAdminRecipientIds(): Promise<string[]> {
  const admins = await prisma.user.findMany({
    where: { roles: { has: "admin" } },
    select: { id: true },
  });
  return admins.map((admin) => admin.id);
}

export function emitAdminNotifications(items: NotificationRecord[]): void {
  if (items.length === 0) return;
  try {
    const io = getIO();
    const room = getAdminRoom();
    for (const item of items) {
      io.to(room).emit("admin:notification", {
        id: item.id,
        message: item.message,
        type: item.type,
        createdAt: item.created_at,
        recipient: { id: item.recipient_id },
        isRead: item.is_read ?? false,
      });
    }
  } catch (error) {
    logger.warn("Admin notification socket emit failed", { error: (error as Error).message });
  }
}

export function emitUserNotifications(items: NotificationRecord[]): void {
  if (items.length === 0) return;
  try {
    const io = getIO();
    for (const item of items) {
      io.to(getUserRoom(item.recipient_id)).emit("notification:new", {
        id: item.id,
        message: item.message,
        type: item.type,
        createdAt: item.created_at,
        isRead: item.is_read ?? false,
        recipient: { id: item.recipient_id },
      });
    }
  } catch (error) {
    logger.warn("User notification socket emit failed", { error: (error as Error).message });
  }
}
