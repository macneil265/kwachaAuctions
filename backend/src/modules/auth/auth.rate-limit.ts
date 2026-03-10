import { NextFunction, Request, Response } from "express";
import { createHash } from "node:crypto";
import { getRedis, isRedisConfigured } from "../../core/config/redis";
import { logger } from "../../core/config/logger";

type RateLimitOptions = {
  keyPrefix: string;
  limit: number;
  windowSeconds: number;
  message: string;
  keyParts?: (req: Request) => Array<string | null | undefined>;
};

const inMemoryCounters = new Map<string, { count: number; expiresAt: number }>();

function normalizeIp(ip: string | undefined): string {
  return ip?.trim() || "unknown";
}

function hashKeyPart(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function buildKey(req: Request, options: RateLimitOptions): string {
  const parts = [normalizeIp(req.ip), ...(options.keyParts?.(req) ?? []).filter((value): value is string => Boolean(value && value.trim()))];
  return `${options.keyPrefix}:${parts.map(hashKeyPart).join(":")}`;
}

async function consumeCounter(key: string, windowSeconds: number): Promise<number> {
  if (isRedisConfigured()) {
    const redis = getRedis();
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, windowSeconds);
    }
    return Number(count);
  }

  const now = Date.now();
  const existing = inMemoryCounters.get(key);
  if (!existing || existing.expiresAt <= now) {
    inMemoryCounters.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
    return 1;
  }

  existing.count += 1;
  inMemoryCounters.set(key, existing);
  return existing.count;
}

export function createRateLimit(options: RateLimitOptions) {
  return async function rateLimit(req: Request, res: Response, next: NextFunction): Promise<void> {
    const key = buildKey(req, options);

    try {
      const count = await consumeCounter(key, options.windowSeconds);
      if (count > options.limit) {
        res.status(429).json({ status: "error", message: options.message });
        return;
      }

      next();
    } catch (error) {
      logger.warn("Rate limit guard failed open", {
        keyPrefix: options.keyPrefix,
        route: req.originalUrl,
        error: error instanceof Error ? error.message : String(error),
      });
      next();
    }
  };
}
