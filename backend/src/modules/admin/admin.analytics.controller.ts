import { Request, Response } from "express";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

export async function getAnalyticsOverview(_req: Request, res: Response): Promise<void> {
  try {
    const [totalUsers, totalSellers, totalAuctions, activeAuctions, endedAuctions, completedAuctions, totalBids] = await prisma.$transaction([
      prisma.user.count(),
      prisma.user.count({ where: { roles: { has: "seller" } } }),
      prisma.auction.count(),
      prisma.auction.count({ where: { status: "active" } }),
      prisma.auction.count({ where: { status: "ended" } }),
      prisma.auction.count({ where: { status: "completed" } }),
      prisma.bid.count(),
    ]);

    const avgBidCount = totalAuctions === 0 ? 0 : Number((totalBids / totalAuctions).toFixed(2));

    res.json({
      status: "ok",
      data: {
        summary: {
          totalUsers,
          totalSellers,
          totalAuctions,
          activeAuctions,
          endedAuctions,
          completedAuctions,
          totalBids,
          avgBidsPerAuction: avgBidCount,
        },
      },
    });
  } catch (error) {
    logger.error("Admin analytics overview failed", error, { route: "/api/v1/admin/analytics/overview" });
    res.status(500).json({ status: "error", message: "Failed to load analytics overview" });
  }
}
