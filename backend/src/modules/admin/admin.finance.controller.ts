import { Request, Response } from "express";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

export async function getFinanceOverview(_req: Request, res: Response): Promise<void> {
  try {
    const [pendingTransactions, completedTransactions, totalGross, escrowHeld, escrowReleased, escrowDisputed, recentTransactions] = await prisma.$transaction([
      prisma.transaction.count({ where: { status: "pending" } }),
      prisma.transaction.count({ where: { status: "completed" } }),
      prisma.transaction.aggregate({ _sum: { grossAmount: true } }),
      prisma.escrow_records.count({ where: { status: "held" } }),
      prisma.escrow_records.count({ where: { status: "released" } }),
      prisma.escrow_records.count({ where: { status: "disputed" } }),
      prisma.transaction.findMany({
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          type: true,
          status: true,
          grossAmount: true,
          netAmount: true,
          createdAt: true,
          auctionId: true,
        },
      }),
    ]);

    res.json({
      status: "ok",
      data: {
        summary: {
          pendingTransactions,
          completedTransactions,
          totalGrossAmount: totalGross._sum.grossAmount ?? 0,
          escrowHeld,
          escrowReleased,
          escrowDisputed,
        },
        recentTransactions,
      },
    });
  } catch (error) {
    logger.error("Admin finance overview failed", error, { route: "/api/v1/admin/finance/overview" });
    res.status(500).json({ status: "error", message: "Failed to load finance overview" });
  }
}

