import cors from "cors";
import express, { type Request } from "express";
import { IncomingMessage, ServerResponse } from "node:http";
import helmet from "helmet";
import { env } from "./core/config/env";
import { pingCloudinary } from "./core/config/cloudinary";
import { logger } from "./core/config/logger";
import { checkDatabaseConnection, getDatabasePing } from "./core/config/prisma";
import { pingRedis } from "./core/config/redis";
import { pingResend } from "./core/config/resend";
import { csrfProtection } from "./core/security/csrf";
import { getSocketStats } from "./core/config/socket";
import { adminAnalyticsRouter } from "./modules/admin/admin.analytics.routes";
import { adminAuctionsRouter } from "./modules/admin/admin.auctions.routes";
import { adminFinanceRouter } from "./modules/admin/admin.finance.routes";
import { adminUsersRouter } from "./modules/admin/admin.users.routes";
import { adminDisputesRouter } from "./modules/admin/admin.disputes.routes";
import { adminNotificationsRouter } from "./modules/admin/admin.notifications.routes";
import { adminConfigRouter } from "./modules/admin/admin.config.routes";
import { adminAuditRouter } from "./modules/admin/admin.audit.routes";
import { adminHealthRouter } from "./modules/admin/admin.health.routes";
import { adminOverviewRouter } from "./modules/admin/admin.overview.routes";
import { adminActivityRouter } from "./modules/admin/admin.activity.routes";
import { adminErrorsRouter } from "./modules/admin/admin.errors.routes";
import { adminDatabaseRouter } from "./modules/admin/admin.database.routes";
import { authRouter } from "./modules/auth/auth.routes";
import { auctionsRouter } from "./modules/auctions/auctions.routes";
import { buyerRouter } from "./modules/buyer/buyer.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";
import { payChanguRouter } from "./modules/paychangu/paychangu.routes";
import { uploadsRouter } from "./modules/uploads/uploads.routes";
import { usersRouter } from "./modules/users/users.routes";
import { sellerRouter } from "./modules/seller/seller.routes";
import { schedulePaymentWindowChecks } from "./modules/buyer/payment-window.service";
import { scheduleReserveDecisionChecks } from "./modules/auctions/reserve-decision.service";
import { subscriptionsRouter } from "./modules/subscriptions/subscriptions.routes";
import { adminSubscriptionsRouter } from "./modules/admin/admin.subscriptions.routes";

export const app = express();

function captureRawBody(req: Request, buf: Buffer, encoding?: BufferEncoding | string): void {
  if (!buf || !buf.length) return;
  req.rawBody = buf.toString((encoding as BufferEncoding) ?? "utf-8");
}

const allowedOrigins = [
  env.FRONTEND_URL,
  "http://localhost:3000",
  "http://localhost:3001",
  "https://kwacha-auctions-frontend-macneils-projects.vercel.app",
  "https://kwacha-auctions-frontend.vercel.app",
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  }),
);
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(
  express.json({
    verify(req: IncomingMessage, _res: ServerResponse, buf, encoding) {
      captureRawBody(req as Request, buf, encoding);
    },
  }),
);
app.use("/api/v1/paychangu", payChanguRouter);
app.use("/api/v1", csrfProtection);

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/auctions", auctionsRouter);
app.use("/api/v1/uploads", uploadsRouter);
app.use("/api/v1/notifications", notificationsRouter);
app.use("/api/v1/subscriptions", subscriptionsRouter);
app.use("/api/v1/admin/auctions", adminAuctionsRouter);
app.use("/api/v1/admin/users", adminUsersRouter);
app.use("/api/v1/admin/finance", adminFinanceRouter);
app.use("/api/v1/admin/analytics", adminAnalyticsRouter);
app.use("/api/v1/admin/disputes", adminDisputesRouter);
app.use("/api/v1/admin/notifications", adminNotificationsRouter);
app.use("/api/v1/admin/config", adminConfigRouter);
app.use("/api/v1/admin/audit", adminAuditRouter);
app.use("/api/v1/admin/health", adminHealthRouter);
app.use("/api/v1/admin/overview", adminOverviewRouter);
app.use("/api/v1/admin/activity", adminActivityRouter);
app.use("/api/v1/admin/errors", adminErrorsRouter);
app.use("/api/v1/admin/subscriptions", adminSubscriptionsRouter);
app.use("/api/v1/admin/database", adminDatabaseRouter);
app.use("/api/v1/users", usersRouter);
app.use("/api/v1/seller", sellerRouter);
schedulePaymentWindowChecks();
scheduleReserveDecisionChecks();
app.use("/api/v1/buyer", buyerRouter);

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/health/socket", (_req, res) => {
  try {
    const stats = getSocketStats();
    if (env.NODE_ENV === "production") {
      res.json({ status: "ok" });
      return;
    }
    res.json({ status: "ok", message: "Socket.IO ready", ...stats });
  } catch (error) {
    logger.error("Socket.IO health check failed", error, { route: "/health/socket" });
    res.status(500).json(env.NODE_ENV === "production" ? { status: "error" } : { status: "error", message: "Socket.IO not initialized" });
  }
});

app.get("/health/db", async (_req, res) => {
  if (env.SKIP_EXTERNAL_SERVICES) {
    res.json(env.NODE_ENV === "production" ? { status: "error" } : { status: "skipped", message: "DB check skipped (SKIP_EXTERNAL_SERVICES=true)" });
    return;
  }

  try {
    await checkDatabaseConnection();
    res.json(env.NODE_ENV === "production" ? { status: "ok" } : { status: "ok", message: "Connected to Supabase Postgres" });
  } catch (error) {
    logger.error("Database check failed", error, { route: "/health/db" });
    res.status(500).json(env.NODE_ENV === "production" ? { status: "error" } : { status: "error", message: "Failed to connect to Supabase Postgres" });
  }
});

app.get("/health/db/ping", async (_req, res) => {
  if (env.SKIP_EXTERNAL_SERVICES) {
    res.json(env.NODE_ENV === "production" ? { status: "error" } : { status: "skipped", message: "DB ping skipped (SKIP_EXTERNAL_SERVICES=true)" });
    return;
  }

  try {
    const ping = await getDatabasePing();
    res.json(env.NODE_ENV === "production" ? { status: "ok" } : { status: "ok", message: "Database ping successful", ...ping });
  } catch (error) {
    logger.error("Database ping failed", error, { route: "/health/db/ping" });
    res.status(500).json(env.NODE_ENV === "production" ? { status: "error" } : { status: "error", message: "Database ping failed" });
  }
});

app.get("/health/redis", async (_req, res) => {
  if (env.SKIP_EXTERNAL_SERVICES) {
    res.json(env.NODE_ENV === "production" ? { status: "error" } : { status: "skipped", message: "Redis check skipped (SKIP_EXTERNAL_SERVICES=true)" });
    return;
  }

  try {
    const value = await pingRedis();
    res.json(env.NODE_ENV === "production" ? { status: "ok" } : { status: "ok", message: "Redis ping successful", value });
  } catch (error) {
    logger.error("Redis ping failed", error, { route: "/health/redis" });
    res.status(500).json(env.NODE_ENV === "production" ? { status: "error" } : { status: "error", message: "Failed to connect to Redis" });
  }
});

app.get("/health/cloudinary", async (_req, res) => {
  if (env.SKIP_EXTERNAL_SERVICES) {
    res.json(env.NODE_ENV === "production" ? { status: "error" } : { status: "skipped", message: "Cloudinary check skipped (SKIP_EXTERNAL_SERVICES=true)" });
    return;
  }

  try {
    const status = await pingCloudinary();
    res.json(env.NODE_ENV === "production" ? { status: "ok" } : { status: "ok", message: "Cloudinary ping successful", providerStatus: status });
  } catch (error) {
    logger.error("Cloudinary ping failed", error, { route: "/health/cloudinary" });
    res.status(500).json(env.NODE_ENV === "production" ? { status: "error" } : { status: "error", message: "Failed to connect to Cloudinary" });
  }
});

app.get("/health/resend", async (_req, res) => {
  if (env.SKIP_EXTERNAL_SERVICES) {
    res.json(env.NODE_ENV === "production" ? { status: "error" } : { status: "skipped", message: "Resend check skipped (SKIP_EXTERNAL_SERVICES=true)" });
    return;
  }

  try {
    const status = await pingResend();
    res.json(env.NODE_ENV === "production" ? { status: "ok" } : { status: "ok", message: "Resend ping successful", providerStatus: status });
  } catch (error) {
    logger.error("Resend ping failed", error, { route: "/health/resend" });
    res.status(500).json(env.NODE_ENV === "production" ? { status: "error" } : { status: "error", message: "Failed to connect to Resend" });
  }
});
