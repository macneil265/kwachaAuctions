import { logger } from "../../core/config/logger";
import { getAdminRoom, getIO } from "../../core/config/socket";

export type AdminActivityPayload = {
  id: string;
  type: "bid" | "listing" | "payment" | "dispute" | "user" | "notification";
  message: string;
  timestamp: string;
  actor?: string | null;
  auctionId?: string | null;
  amount?: number | null;
  currency?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
};

export function emitAdminActivity(payload: AdminActivityPayload): void {
  try {
    const io = getIO();
    io.to(getAdminRoom()).emit("admin:activity", payload);
  } catch (error) {
    logger.warn("Admin activity socket emit failed", { error: (error as Error).message });
  }
}
