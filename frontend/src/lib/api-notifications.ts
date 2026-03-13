import { API_BASE_URL, ApiRequestError, type ApiError, type ApiOk, fetchWithSession } from "./api";

export type AdminNotification = {
  id: string;
  message: string;
  type: string;
  createdAt: string | null;
  recipient?: { id: string; email?: string | null; name?: string | null } | null;
  isRead?: boolean;
};

export async function fetchAdminNotifications(limit = 50): Promise<AdminNotification[]> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/notifications?limit=${limit}`, { cache: "no-store" });
  const payload = (await response.json()) as ApiOk<{ items: AdminNotification[] }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to load notifications", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.items;
}

export async function broadcastAdminNotification(message: string, role?: "buyer" | "seller" | "admin") {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/notifications/broadcast`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, role }),
  });
  const payload = (await response.json()) as ApiOk<{ created: number }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Broadcast failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function sendTargetedAdminNotification(userId: string, message: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/notifications/target`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, message }),
  });
  const payload = (await response.json()) as ApiOk<{ id: string }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Send failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function markAdminNotificationRead(id: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/notifications/${id}/read`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
  });
  const payload = (await response.json()) as ApiOk<{ message: string }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to mark notification", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}
