import { API_BASE_URL, ApiRequestError, fetchWithSession, type ApiError, type ApiOk } from "@/lib/api";

export type UserNotification = {
  id: string;
  message: string;
  type: string;
  createdAt: string | null;
  isRead: boolean;
  auctionId?: string | null;
  transactionId?: string | null;
};

export async function fetchUserNotifications(limit = 50, unreadOnly = false): Promise<UserNotification[]> {
  const params = new URLSearchParams();
  params.set("limit", String(limit));
  if (unreadOnly) params.set("unread", "true");
  const response = await fetchWithSession(`${API_BASE_URL}/notifications?${params.toString()}`, { cache: "no-store" });
  const payload = (await response.json()) as ApiOk<{ items: UserNotification[] }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to load notifications", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.items;
}

export async function markNotificationRead(id: string): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/notifications/${id}/read`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
  });
  const payload = (await response.json()) as ApiOk<{ notification: { id: string; isRead: boolean } }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to mark notification read", response.status, payload.status === "error" ? payload.data : undefined);
  }
}

export async function markAllNotificationsRead(): Promise<number> {
  const response = await fetchWithSession(`${API_BASE_URL}/notifications/read-all`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
  });
  const payload = (await response.json()) as ApiOk<{ updated: number }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to mark notifications read", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.updated;
}
