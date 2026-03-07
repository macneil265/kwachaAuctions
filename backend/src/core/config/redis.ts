import { Redis } from "@upstash/redis";
import { env } from "./env";

let redisClient: Redis | null = null;

export function getRedis(): Redis {
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    throw new Error("UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required");
  }

  if (!redisClient) {
    redisClient = new Redis({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
    });
  }

  return redisClient;
}

export async function pingRedis(): Promise<string | null> {
  const redis = getRedis();
  const value = Date.now().toString();
  await redis.set("health:redis:ping", value, { ex: 60 });
  const result = await redis.get<string>("health:redis:ping");
  return result ?? null;
}
