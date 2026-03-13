import { Request, Response } from "express";
import { escrow_status, transaction_status } from "@prisma/client";
import { prisma } from "../../core/config/prisma";

export async function getSellerFinance(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const sellerId = req.user.id;

    const [transactions, escrowRecords, pendingBalance, payoutRequests] = await prisma.$transaction([
      prisma.transaction.findMany({
        where: {
          payeeId: sellerId,
          status: { in: [transaction_status.completed, transaction_status.pending, transaction_status.failed] },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          type: true,
          status: true,
          grossAmount: true,
          commissionRate: true,
          commission_amount: true,
          netAmount: true,
          createdAt: true,
          auctionId: true,
        },
      }),
      prisma.escrow_records.findMany({
        where: { seller_id: sellerId },
        orderBy: { created_at: "desc" },
        take: 20,
        select: {
          id: true,
          auction_id: true,
          held_amount: true,
          status: true,
          created_at: true,
          released_at: true,
        },
      }),
      prisma.escrow_records.aggregate({
        _sum: { held_amount: true },
        where: { seller_id: sellerId, status: escrow_status.held },
      }),
      prisma.seller_payout_requests.findMany({
        where: { seller_id: sellerId },
        orderBy: { created_at: "desc" },
        take: 10,
      }),
    ]);

    res.json({
      status: "ok",
      data: {
        transactions,
        escrowRecords,
        availableBalance: pendingBalance._sum.held_amount ?? 0,
        payoutRequests,
      },
    });
  } catch (error) {
    console.error("Seller finance fetch failed", error);
    res.status(500).json({ status: "error", message: "Failed to load seller finance data" });
  }
}
