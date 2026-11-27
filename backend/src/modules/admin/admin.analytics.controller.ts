import { auction_status } from "@prisma/client";
import { Request, Response } from "express";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

type CsvColumn = { key: string; label: string };

function escapeCsvValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  const text = String(value);
  const needsQuotes = /[",\n]/.test(text);
  const escaped = text.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

function sendCsv<T extends Record<string, unknown>>(res: Response, columns: CsvColumn[], rows: T[], filename: string) {
  const header = columns.map((column) => escapeCsvValue(column.label)).join(",");
  const lines = rows.map((row) => columns.map((column) => escapeCsvValue(row[column.key])).join(","));
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send([header, ...lines].join("\n"));
}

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

function buildDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

async function queryAuctionSeries(startDate: Date) {
  const auctionRows = await prisma.$queryRaw<
    Array<{ period: Date; total_created: bigint; completed_count: bigint }>
  >`
    SELECT date_trunc('day', created_at) AS period,
           COUNT(*) AS total_created,
           SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count
    FROM auctions
    WHERE created_at >= ${startDate}
    GROUP BY period
    ORDER BY period ASC;
  `;

  const bidRows = await prisma.$queryRaw<Array<{ period: Date; bids: bigint }>>`
    SELECT date_trunc('day', placed_at) AS period,
           COUNT(*) AS bids
    FROM bids
    WHERE placed_at >= ${startDate}
    GROUP BY period
    ORDER BY period ASC;
  `;

  const revenueRows = await prisma.$queryRaw<Array<{ period: Date; revenue: string }>>`
    SELECT date_trunc('day', created_at) AS period,
           COALESCE(SUM(net_amount), 0) AS revenue
    FROM transactions
    WHERE created_at >= ${startDate} AND status = 'completed'
    GROUP BY period
    ORDER BY period ASC;
  `;

  return { auctionRows, bidRows, revenueRows };
}

type AuctionTimeSeriesRow = {
  date: string;
  auctionsCreated: number;
  auctionsCompleted: number;
  bids: number;
  revenue: number;
};

export async function getAuctionPerformance(_req: Request, res: Response): Promise<void> {
  const lookbackDays = 21;
  const startDate = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000);
  try {
    const { auctionRows, bidRows, revenueRows } = await queryAuctionSeries(startDate);

    const auctionMap = new Map<string, { created: number; completed: number }>();
    auctionRows.forEach((row) => {
      const key = buildDateKey(new Date(row.period));
      auctionMap.set(key, {
        created: Number(row.total_created ?? 0),
        completed: Number(row.completed_count ?? 0),
      });
    });

    const bidMap = new Map<string, number>();
    bidRows.forEach((row) => {
      const key = buildDateKey(new Date(row.period));
      bidMap.set(key, Number(row.bids ?? 0));
    });

    const revenueMap = new Map<string, number>();
    revenueRows.forEach((row) => {
      const key = buildDateKey(new Date(row.period));
      revenueMap.set(key, Number(row.revenue ?? 0));
    });

    const rows: AuctionTimeSeriesRow[] = [];
    for (let i = 0; i <= lookbackDays; i++) {
      const date = new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000);
      const key = buildDateKey(date);
      rows.push({
        date: key,
        auctionsCreated: auctionMap.get(key)?.created ?? 0,
        auctionsCompleted: auctionMap.get(key)?.completed ?? 0,
        bids: bidMap.get(key) ?? 0,
        revenue: revenueMap.get(key) ?? 0,
      });
    }

    const statusBuckets: Array<{ label: string; status: auction_status }> = [
      { label: "Draft", status: "draft" },
      { label: "Pending review", status: "pending_review" },
      { label: "Active", status: "active" },
      { label: "Awaiting payment", status: "awaiting_payment" },
      { label: "Escrow held", status: "escrow_held" },
      { label: "Arranging handover", status: "arranging_handover" },
      { label: "Completed", status: "completed" },
      { label: "Cancelled", status: "cancelled" },
      { label: "Reserve not met", status: "reserve_not_met" },
    ];

    const statusCounts = await Promise.all(
      statusBuckets.map((bucket) =>
        prisma.auction.count({
          where: { status: bucket.status },
        }),
      ),
    );

    const funnel = statusBuckets.map((bucket, index) => ({
      label: bucket.label,
      count: statusCounts[index],
    }));

    if (String(_req.query.format) === "csv") {
      const columns: CsvColumn[] = [
        { key: "date", label: "Date" },
        { key: "auctionsCreated", label: "Auctions created" },
        { key: "auctionsCompleted", label: "Auctions completed" },
        { key: "bids", label: "Bids" },
        { key: "revenue", label: "Revenue" },
      ];
      sendCsv(res, columns, rows, "auction-performance.csv");
      return;
    }

    res.json({ status: "ok", data: { timeSeries: rows, funnel } });
  } catch (error) {
    logger.error("Auction performance failed", error, { route: "/api/v1/admin/analytics/auctions" });
    res.status(500).json({ status: "error", message: "Failed to load auction performance" });
  }
}

export async function getCategoryPerformance(req: Request, res: Response): Promise<void> {
  try {
    const results = await prisma.$queryRaw<
      Array<{ category: string; auction_count: bigint; revenue: string; bids: bigint; disputes: bigint }>
    >`
      SELECT a.category,
             COUNT(*) AS auction_count,
             COALESCE(SUM(CASE WHEN t.status = 'completed' THEN t.net_amount ELSE 0 END), 0) AS revenue,
             COALESCE(SUM(b.bid_count), 0) AS bids,
             COALESCE(SUM(d.dispute_count), 0) AS disputes
      FROM auctions a
      LEFT JOIN LATERAL (
        SELECT auction_id, COUNT(*) AS bid_count FROM bids WHERE auction_id = a.id GROUP BY auction_id
      ) b ON true
      LEFT JOIN LATERAL (
        SELECT auction_id, COUNT(*) AS dispute_count FROM disputes WHERE auction_id = a.id GROUP BY auction_id
      ) d ON true
      LEFT JOIN transactions t ON t.auction_id = a.id AND t.status = 'completed'
      GROUP BY a.category
      ORDER BY revenue DESC;
    `;

    const rows = results.map((row) => ({
      category: row.category,
      auctions: Number(row.auction_count ?? 0),
      revenue: Number(row.revenue ?? 0),
      bids: Number(row.bids ?? 0),
      disputes: Number(row.disputes ?? 0),
    }));

    if (String(req.query.format) === "csv") {
      const columns: CsvColumn[] = [
        { key: "category", label: "Category" },
        { key: "auctions", label: "Auctions" },
        { key: "revenue", label: "Revenue" },
        { key: "bids", label: "Bids" },
        { key: "disputes", label: "Disputes" },
      ];
      sendCsv(res, columns, rows, "category-performance.csv");
      return;
    }

    res.json({ status: "ok", data: { categories: rows } });
  } catch (error) {
    logger.error("Category performance failed", error, { route: "/api/v1/admin/analytics/categories" });
    res.status(500).json({ status: "error", message: "Failed to load category performance" });
  }
}

export async function getUserGrowth(req: Request, res: Response): Promise<void> {
  const lookbackDays = 30;
  const startDate = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000);
  try {
    const rows = await prisma.$queryRaw<Array<{ period: Date; buyers: bigint; sellers: bigint }>>`
      SELECT date_trunc('day', created_at) AS period,
             COUNT(*) FILTER (WHERE roles @> ARRAY['buyer']) AS buyers,
             COUNT(*) FILTER (WHERE roles @> ARRAY['seller']) AS sellers
      FROM users
      WHERE created_at >= ${startDate}
      GROUP BY period
      ORDER BY period ASC;
    `;

    const series = rows.map((row) => ({
      date: buildDateKey(new Date(row.period)),
      buyers: Number(row.buyers ?? 0),
      sellers: Number(row.sellers ?? 0),
    }));

    if (String(req.query.format) === "csv") {
      const columns: CsvColumn[] = [
        { key: "date", label: "Date" },
        { key: "buyers", label: "New buyers" },
        { key: "sellers", label: "New sellers" },
      ];
      sendCsv(res, columns, series, "user-growth.csv");
      return;
    }

    res.json({ status: "ok", data: { growth: series } });
  } catch (error) {
    logger.error("User growth failed", error, { route: "/api/v1/admin/analytics/users" });
    res.status(500).json({ status: "error", message: "Failed to load user growth" });
  }
}

export async function getLeaderboards(_req: Request, res: Response): Promise<void> {
  try {
    const sellers = await prisma.$queryRaw<
      Array<{ user_id: string; name: string; revenue: string; transaction_count: bigint }>
    >`
      SELECT u.id AS user_id,
             COALESCE(u.name, u.email) AS name,
             COALESCE(SUM(t.net_amount), 0) AS revenue,
             COUNT(t.id) AS transaction_count
      FROM transactions t
      JOIN users u ON u.id = t.payee_id
      WHERE t.status = 'completed'
      GROUP BY u.id, u.name, u.email
      ORDER BY revenue DESC
      LIMIT 5;
    `;

    const buyers = await prisma.$queryRaw<Array<{ user_id: string; name: string; bids: bigint }>>`
      SELECT u.id AS user_id,
             COALESCE(u.name, u.email) AS name,
             COUNT(b.id) AS bids
      FROM bids b
      JOIN users u ON u.id = b.bidder_id
      GROUP BY u.id, u.name, u.email
      ORDER BY bids DESC
      LIMIT 5;
    `;

    const payload = {
      topSellers: sellers.map((row) => ({
        userId: row.user_id,
        name: row.name,
        revenue: Number(row.revenue ?? 0),
        transactions: Number(row.transaction_count ?? 0),
      })),
      topBuyers: buyers.map((row) => ({
        userId: row.user_id,
        name: row.name,
        bids: Number(row.bids ?? 0),
      })),
    };

    const scope = String(_req.query.scope ?? "sellers");
    if (String(_req.query.format) === "csv") {
      if (scope === "buyers") {
        const buyerColumns: CsvColumn[] = [
          { key: "name", label: "Name" },
          { key: "bids", label: "Bids" },
        ];
        sendCsv(res, buyerColumns, payload.topBuyers.map(({ userId, ...rest }) => rest), "top-buyers.csv");
        return;
      }
      const sellerColumns: CsvColumn[] = [
        { key: "name", label: "Name" },
        { key: "revenue", label: "Revenue" },
        { key: "transactions", label: "Completed transactions" },
      ];
      sendCsv(res, sellerColumns, payload.topSellers.map(({ userId, ...rest }) => rest), "top-sellers.csv");
      return;
    }

    res.json({ status: "ok", data: payload });
  } catch (error) {
    logger.error("Leaderboards failed", error, { route: "/api/v1/admin/analytics/leaderboards" });
    res.status(500).json({ status: "error", message: "Failed to load leaderboards" });
  }
}

export async function getReserveDecisionStats(req: Request, res: Response): Promise<void> {
  try {
    const rows = await prisma.$queryRaw<
      Array<{ total: bigint; auto_accept: bigint; auto_cancel: bigint }>
    >`
      SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (
          WHERE metadata->'reserveDecisionAuto' IS NOT NULL
            AND (metadata->'reserveDecisionAuto'->>'action') = 'accept'
        ) AS auto_accept,
        COUNT(*) FILTER (
          WHERE metadata->'reserveDecisionAuto' IS NOT NULL
            AND (metadata->'reserveDecisionAuto'->>'action') = 'cancel'
        ) AS auto_cancel
      FROM auctions;
    `;
    const row = rows[0] ?? { total: BigInt(0), auto_accept: BigInt(0), auto_cancel: BigInt(0) };
    if (String(req.query.format) === "csv") {
      const columns: CsvColumn[] = [
        { key: "total", label: "Total reserve decisions" },
        { key: "auto_accept", label: "Auto-accepted bids" },
        { key: "auto_cancel", label: "Auto-cancelled auctions" },
      ];
      sendCsv(res, columns, [row], "reserve-decisions.csv");
      return;
    }
    res.json({
      status: "ok",
      data: {
        total: Number(row.total ?? BigInt(0)),
        autoAccepted: Number(row.auto_accept ?? BigInt(0)),
        autoCancelled: Number(row.auto_cancel ?? BigInt(0)),
      },
    });
  } catch (error) {
    logger.error("Reserve decision stats failed", error, { route: "/api/v1/admin/analytics/reserve-decisions" });
    res.status(500).json({ status: "error", message: "Failed to load reserve decision stats" });
  }
}
