import { API_BASE_URL, ApiRequestError, type ApiError, type ApiOk, fetchWithSession } from "./api";

export type AdminAuditEvent = {
  id?: string;
  message?: string;
  type?: string;
  actor?: string;
  createdAt?: string | null;
};

export async function fetchAdminAuditEvents(limit = 100): Promise<AdminAuditEvent[]> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/audit?limit=${limit}`, { cache: "no-store" });
  const payload = (await response.json()) as ApiOk<{ items: AdminAuditEvent[] }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to load audit log", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.items;
}
