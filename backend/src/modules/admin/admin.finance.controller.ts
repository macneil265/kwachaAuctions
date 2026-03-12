import { notification_type } from "@prisma/client";
import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { emitAdminActivity } from "../notifications/admin-activity.service";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";
import { getAuditActor, recordAdminAuditEvent } from "./admin.audit.service";

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
  status: z.string().optional(),
  type: z.string().optional(),
  q: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

const escrowQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
  status: z.string().optional(),
});

const revenueQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

const idSchema = z.object({
  id: z.string().uuid(),
});

const refundSchema = z.object({
  reason: z.string().min(3).max(500),
  amount: z.coerce.number().int().min(1).optional(),
});

const releaseSchema = z.object({
  reason: z.string().min(3).max(500).optional(),
});

function parseDateRange(from?: string, to?: string): { gte?: Date; lte?: Date } {
  const range: { gte?: Date; lte?: Date } = {};
  if (from) {
    const parsed = new Date(from);
    if (!Number.isNaN(parsed.getTime())) {
      range.gte = parsed;
    }
  }
  if (to) {
    const parsed = new Date(to);
    if (!Number.isNaN(parsed.getTime())) {
      range.lte = parsed;
    }
  }
  return range;
}

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (text.includes('"') || text.includes(",") || text.includes("\n")) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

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

export async function getRevenueOverview(req: Request, res: Response): Promise<void> {
  const parsed = revenueQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const range = parseDateRange(parsed.data.from, parsed.data.to);

  try {
    const where = range.gte || range.lte ? { createdAt: range } : {};

    const [totals, byType, txns] = await prisma.$transaction([
      prisma.transaction.aggregate({
        where,
        _sum: { grossAmount: true, netAmount: true },
      }),
      prisma.transaction.groupBy({
        by: ["type"],
        where,
        orderBy: { type: "asc" },
        _sum: { grossAmount: true, netAmount: true },
        _count: { _all: true },
      }),
      prisma.transaction.findMany({
        where,
        select: {
          grossAmount: true,
          netAmount: true,
          createdAt: true,
          auction: { select: { category: true } },
          type: true,
        },
      }),
    ]);

    const byCategoryMap = new Map<string, { gross: number; count: number }>();
    const dailyMap = new Map<string, { gross: number; net: number }>();

    let gmv = 0;

    txns.forEach((row) => {
      if (row.type === "winning_bid_payment") {
        gmv += row.grossAmount ?? 0;
      }
      const category = row.auction?.category ?? "unknown";
      const existing = byCategoryMap.get(category) ?? { gross: 0, count: 0 };
      byCategoryMap.set(category, { gross: existing.gross + (row.grossAmount ?? 0), count: existing.count + 1 });

      const createdAt = row.createdAt ? new Date(row.createdAt) : null;
      if (createdAt) {
        const key = createdAt.toISOString().slice(0, 10);
        const daily = dailyMap.get(key) ?? { gross: 0, net: 0 };
        dailyMap.set(key, { gross: daily.gross + (row.grossAmount ?? 0), net: daily.net + (row.netAmount ?? 0) });
      }
    });

    res.json({
      status: "ok",
      data: {
        range: {
          from: parsed.data.from ?? null,
          to: parsed.data.to ?? null,
        },
        totals: {
          gross: totals._sum.grossAmount ?? 0,
          net: totals._sum.netAmount ?? 0,
          gmv,
        },
        byType: byType.map((row) => {
          const count = typeof row._count === "object" && row._count ? row._count._all ?? 0 : 0;
          return {
            type: row.type,
            gross: row._sum?.grossAmount ?? 0,
            net: row._sum?.netAmount ?? 0,
            count,
          };
        }),
        byCategory: Array.from(byCategoryMap.entries()).map(([category, values]) => ({
          category,
          gross: values.gross,
          count: values.count,
        })),
        daily: Array.from(dailyMap.entries())
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([date, values]) => ({ date, gross: values.gross, net: values.net })),
      },
    });
  } catch (error) {
    logger.error("Admin revenue overview failed", error, { route: "/api/v1/admin/finance/revenue" });
    res.status(500).json({ status: "error", message: "Failed to load revenue overview" });
  }
}

export async function listTransactions(req: Request, res: Response): Promise<void> {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const { page, limit, status, type, q, from, to } = parsed.data;
  const range = parseDateRange(from, to);

  const where: any = {
    ...(status ? { status } : {}),
    ...(type ? { type } : {}),
    ...(range.gte || range.lte ? { createdAt: range } : {}),
  };
  if (q) {
    where.OR = [
      { id: { equals: q } },
      { auctionId: { equals: q } },
      { payerId: { equals: q } },
      { payeeId: { equals: q } },
    ];
  }

  try {
    const [items, total] = await prisma.$transaction([
      prisma.transaction.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          payer: { select: { id: true, email: true, name: true } },
          payee: { select: { id: true, email: true, name: true } },
        },
      }),
      prisma.transaction.count({ where }),
    ]);

    res.json({
      status: "ok",
      data: {
        items: items.map((tx) => ({
          id: tx.id,
          type: tx.type,
          status: tx.status,
          auctionId: tx.auctionId,
          payer: tx.payer ? { id: tx.payer.id, email: tx.payer.email, name: tx.payer.name } : null,
          payee: tx.payee ? { id: tx.payee.id, email: tx.payee.email, name: tx.payee.name } : null,
          grossAmount: tx.grossAmount,
          netAmount: tx.netAmount,
          createdAt: tx.createdAt,
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (error) {
    logger.error("Admin list transactions failed", error, { route: "/api/v1/admin/finance/transactions" });
    res.status(500).json({ status: "error", message: "Failed to load transactions" });
  }
}

export async function listEscrowRecords(req: Request, res: Response): Promise<void> {
  const parsed = escrowQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const { page, limit, status } = parsed.data;
  const where: any = {
    ...(status ? { status } : {}),
  };

  try {
    const [items, total] = await prisma.$transaction([
      prisma.escrow_records.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          users_escrow_records_buyer_idTousers: { select: { id: true, email: true, name: true } },
          users_escrow_records_seller_idTousers: { select: { id: true, email: true, name: true } },
        },
      }),
      prisma.escrow_records.count({ where }),
    ]);

    res.json({
      status: "ok",
      data: {
        items: items.map((record) => ({
          id: record.id,
          auctionId: record.auction_id,
          transactionId: record.transaction_id,
          buyer: record.users_escrow_records_buyer_idTousers
            ? { id: record.users_escrow_records_buyer_idTousers.id, email: record.users_escrow_records_buyer_idTousers.email, name: record.users_escrow_records_buyer_idTousers.name }
            : null,
          seller: record.users_escrow_records_seller_idTousers
            ? { id: record.users_escrow_records_seller_idTousers.id, email: record.users_escrow_records_seller_idTousers.email, name: record.users_escrow_records_seller_idTousers.name }
            : null,
          heldAmount: record.held_amount,
          status: record.status,
          notes: record.notes ?? null,
          createdAt: record.created_at,
          releasedAt: record.released_at,
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (error) {
    logger.error("Admin list escrow records failed", error, { route: "/api/v1/admin/finance/escrow" });
    res.status(500).json({ status: "error", message: "Failed to load escrow records" });
  }
}

export async function listPayouts(req: Request, res: Response): Promise<void> {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const { page, limit, status, q, from, to } = parsed.data;
  const range = parseDateRange(from, to);
  const where: any = {
    type: "seller_payout",
    ...(status ? { status } : {}),
    ...(range.gte || range.lte ? { createdAt: range } : {}),
  };
  if (q) {
    where.OR = [{ id: { equals: q } }, { payeeId: { equals: q } }, { auctionId: { equals: q } }];
  }

  try {
    const [items, total] = await prisma.$transaction([
      prisma.transaction.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: { payee: { select: { id: true, email: true, name: true } } },
      }),
      prisma.transaction.count({ where }),
    ]);

    res.json({
      status: "ok",
      data: {
        items: items.map((tx) => ({
          id: tx.id,
          status: tx.status,
          auctionId: tx.auctionId,
          payee: tx.payee ? { id: tx.payee.id, email: tx.payee.email, name: tx.payee.name } : null,
          grossAmount: tx.grossAmount,
          netAmount: tx.netAmount,
          createdAt: tx.createdAt,
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (error) {
    logger.error("Admin list payouts failed", error, { route: "/api/v1/admin/finance/payouts" });
    res.status(500).json({ status: "error", message: "Failed to load payouts" });
  }
}

export async function triggerPayout(req: Request, res: Response): Promise<void> {
  const parsedParams = idSchema.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ status: "error", message: "Invalid payout id", issues: parsedParams.error.flatten() });
    return;
  }

  try {
    const existing = await prisma.transaction.findUnique({ where: { id: parsedParams.data.id } });
    if (!existing || existing.type !== "seller_payout") {
      res.status(404).json({ status: "error", message: "Payout not found" });
      return;
    }

    const updated = await prisma.transaction.update({
      where: { id: existing.id },
      data: { status: "completed", paid_at: new Date() } as any,
    });

    res.json({ status: "ok", data: { transaction: updated } });

    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "finance.payout_triggered",
      entityType: "transaction",
      entityId: updated.id,
      metadata: { amount: updated.netAmount },
    });
    try {
      if (updated.payeeId) {
        await createNotifications([
          {
            recipientId: updated.payeeId,
            type: notification_type.payment_secured,
            message: `Payout completed for transaction ${updated.id}`,
            transactionId: updated.id,
          },
        ]);
      }
      const adminIds = await listAdminRecipientIds();
      const adminCreated = await createNotifications(
        adminIds.map((adminId) => ({
          recipientId: adminId,
          type: notification_type.new_message,
          message: `Payout triggered for transaction ${updated.id}`,
          transactionId: updated.id,
        })),
      );
      emitAdminNotifications(adminCreated);
      emitAdminActivity({
        id: `payout:${updated.id}`,
        type: "payment",
        message: `Payout triggered for transaction ${updated.id}`,
        timestamp: new Date().toISOString(),
        actor: actor.actorEmail ?? actor.actorId ?? null,
        amount: updated.netAmount ?? null,
        currency: "MWK",
      });
    } catch (notifyError) {
      logger.warn("Failed to notify about payout trigger", { transactionId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin trigger payout failed", error, { route: "/api/v1/admin/finance/payouts/:id/trigger" });
    res.status(500).json({ status: "error", message: "Failed to trigger payout" });
  }
}

export async function releaseEscrow(req: Request, res: Response): Promise<void> {
  const parsedParams = idSchema.safeParse(req.params);
  const parsedBody = releaseSchema.safeParse(req.body ?? {});
  if (!parsedParams.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedParams.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }

  try {
    const existing = await prisma.escrow_records.findUnique({ where: { id: parsedParams.data.id } });
    if (!existing) {
      res.status(404).json({ status: "error", message: "Escrow record not found" });
      return;
    }

    const updated = await prisma.escrow_records.update({
      where: { id: existing.id },
      data: {
        status: "released",
        released_at: new Date(),
        notes: parsedBody.data.reason ?? existing.notes ?? null,
      } as any,
    });

    res.json({ status: "ok", data: { escrow: updated } });

    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "finance.escrow_released",
      entityType: "escrow",
      entityId: updated.id,
      metadata: { reason: parsedBody.data.reason ?? null },
    });
    try {
      const notifications: Array<{
        recipientId: string;
        type: notification_type;
        message: string;
        transactionId?: string | null;
        auctionId?: string | null;
      }> = [];

      if (updated.seller_id) {
        notifications.push({
          recipientId: updated.seller_id,
          type: notification_type.escrow_released,
          message: "Escrow released to seller.",
          transactionId: updated.transaction_id ?? null,
          auctionId: updated.auction_id ?? null,
        });
      }
      if (updated.buyer_id) {
        notifications.push({
          recipientId: updated.buyer_id,
          type: notification_type.escrow_released,
          message: "Escrow has been released.",
          transactionId: updated.transaction_id ?? null,
          auctionId: updated.auction_id ?? null,
        });
      }

      if (notifications.length > 0) {
        await createNotifications(notifications);
      }

      const adminIds = await listAdminRecipientIds();
      const adminCreated = await createNotifications(
        adminIds.map((adminId) => ({
          recipientId: adminId,
          type: notification_type.new_message,
          message: `Escrow released for auction ${updated.auction_id ?? updated.id}`,
          transactionId: updated.transaction_id ?? null,
          auctionId: updated.auction_id ?? null,
        })),
      );
      emitAdminNotifications(adminCreated);
      emitAdminActivity({
        id: `escrow:${updated.id}`,
        type: "payment",
        message: `Escrow released for auction ${updated.auction_id ?? updated.id}`,
        timestamp: new Date().toISOString(),
        actor: actor.actorEmail ?? actor.actorId ?? null,
      });
    } catch (notifyError) {
      logger.warn("Failed to notify about escrow release", { escrowId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin release escrow failed", error, { route: "/api/v1/admin/finance/escrow/:id/release" });
    res.status(500).json({ status: "error", message: "Failed to release escrow" });
  }
}

export async function refundTransaction(req: Request, res: Response): Promise<void> {
  const parsedParams = idSchema.safeParse(req.params);
  const parsedBody = refundSchema.safeParse(req.body ?? {});
  if (!parsedParams.success || !parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request", issues: { ...parsedParams.error?.flatten(), ...parsedBody.error?.flatten() } });
    return;
  }

  try {
    const existing = await prisma.transaction.findUnique({ where: { id: parsedParams.data.id } });
    if (!existing) {
      res.status(404).json({ status: "error", message: "Transaction not found" });
      return;
    }

    const updated = await prisma.transaction.update({
      where: { id: existing.id },
      data: { status: "refunded" } as any,
    });

    res.json({ status: "ok", data: { transaction: updated } });

    const actor = getAuditActor(req);
    void recordAdminAuditEvent({
      ...actor,
      action: "finance.transaction_refunded",
      entityType: "transaction",
      entityId: updated.id,
      metadata: { reason: parsedBody.data.reason, amount: parsedBody.data.amount ?? null },
    });
    try {
      const refundMessage = `Refund issued for transaction ${updated.id}. Reason: ${parsedBody.data.reason}`;
      const notifications: Array<{ recipientId: string; type: notification_type; message: string; transactionId?: string | null }> = [];

      if (updated.payerId) {
        notifications.push({
          recipientId: updated.payerId,
          type: notification_type.new_message,
          message: refundMessage,
          transactionId: updated.id,
        });
      }
      if (updated.payeeId) {
        notifications.push({
          recipientId: updated.payeeId,
          type: notification_type.new_message,
          message: refundMessage,
          transactionId: updated.id,
        });
      }

      if (notifications.length > 0) {
        await createNotifications(notifications);
      }

      const adminIds = await listAdminRecipientIds();
      const adminCreated = await createNotifications(
        adminIds.map((adminId) => ({
          recipientId: adminId,
          type: notification_type.new_message,
          message: refundMessage,
          transactionId: updated.id,
        })),
      );
      emitAdminNotifications(adminCreated);
      emitAdminActivity({
        id: `refund:${updated.id}`,
        type: "payment",
        message: refundMessage,
        timestamp: new Date().toISOString(),
        actor: actor.actorEmail ?? actor.actorId ?? null,
      });
    } catch (notifyError) {
      logger.warn("Failed to notify about refund", { transactionId: updated.id, error: notifyError });
    }
  } catch (error) {
    logger.error("Admin refund transaction failed", error, { route: "/api/v1/admin/finance/transactions/:id/refund" });
    res.status(500).json({ status: "error", message: "Failed to refund transaction" });
  }
}

export async function exportTransactionsCsv(req: Request, res: Response): Promise<void> {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const { status, type, q, from, to } = parsed.data;
  const range = parseDateRange(from, to);
  const where: any = {
    ...(status ? { status } : {}),
    ...(type ? { type } : {}),
    ...(range.gte || range.lte ? { createdAt: range } : {}),
  };
  if (q) {
    where.OR = [
      { id: { equals: q } },
      { auctionId: { equals: q } },
      { payerId: { equals: q } },
      { payeeId: { equals: q } },
    ];
  }

  try {
    const items = await prisma.transaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        payer: { select: { id: true, email: true, name: true } },
        payee: { select: { id: true, email: true, name: true } },
      },
    });

    const rows = [
      ["id", "type", "status", "auctionId", "payerId", "payerEmail", "payeeId", "payeeEmail", "grossAmount", "netAmount", "createdAt"],
      ...items.map((tx) => [
        tx.id,
        tx.type,
        tx.status ?? "",
        tx.auctionId ?? "",
        tx.payerId ?? "",
        tx.payer?.email ?? "",
        tx.payeeId ?? "",
        tx.payee?.email ?? "",
        tx.grossAmount,
        tx.netAmount,
        tx.createdAt?.toISOString?.() ?? "",
      ]),
    ];

    const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\n");
    const filename = `transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (error) {
    logger.error("Admin export transactions failed", error, { route: "/api/v1/admin/finance/export" });
    res.status(500).json({ status: "error", message: "Failed to export transactions" });
  }
}
