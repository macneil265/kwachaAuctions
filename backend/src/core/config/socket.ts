import { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { z } from "zod";
import { env } from "./env";
import { logger } from "./logger";
import { prisma } from "./prisma";
import { verifyAccessToken } from "../utils/auth";

let io: SocketIOServer | null = null;
const auctionRoomSchema = z.object({ auctionId: z.string().uuid() });
const ADMIN_ROOM = "admin";
const USER_ROOM_PREFIX = "user";
const ACCESS_COOKIE_NAME = "kwacha_access_token";
const CSRF_COOKIE_NAME = "kwacha_csrf_token";
const FRONTEND_ORIGIN = new URL(env.FRONTEND_URL).origin;

export function initSocket(server: HttpServer): SocketIOServer {
  if (io) {
    return io;
  }

  io = new SocketIOServer(server, {
    cors: {
      origin: env.FRONTEND_URL,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const origin = typeof socket.handshake.headers.origin === "string" ? socket.handshake.headers.origin : undefined;
      if (origin !== FRONTEND_ORIGIN) {
        next(new Error("Forbidden: invalid socket origin"));
        return;
      }

      const authToken = typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : undefined;
      const csrfCookieToken = extractCookieToken(socket.handshake.headers.cookie, CSRF_COOKIE_NAME);
      const accessToken = extractBearerToken(socket.handshake.headers.authorization)
        ?? extractCookieToken(socket.handshake.headers.cookie, ACCESS_COOKIE_NAME);

      if (!authToken) {
        next(new Error("Unauthorized: missing socket token"));
        return;
      }

      if (!csrfCookieToken || authToken !== csrfCookieToken) {
        next(new Error("Unauthorized: invalid socket token"));
        return;
      }

      if (!accessToken) {
        next(new Error("Unauthorized: missing session cookie"));
        return;
      }

      const payload = verifyAccessToken(accessToken);
      const user = await prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user) {
        next(new Error("Unauthorized: invalid socket token"));
        return;
      }

      const userRecord = user as unknown as Record<string, unknown>;
      if (Boolean(userRecord.is_banned ?? userRecord.isBanned ?? false)) {
        next(new Error("Forbidden: account is banned"));
        return;
      }

      const roles = Array.isArray(userRecord.roles) ? userRecord.roles.map((role) => String(role)) : [];
      socket.data.user = { id: String(userRecord.id), email: String(userRecord.email), roles };
      next();
    } catch {
      next(new Error("Unauthorized: invalid socket token"));
    }
  });

  io.on("connection", (socket) => {
    logger.info("[socket] client connected", { socketId: socket.id, userId: socket.data.user?.id });

    const roles = Array.isArray(socket.data.user?.roles) ? socket.data.user.roles : [];
    if (roles.includes("admin")) {
      socket.join(getAdminRoom());
    }
    if (socket.data.user?.id) {
      socket.join(getUserRoom(socket.data.user.id));
    }

    socket.on("auction:join", (payload: unknown) => {
      const parsed = auctionRoomSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit("socket:error", { message: "Invalid auction room payload" });
        return;
      }

      const room = getAuctionRoom(parsed.data.auctionId);
      socket.join(room);
      socket.emit("auction:joined", { auctionId: parsed.data.auctionId, room });
      logger.info("[socket] room joined", { socketId: socket.id, room });
    });

    socket.on("auction:leave", (payload: unknown) => {
      const parsed = auctionRoomSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit("socket:error", { message: "Invalid auction room payload" });
        return;
      }

      const room = getAuctionRoom(parsed.data.auctionId);
      socket.leave(room);
      logger.info("[socket] room left", { socketId: socket.id, room });
    });

    socket.on("disconnect", (reason) => {
      logger.info("[socket] client disconnected", { socketId: socket.id, reason });
    });
  });

  return io;
}

export function getIO(): SocketIOServer {
  if (!io) {
    throw new Error("Socket.IO is not initialized");
  }

  return io;
}

export function getSocketStats(): { connectedClients: number } {
  const socket = getIO();
  return {
    connectedClients: socket.engine.clientsCount,
  };
}

export function getAuctionRoom(auctionId: string): string {
  return `auction:${auctionId}`;
}

export function getAdminRoom(): string {
  return ADMIN_ROOM;
}

export function getUserRoom(userId: string): string {
  return `${USER_ROOM_PREFIX}:${userId}`;
}

function extractBearerToken(authorization?: string | string[]): string | null {
  if (!authorization || Array.isArray(authorization)) {
    return null;
  }
  if (!authorization.startsWith("Bearer ")) {
    return null;
  }
  return authorization.slice(7);
}

function extractCookieToken(cookieHeader: string | string[] | undefined, name: string): string | null {
  if (!cookieHeader || Array.isArray(cookieHeader)) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const [key, ...valueParts] = part.trim().split("=");
    if (key === name) {
      const value = valueParts.join("=");
      return value ? decodeURIComponent(value) : null;
    }
  }

  return null;
}
