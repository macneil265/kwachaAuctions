import { Request, Response } from "express";
import { logger } from "../../core/config/logger";
import { env } from "../../core/config/env";
import { checkDatabaseConnection } from "../../core/config/prisma";
import { isRedisConfigured, pingRedis } from "../../core/config/redis";
import { isCloudinaryConfigured, pingCloudinary } from "../../core/config/cloudinary";
import { isResendConfigured, pingResend } from "../../core/config/resend";
import { getSocketStats } from "../../core/config/socket";

export async function getServicesHealth(_req: Request, res: Response): Promise<void> {
  const results: Record<string, { status: string; detail?: string }> = {};
  const skipExternal = env.SKIP_EXTERNAL_SERVICES;

  // Postgres
  try {
    await checkDatabaseConnection();
    results.postgres = { status: "ok" };
  } catch (error) {
    results.postgres = { status: "error", detail: (error as Error).message };
  }

  // Redis
  if (skipExternal || !isRedisConfigured()) {
    results.redis = { status: "skipped", detail: skipExternal ? "External services disabled" : "Redis not configured" };
  } else {
    try {
      await pingRedis();
      results.redis = { status: "ok" };
    } catch (error) {
      results.redis = { status: "error", detail: (error as Error).message };
    }
  }

  // Cloudinary
  if (skipExternal || !isCloudinaryConfigured()) {
    results.cloudinary = { status: "skipped", detail: skipExternal ? "External services disabled" : "Cloudinary not configured" };
  } else {
    try {
      await pingCloudinary();
      results.cloudinary = { status: "ok" };
    } catch (error) {
      results.cloudinary = { status: "error", detail: (error as Error).message };
    }
  }

  // Resend
  if (skipExternal || !isResendConfigured()) {
    results.resend = { status: "skipped", detail: skipExternal ? "External services disabled" : "Resend not configured" };
  } else {
    try {
      await pingResend();
      results.resend = { status: "ok" };
    } catch (error) {
      results.resend = { status: "error", detail: (error as Error).message };
    }
  }

  // Socket.IO
  try {
    const stats = getSocketStats();
    results.socket = { status: "ok", detail: `clients:${stats.connectedClients ?? 0}` };
  } catch (error) {
    results.socket = { status: "error", detail: (error as Error).message };
  }

  logger.info("Admin services health", results);
  res.json({ status: "ok", data: results });
}
