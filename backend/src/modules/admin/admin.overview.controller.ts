import { Request, Response } from "express";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

function startOfUtcDay(offsetDays = 0): Date {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() + offsetDays);
  value.setUTCHours(0, 0, 0, 0);
  return value;
}

export async function getAdminOverview(_req: Request, res: Response): Promise<void> {
  const startToday = startOfUtcDay(0);
  const startYesterday = startOfUtcDay(-1);
  try {
    const [
      liveAuctions,
      bidsToday,
      revenueToday,
      revenueYesterday,
      newUsers,
      pendingApprovals,
      openDisputes,
    ] = await prisma.$transaction([
      prisma.auction.count({ where: { status: "active" } }),
      prisma.bid.count({ where: { placedAt: { gte: startToday } } }),
      prisma.transaction.aggregate({
        _sum: { grossAmount: true },
        where: { status: "completed", createdAt: { gte: startToday } },
      }),
      prisma.transaction.aggregate({
        _sum: { grossAmount: true },
        where: { status: "completed", createdAt: { gte: startYesterday, lt: startToday } },
      }),
      prisma.user.count({ where: { createdAt: { gte: startToday } } }),
      prisma.auction.count({ where: { status: "pending_review" } }),
      prisma.disputes.count({ where: { status: { in: ["open", "under_review", "escalated"] } } }),
    ]);

    res.json({
      status: "ok",
      data: {
        metrics: {
          liveAuctions,
          bidsToday,
          revenueToday: revenueToday._sum.grossAmount ?? 0,
          revenueYesterday: revenueYesterday._sum.grossAmount ?? 0,
          newUsers,
          pendingApprovals,
          openDisputes,
        },
      },
    });
  } catch (error) {
    logger.error("Admin overview failed", error, { route: "/api/v1/admin/overview" });
    res.status(500).json({ status: "error", message: "Failed to load admin overview" });
  }
}
