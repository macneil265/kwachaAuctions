import { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { z } from "zod";
import { env } from "./env";
import { logger } from "./logger";
import { prisma } from "./prisma";
import { verifyAccessToken } from "../utils/auth";

let io: SocketIOServer | null = null;
const auctionRoomSchema = z.object({ auctionId: z.string().uuid() });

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
      const authToken = typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : undefined;
      const headerToken = extractBearerToken(socket.handshake.headers.authorization);
      const token = authToken ?? headerToken;

      if (!token) {
        next(new Error("Unauthorized: missing socket token"));
        return;
      }

      const payload = verifyAccessToken(token);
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

      socket.data.user = { id: String(userRecord.id), email: String(userRecord.email) };
      next();
    } catch {
      next(new Error("Unauthorized: invalid socket token"));
    }
  });

  io.on("connection", (socket) => {
    logger.info("[socket] client connected", { socketId: socket.id, userId: socket.data.user?.id });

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

function extractBearerToken(authorization?: string | string[]): string | null {
  if (!authorization || Array.isArray(authorization)) {
    return null;
  }
  if (!authorization.startsWith("Bearer ")) {
    return null;
  }
  return authorization.slice(7);
}
