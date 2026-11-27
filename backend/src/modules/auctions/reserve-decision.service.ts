import { notification_type } from "@prisma/client";
import { prisma } from "../../core/config/prisma";
import { logger } from "../../core/config/logger";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";
import { emitAdminActivity } from "../notifications/admin-activity.service";

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
let isRunning = false;

async function getReserveDecisionHours(): Promise<number> {
  try {
    const record = await prisma.app_settings.findUnique({ where: { key: "admin_config" } });
    const value = record?.value as Record<string, unknown> | null;
    const hours = typeof value?.reserveDecisionHours === "number" ? value.reserveDecisionHours : 48;
    return Number.isFinite(hours) && hours > 0 ? hours : 48;
  } catch (error) {
    logger.warn("Unable to read reserve decision hours", { error: error instanceof Error ? error.message : error });
    return 48;
  }
}

function normalizeMetadata(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

async function runReserveDecisionChecks(): Promise<void> {
  if (isRunning) return;
  isRunning = true;
  try {
    const decisionHours = await getReserveDecisionHours();
    const cutoff = new Date(Date.now() - decisionHours * 60 * 60 * 1000);
    const auctions = await prisma.auction.findMany({
      where: {
        status: "reserve_not_met",
        end_time: { lte: cutoff },
      },
      include: {
        seller: { select: { id: true, email: true, name: true } },
        bids: {
          take: 1,
          orderBy: [{ amount: "desc" }, { placedAt: "desc" }],
          include: { bidder: { select: { id: true } } },
        },
      },
    });

    if (auctions.length === 0) return;

    const adminIds = await listAdminRecipientIds();
    for (const auction of auctions) {
      const meta = normalizeMetadata(auction.metadata);
      const now = new Date();
      const action = auction.bids[0] ? "accept" : "cancel";
      const updateData: any = {
        status: action === "accept" ? "awaiting_payment" : "cancelled",
        metadata: {
          ...meta,
          reserveDecisionAuto: {
            action,
            processedAt: now.toISOString(),
            decisionHours,
            bidderId: auction.bids[0]?.bidderId ?? null,
            bidAmount: auction.bids[0]?.amount ?? null,
          },
        },
      };

      if (action === "accept" && auction.bids[0]) {
        updateData.winnerId = auction.bids[0].bidderId;
        updateData.winning_bid = auction.bids[0].amount;
      }

      const updated = await prisma.auction.update({
        where: { id: auction.id },
        data: updateData,
      });

      type ReserveDecisionNotification = {
        recipientId: string;
        type: notification_type;
        message: string;
        auctionId?: string | null;
      };
      const notifications: ReserveDecisionNotification[] = [];
      const auctionLabel = auction.title ?? auction.id;

      if (auction.sellerId) {
        notifications.push({
          recipientId: auction.sellerId,
          type: notification_type.reserve_not_met,
          message:
            action === "accept"
              ? `Reserve decision window for ${auctionLabel} expired. Highest bid was accepted automatically.`
              : `Reserve decision window for ${auctionLabel} expired with no bids; auction was cancelled.`,
          auctionId: auction.id,
        });
      }

      if (action === "accept" && auction.bids[0]?.bidderId) {
        notifications.push({
          recipientId: auction.bids[0].bidderId,
          type: notification_type.payment_due,
          message: `Your highest bid was accepted for ${auctionLabel}. Complete payment to keep the escrow alive.`,
          auctionId: auction.id,
        });
      }

      if (adminIds.length) {
        const adminNotifs = adminIds.map((adminId) => ({
          recipientId: adminId,
          type: notification_type.new_message,
          message:
            action === "accept"
              ? `Reserve decision window elapsed for ${auctionLabel}; highest bid accepted automatically.`
              : `Reserve decision window elapsed for ${auctionLabel}; auction cancelled with no bids.`,
          auctionId: auction.id,
        }));
        notifications.push(...adminNotifs);
      }

      if (notifications.length > 0) {
        const created = await createNotifications(notifications);
        if (adminIds.length) {
          emitAdminNotifications(created.filter((item) => adminIds.includes(item.recipient_id)));
        }
      }

      emitAdminActivity({
        id: `reserve-auto:${auction.id}`,
        type: "listing",
        message:
          action === "accept"
            ? `Reserve decision window auto-accepted highest bid for ${auctionLabel}.`
            : `Reserve decision window auto-cancelled ${auctionLabel} after no bids.`,
        timestamp: now.toISOString(),
        auctionId: auction.id,
        metadata: { action, hasTopBid: action === "accept", bidderId: auction.bids[0]?.bidderId ?? null },
      });
    }
  } catch (error) {
    logger.error("Reserve decision checker failed", error);
  } finally {
    isRunning = false;
  }
}

export function scheduleReserveDecisionChecks() {
  void runReserveDecisionChecks();
  setInterval(() => void runReserveDecisionChecks(), CHECK_INTERVAL_MS);
}
