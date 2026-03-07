import { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { z } from "zod";
import { env } from "./env";
import { logger } from "./logger";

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

  io.on("connection", (socket) => {
    logger.info("[socket] client connected", { socketId: socket.id });

    socket.on("auction:join", (payload: unknown) => {
      const parsed = auctionRoomSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit("socket:error", { message: "Invalid auction room payload" });
        return;
      }

      const room = getAuctionRoom(parsed.data.auctionId);
      socket.join(room);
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
