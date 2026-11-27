import crypto from "node:crypto";
import https from "node:https";
import { Request, Response } from "express";
import { escrow_status, notification_type, transaction_status } from "@prisma/client";
import { z } from "zod";
import { env } from "../../core/config/env";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { emitAdminActivity } from "../notifications/admin-activity.service";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";

const webhookPayloadSchema = z.object({
  event_type: z.string(),
  reference: z.string(),
  tx_ref: z.string().optional(),
  status: z.string(),
  currency: z.string(),
  amount: z.union([z.string(), z.number()]).transform((value) => Number(value)),
  data: z
    .object({
      transaction_id: z.string().optional(),
    })
    .optional(),
});

type PayChanguWebhookPayload = z.infer<typeof webhookPayloadSchema>;

type PayChanguVerifyResponse = {
  status: string;
  message?: string;
  data?: {
    status?: string;
    amount?: number;
    currency?: string;
    reference?: string | number;
    tx_ref?: string;
    event_type?: string;
  };
};

function normalizeSignatureHeader(value: string): string {
  const cleaned = value.replace(/Digest=/i, "").trim();
  return cleaned;
}

function isSignatureValid(secret: string, payload: string, signature: string): boolean {
  const hmac = crypto.createHmac("sha256", secret);
  const digest = hmac.update(payload, "utf8").digest("hex");
  try {
    const digestBuf = Buffer.from(digest, "hex");
    const signatureBuf = Buffer.from(signature, "hex");
    if (digestBuf.length !== signatureBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(digestBuf, signatureBuf);
  } catch {
    return false;
  }
}

async function verifyPayChanguTransaction(txRef: string): Promise<PayChanguVerifyResponse> {
  const secretKey = env.PAYCHANGU_SECRET_KEY ?? env.PAYCHANGU_API_KEY;
  if (!secretKey) {
    throw new Error("PayChangu secret key is not configured");
  }
  const baseUrl = env.PAYCHANGU_API_URL ?? "https://api.paychangu.com";
  const url = new URL(`/verify-payment/${encodeURIComponent(txRef)}`, baseUrl);

  return new Promise<PayChanguVerifyResponse>((resolve, reject) => {
    const request = https.request(
      url,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          Accept: "application/json",
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk) => {
          chunks.push(Buffer.from(chunk));
        });
        response.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf-8");
          try {
            const parsed = JSON.parse(body);
            if (response.statusCode && response.statusCode >= 200 && response.statusCode < 300) {
              resolve(parsed as PayChanguVerifyResponse);
              return;
            }
            reject(new Error(parsed?.message ?? `PayChangu verify failed (${response.statusCode})`));
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    request.on("error", reject);
    request.end();
  });
}

export async function handlePayChanguWebhook(req: Request, res: Response): Promise<void> {
  if (!env.PAYCHANGU_WEBHOOK_SECRET) {
    res.status(503).json({ status: "error", message: "PayChangu webhook not configured" });
    return;
  }

  const signatureHeader = req.header("Signature");
  if (!signatureHeader) {
    res.status(400).json({ status: "error", message: "Missing signature header" });
    return;
  }

  const normalizedSignature = normalizeSignatureHeader(signatureHeader);
  const payloadString = req.rawBody ?? JSON.stringify(req.body ?? {});
  if (!isSignatureValid(env.PAYCHANGU_WEBHOOK_SECRET, payloadString, normalizedSignature)) {
    res.status(401).json({ status: "error", message: "Invalid webhook signature" });
    return;
  }

  const parsed = webhookPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid webhook payload", issues: parsed.error.flatten() });
    return;
  }

  const payload = parsed.data;
  if (payload.status.toLowerCase() !== "success") {
    res.status(200).json({ status: "ok", message: "Ignored non-success event" });
    return;
  }

  const transactionId = payload.reference;
  const transaction = await prisma.transaction.findUnique({
    where: { id: transactionId },
    include: {
      auction: { select: { id: true, title: true, status: true } },
      escrow_records: {
        orderBy: { created_at: "desc" },
        take: 1,
      },
    },
  });
  if (!transaction) {
    res.status(404).json({ status: "error", message: "Transaction not found" });
    return;
  }

  const escrow = transaction.escrow_records[0];
  if (!escrow) {
    res.status(404).json({ status: "error", message: "Escrow record not found" });
    return;
  }

  if (transaction.status === transaction_status.completed && escrow.status === escrow_status.released) {
    res.status(200).json({ status: "ok", message: "Payment already processed" });
    return;
  }

  const referenceForVerify = (payload.tx_ref ?? payload.reference).toString();

  try {
    const verification = await verifyPayChanguTransaction(referenceForVerify);
    if (verification.status.toLowerCase() !== "success" || verification.data?.status?.toLowerCase() !== "success") {
      res.status(400).json({ status: "error", message: "PayChangu verification failed" });
      return;
    }
    const verifiedAmount = verification.data?.amount ?? payload.amount;
    if (Math.abs(verifiedAmount - transaction.grossAmount) > 1) {
      res.status(400).json({ status: "error", message: "Amount mismatch" });
      return;
    }
  } catch (error) {
    logger.error("PayChangu verification failed", error, { transactionId });
    res.status(502).json({ status: "error", message: "Unable to verify payment" });
    return;
  }

  try {
    const updates = await prisma.$transaction(async (tx) => {
      const updatedEscrow = await tx.escrow_records.update({
        where: { id: escrow.id },
        data: {
          status: escrow_status.released,
          released_at: new Date(),
          notes: `Auto-released after PayChangu webhook (${payload.event_type})`,
        },
      });

      const updatedTransaction = await tx.transaction.update({
        where: { id: transaction.id },
        data: {
          status: transaction_status.completed,
        },
      });

      const updatedAuction =
        transaction.auctionId && transaction.auction?.status === "escrow_held"
          ? await tx.auction.update({
              where: { id: transaction.auctionId },
              data: { status: "arranging_handover" },
            })
          : transaction.auction ?? null;

      if (transaction.auctionId && transaction.payerId && transaction.payeeId) {
        const systemNote = `Payment confirmed via PayChangu. Coordinate handover with the buyer.`;
        await tx.messages.create({
          data: {
            transaction_id: transaction.id,
            auction_id: transaction.auctionId,
            sender_id: transaction.payerId,
            recipient_id: transaction.payeeId,
            content: systemNote,
            is_system_message: true,
          },
        });
      }

      return { updatedEscrow, updatedTransaction, updatedAuction };
    });

    const fallbackAuctionLabel = `transaction ${transaction.id}`;
    const resolvedAuctionLabel =
      updates.updatedAuction?.title ?? updates.updatedAuction?.id ?? transaction.auctionId ?? fallbackAuctionLabel;

    const messages: Array<{
      recipientId: string;
      type: notification_type;
      message: string;
      auctionId?: string | null;
      transactionId?: string | null;
    }> = [];

    if (transaction.payerId) {
      messages.push({
        recipientId: transaction.payerId,
        type: notification_type.payment_secured,
        message: `Payment confirmed for ${resolvedAuctionLabel}.`,
        auctionId: transaction.auctionId,
        transactionId: transaction.id,
      });
    }

    if (escrow.buyer_id) {
      messages.push({
        recipientId: escrow.buyer_id,
        type: notification_type.escrow_released,
        message: `Escrow released for ${resolvedAuctionLabel}.`,
        auctionId: transaction.auctionId,
        transactionId: transaction.id,
      });
    }

    if (escrow.seller_id) {
      messages.push({
        recipientId: escrow.seller_id,
        type: notification_type.escrow_released,
        message: `Escrow released for ${resolvedAuctionLabel}.`,
        auctionId: transaction.auctionId,
        transactionId: transaction.id,
      });
    }

    if (messages.length > 0) {
      await createNotifications(messages);
    }

    try {
      const adminIds = await listAdminRecipientIds();
      if (adminIds.length) {
          const adminNotifs = adminIds.map((adminId) => ({
            recipientId: adminId,
            type: notification_type.new_message,
            message: `Escrow released for ${resolvedAuctionLabel}`,
            auctionId: transaction.auctionId,
            transactionId: transaction.id,
          }));
        const created = await createNotifications(adminNotifs);
        emitAdminNotifications(created);
      }
      emitAdminActivity({
        id: `paychangu:${transaction.id}`,
        type: "payment",
        message: `PayChangu payment confirmed for ${resolvedAuctionLabel}`,
        timestamp: new Date().toISOString(),
        amount: transaction.grossAmount ?? null,
        currency: "MWK",
        auctionId: transaction.auctionId,
      });
    } catch (notifyError) {
      logger.warn("PayChangu notification dispatch failed", { transactionId: transaction.id, error: notifyError });
    }

    res.status(200).json({ status: "ok", data: { transaction: transaction.id } });
  } catch (error) {
    logger.error("PayChangu webhook processing failed", error, { transactionId });
    res.status(500).json({ status: "error", message: "Failed to record payment" });
  }
}
