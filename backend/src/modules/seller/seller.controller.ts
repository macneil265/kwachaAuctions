import { Request, Response } from "express";
import { auction_status, escrow_status, transaction_status } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../core/config/prisma";

const formatDateLabel = (value: Date) => {
  return value.toLocaleDateString("en-MW", { month: "short", day: "numeric" });
};

export async function getSellerOverview(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const sellerId = req.user.id;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [totalListings, activeListings, pendingApprovals, totalEarnings, monthTransactions, pendingEscrow] =
      await prisma.$transaction([
        prisma.auction.count({ where: { sellerId } }),
        prisma.auction.count({ where: { sellerId, status: auction_status.active } }),
        prisma.auction.count({ where: { sellerId, status: auction_status.pending_review } }),
        prisma.transaction.aggregate({
          _sum: { netAmount: true },
          where: {
            payeeId: sellerId,
            status: transaction_status.completed,
            createdAt: { gte: monthStart },
          },
        }),
        prisma.transaction.findMany({
          where: {
            payeeId: sellerId,
            status: transaction_status.completed,
            createdAt: { gte: monthStart },
          },
          orderBy: { createdAt: "asc" },
          select: { netAmount: true, createdAt: true },
        }),
        prisma.escrow_records.aggregate({
          _count: true,
          _sum: { held_amount: true },
          where: {
            seller_id: sellerId,
            status: escrow_status.held,
          },
        }),
      ]);

    const timelineMap = new Map<string, { label: string; value: number }>();
    monthTransactions.forEach((txn) => {
      if (!txn.createdAt) return;
      const dayKey = txn.createdAt.toISOString().slice(0, 10);
      const label = formatDateLabel(txn.createdAt);
      const existing = timelineMap.get(dayKey);
      if (existing) {
        existing.value += txn.netAmount;
      } else {
        timelineMap.set(dayKey, { label, value: txn.netAmount });
      }
    });

    const earningsTimeline = Array.from(timelineMap.values());

    res.json({
      status: "ok",
      data: {
        totalListings,
        activeListings,
        pendingApprovals,
        earningsThisMonth: totalEarnings._sum.netAmount ?? 0,
        earningsTimeline,
        pendingEscrowCount: pendingEscrow._count,
        pendingEscrowAmount: pendingEscrow._sum.held_amount ?? 0,
      },
    });
  } catch (error) {
    console.error("Seller overview failed", error);
    res.status(500).json({ status: "error", message: "Failed to load seller overview" });
  }
}

const notificationPrefsSchema = z.object({
  email: z.boolean().optional(),
  sms: z.boolean().optional(),
  push: z.boolean().optional(),
  inApp: z.boolean().optional(),
});

const sellerProfileSchema = z.object({
  name: z.string().min(2).max(128).optional(),
  phone: z.string().min(5).max(32).optional(),
  notificationPrefs: notificationPrefsSchema.optional(),
  location: z.string().max(128).optional(),
  idDocumentUrl: z.string().url().optional(),
  bankName: z.string().max(128).optional(),
  bankAccount: z.string().max(64).optional(),
  mobileMoney: z.string().max(64).optional(),
});

const payoutRequestSchema = z.object({
  amount: z.number().int().positive().optional(),
  method: z.enum(["mobile_money", "bank"]),
  destination: z.string().min(4).max(256),
});

export async function getSellerProfile(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const [profile, user] = await prisma.$transaction([
      prisma.seller_profiles.findUnique({ where: { user_id: req.user.id } }),
      prisma.user.findUnique({
        where: { id: req.user.id },
        select: { name: true, email: true, phone: true, notification_prefs: true },
      }),
    ]);
    res.json({ status: "ok", data: { profile, user } });
  } catch (error) {
    console.error("Seller profile fetch failed", error);
    res.status(500).json({ status: "error", message: "Unable to load profile" });
  }
}

export async function updateSellerProfile(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = sellerProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid profile payload", issues: parsed.error.flatten() });
    return;
  }

  try {
    const { name, phone, notificationPrefs, ...profileFields } = parsed.data;
    let updatedUser = null;
    if (name || phone || notificationPrefs) {
      updatedUser = await prisma.user.update({
        where: { id: req.user.id },
        data: {
          ...(name ? { name } : {}),
          ...(phone ? { phone } : {}),
          ...(notificationPrefs ? { notification_prefs: notificationPrefs } : {}),
        },
        select: { name: true, email: true, phone: true, notification_prefs: true },
      });
    } else {
      updatedUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { name: true, email: true, phone: true, notification_prefs: true },
      });
    }

    const profile = await prisma.seller_profiles.upsert({
      where: { user_id: req.user.id },
      create: { user_id: req.user.id, ...profileFields },
      update: profileFields,
    });
    res.json({ status: "ok", data: { profile, user: updatedUser } });
  } catch (error) {
    console.error("Seller profile update failed", error);
    res.status(500).json({ status: "error", message: "Unable to update profile" });
  }
}

export async function listSellerPayouts(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  try {
    const items = await prisma.seller_payout_requests.findMany({
      where: { seller_id: req.user.id },
      orderBy: { created_at: "desc" },
    });
    res.json({ status: "ok", data: { items } });
  } catch (error) {
    console.error("Seller payout list failed", error);
    res.status(500).json({ status: "error", message: "Failed to load payout history" });
  }
}

export async function requestSellerPayout(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = payoutRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid payout payload", issues: parsed.error.flatten() });
    return;
  }

  try {
    const balance = await prisma.escrow_records.aggregate({
      _sum: { held_amount: true },
      where: { seller_id: req.user.id, status: escrow_status.held },
    });
    const available = balance._sum.held_amount ?? 0;
    const desired = parsed.data.amount ?? available;

    if (available <= 0 || desired <= 0) {
      res.status(400).json({ status: "error", message: "No funds available for payout" });
      return;
    }

    if (desired > available) {
      res.status(400).json({ status: "error", message: "Requested amount exceeds available balance" });
      return;
    }

    const request = await prisma.seller_payout_requests.create({
      data: {
        seller_id: req.user.id,
        amount: desired,
        method: parsed.data.method,
        destination: parsed.data.destination.trim(),
        metadata: { requestedAt: new Date().toISOString() },
      },
    });
    res.status(201).json({ status: "ok", data: { request } });
  } catch (error) {
    console.error("Seller payout request failed", error);
    res.status(500).json({ status: "error", message: "Unable to request payout" });
  }
}
