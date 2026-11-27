import { Prisma, escrow_status, notification_type, transaction_status } from "@prisma/client";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
const REMINDER_24H_MS = 24 * 60 * 60 * 1000;
const REMINDER_4H_MS = 4 * 60 * 60 * 1000;

async function runPaymentWindowChecks() {
  try {
    const now = new Date();
    const records = await prisma.escrow_records.findMany({
      where: {
        status: escrow_status.held,
        handover_deadline: { not: null },
      },
      include: {
        transactions: {
          select: {
            id: true,
            auctionId: true,
            payerId: true,
            payeeId: true,
          },
        },
        auctions: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });

    for (const record of records) {
      if (!record.transactions) continue;
      const deadline = record.handover_deadline;
      if (!deadline) continue;
      const msLeft = deadline.getTime() - now.getTime();
      const auctionLabel = record.auctions?.title ?? record.auction_id;
      const waitList: Array<{
        update: Prisma.escrow_recordsUpdateInput;
        notify?: Array<Parameters<typeof createNotifications>[0][0]>;
      }> = [];

      const notificationMessages: Array<Parameters<typeof createNotifications>[0][0]> = [];
      let needOverdueWork = false;

      if (msLeft <= REMINDER_24H_MS && !record.payment_reminder_24_sent) {
        notificationMessages.push({
          recipientId: record.buyer_id,
          type: notification_type.payment_due,
          message: `Payment for ${auctionLabel} is due within 24 hours. Complete your PayChangu checkout to keep funds in escrow.`,
          auctionId: record.auction_id,
          transactionId: record.transaction_id,
        });
        waitList.push({ update: { payment_reminder_24_sent: true } });
      }

      if (msLeft <= REMINDER_4H_MS && !record.payment_reminder_4_sent) {
        notificationMessages.push({
          recipientId: record.buyer_id,
          type: notification_type.payment_due,
          message: `Payment for ${auctionLabel} is due within 4 hours. Complete your PayChangu checkout or the sale will be cancelled.`,
          auctionId: record.auction_id,
          transactionId: record.transaction_id,
        });
        waitList.push({ update: { payment_reminder_4_sent: true } });
      }

      if (msLeft <= 0 && !record.payment_overdue_notified) {
        needOverdueWork = true;
        notificationMessages.push({
          recipientId: record.buyer_id,
          type: notification_type.payment_due,
          message: `Payment window expired for ${auctionLabel}. The auction has been cancelled and the bid forfeited.`,
          auctionId: record.auction_id,
          transactionId: record.transaction_id,
        });
          if (record.transactions.payeeId) {
            notificationMessages.push({
            recipientId: record.transactions.payeeId,
            type: notification_type.payment_due,
            message: `Buyer failed to settle ${auctionLabel}. Escrow has been closed and the auction cancelled.`,
            auctionId: record.auction_id,
            transactionId: record.transaction_id,
          });
        }
        waitList.push({
          update: {
            payment_overdue_notified: true,
            status: escrow_status.disputed,
            notes: `Payment window expired at ${deadline.toISOString()}`,
          },
        });
      }

      if (notificationMessages.length > 0) {
        await createNotifications(notificationMessages);
      }

      for (const entry of waitList) {
        await prisma.escrow_records.update({
          where: { id: record.id },
          data: entry.update,
        });
      }

      if (needOverdueWork) {
        await prisma.transaction.update({
          where: { id: record.transactions.id },
          data: { status: transaction_status.failed },
        });
        if (record.transactions.auctionId) {
          await prisma.auction.update({
            where: { id: record.transactions.auctionId },
            data: { status: "cancelled" },
          });
        }
        const adminIds = await listAdminRecipientIds();
        if (adminIds.length) {
          const adminNotifs = adminIds.map((adminId) => ({
            recipientId: adminId,
            type: notification_type.payment_due,
            message: `Payment window expired for ${auctionLabel}. Admin follow-up required.`,
            auctionId: record.auction_id,
            transactionId: record.transaction_id,
          }));
          const created = await createNotifications(adminNotifs);
          emitAdminNotifications(created);
        }
      }
    }
  } catch (error) {
    logger.error("Payment window checker failed", error);
  }
}

export function schedulePaymentWindowChecks() {
  void runPaymentWindowChecks();
  setInterval(() => void runPaymentWindowChecks(), CHECK_INTERVAL_MS);
}
