import dns from "node:dns";
import { createServer } from "node:http";
import { app } from "./app";
import { isCloudinaryConfigured, pingCloudinary } from "./core/config/cloudinary";
import { env } from "./core/config/env";
import { logger } from "./core/config/logger";
import { checkDatabaseConnection, prisma } from "./core/config/prisma";
import { pingRedis } from "./core/config/redis";
import { isResendConfigured, pingResend } from "./core/config/resend";
import { initSocket } from "./core/config/socket";

async function checkDatabaseWithRetry(attempts = 3): Promise<void> {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await checkDatabaseConnection();
      return;
    } catch (error) {
      if (attempt === attempts) throw error;
      logger.warn(`[startup] Database check failed (attempt ${attempt}/${attempts}); retrying`, { error });
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
}

async function bootstrap() {
  const startupStatus: Record<string, "OK" | "SKIPPED"> = {
    socket: "SKIPPED",
    postgres: "SKIPPED",
    redis: "SKIPPED",
    cloudinary: "SKIPPED",
    resend: "SKIPPED",
  };

  if (env.DB_IP_FAMILY === 4) {
    dns.setDefaultResultOrder("ipv4first");
    logger.info("[startup] DNS result order set to ipv4first");
  }

  if (!env.SKIP_EXTERNAL_SERVICES) {
    await checkDatabaseWithRetry();
    startupStatus.postgres = "OK";
    logger.info("[startup] Supabase Postgres connected");

    if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
      await pingRedis();
      startupStatus.redis = "OK";
      logger.info("[startup] Upstash Redis connected");
    } else {
      logger.warn("[startup] Redis skipped (missing UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN)");
    }

    if (isCloudinaryConfigured()) {
      await pingCloudinary();
      startupStatus.cloudinary = "OK";
      logger.info("[startup] Cloudinary connected");
    } else {
      logger.warn("[startup] Cloudinary skipped (missing CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET)");
    }

    if (isResendConfigured()) {
      try {
        await pingResend();
        startupStatus.resend = "OK";
        logger.info("[startup] Resend connected");
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        if (env.NODE_ENV === "production") {
          throw error;
        }

        logger.warn(`[startup] Resend check failed in ${env.NODE_ENV}; continuing without email delivery: ${message}`);
      }
    } else {
      logger.warn("[startup] Resend skipped (missing RESEND_API_KEY / EMAIL_FROM)");
    }
  } else {
    logger.warn("[startup] External services skipped (SKIP_EXTERNAL_SERVICES=true)");
  }

  const httpServer = createServer(app);
  initSocket(httpServer);
  startupStatus.socket = "OK";
  logger.info("[startup] Socket.IO connected");

  httpServer.listen(env.PORT, () => {
    logger.info(`[startup] Backend running on port ${env.PORT}`);
    logger.info(
      `[startup] Services: socket=${startupStatus.socket}, postgres=${startupStatus.postgres}, redis=${startupStatus.redis}, cloudinary=${startupStatus.cloudinary}, resend=${startupStatus.resend}`,
    );
  });

  if (env.NODE_ENV === "development") {
    const keepAlive = setInterval(() => {
      checkDatabaseConnection().catch((error) => {
        logger.warn("[keepalive] Database ping failed", { error });
      });
    }, 4 * 60 * 1000);
    keepAlive.unref();
  }
}

bootstrap().catch((error) => {
  logger.error("Failed to bootstrap server", error);
  process.exit(1);
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception", error);
});

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", reason);
});

async function shutdown(signal: string): Promise<void> {
  logger.info(`[shutdown] Received ${signal}, closing Prisma client`);
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
