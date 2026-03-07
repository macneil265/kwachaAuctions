import { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { env } from "./env";
import { logger } from "./logger";

let io: SocketIOServer | null = null;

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
