import type { PaginatedResponse } from "@/types/auction";
import { API_BASE_URL, ApiRequestError, type ApiError, type ApiOk, fetchWithSession, type AdminUserItem } from "./api";

export async function fetchAdminUsers(params: {
  page?: number;
  limit?: number;
  role?: string;
  search?: string;
  verified?: string;
  banned?: string;
  suspended?: string;
}) {
  const search = new URLSearchParams();
  if (params.page) search.set("page", String(params.page));
  if (params.limit) search.set("limit", String(params.limit));
  if (params.role && params.role !== "all") search.set("role", params.role);
  if (params.search) search.set("search", params.search);
  if (params.verified) search.set("verified", params.verified);
  if (params.banned) search.set("banned", params.banned);
  if (params.suspended) search.set("suspended", params.suspended);

  const response = await fetchWithSession(`${API_BASE_URL}/admin/users?${search.toString()}`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  const payload = (await response.json()) as ApiOk<PaginatedResponse<AdminUserItem>> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to load users", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function exportAdminUsersCsv(params: {
  role?: string;
  search?: string;
  verified?: string;
  banned?: string;
  suspended?: string;
  limit?: number;
} = {}): Promise<Blob> {
  const search = new URLSearchParams();
  if (params.role && params.role !== "all") search.set("role", params.role);
  if (params.search) search.set("search", params.search);
  if (params.verified) search.set("verified", params.verified);
  if (params.banned) search.set("banned", params.banned);
  if (params.suspended) search.set("suspended", params.suspended);
  if (params.limit) search.set("limit", String(params.limit));

  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/export?${search.toString()}`, {
    headers: { "Content-Type": "text/csv" },
  });
  if (!response.ok) {
    throw new ApiRequestError("Export failed", response.status);
  }
  return response.blob();
}

export async function updateAdminUserRoles(id: string, roles: string[]) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/roles`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ roles }),
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Update roles failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function impersonateAdminUser(id: string, reason?: string): Promise<{ token: string; user: { id: string; email: string; name: string } }> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/impersonate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  const payload = (await response.json()) as ApiOk<{ token: string; user: { id: string; email: string; name: string } }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Impersonation failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function verifyAdminUser(id: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/verify`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Verify failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function banAdminUser(id: string, reason: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/ban`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Ban failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function unbanAdminUser(id: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/unban`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Unban failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function suspendAdminUser(id: string, durationHours: number, reason: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/suspend`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ durationHours, reason }),
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Suspend failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function unsuspendAdminUser(id: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/unsuspend`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Unsuspend failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function warnAdminUser(id: string, reason: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/warn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Warn failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function resetAdminUserBidLimit(id: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/reset-bid-limit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Reset failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function fetchAdminUserSummary(id: string) {
  const data = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/summary`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  const payload = (await data.json()) as ApiOk<{ auctions: number; bids: number; disputes: number }> | ApiError;
  if (!data.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Summary failed", data.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export type AdminUserProfile = {
  user: {
    id: string;
    email: string;
    name: string;
    roles: string[];
    isVerified: boolean;
    isBanned: boolean;
    banReason: string | null;
    isSuspended: boolean;
    suspendedUntil: string | null;
    suspensionReason: string | null;
    createdAt: string | null;
  };
  auctions: Array<{
    id: string;
    title: string;
    status: string | null;
    currentPrice: number;
    reservePrice: number | null;
    buyItNowPrice: number | null;
    bidCount: number;
    endTime: string | null;
    createdAt: string | null;
  }>;
  bids: Array<{
    id: string;
    auctionId: string;
    auctionTitle: string | null;
    amount: number;
    isProxyBid: boolean;
    isWinningBid: boolean;
    placedAt: string | null;
  }>;
  transactions: Array<{
    id: string;
    type: string;
    status: string | null;
    auctionId: string | null;
    payerId: string | null;
    payeeId: string | null;
    grossAmount: number;
    netAmount: number;
    createdAt: string | null;
  }>;
  messages: Array<{
    id: string;
    auctionId: string;
    transactionId: string;
    content: string | null;
    imageUrl: string | null;
    isSystem: boolean;
    isRead: boolean;
    direction: "sent" | "received";
    counterpartyId: string;
    createdAt: string | null;
  }>;
  disputes: Array<{
    id: string;
    reason: string;
    status: string | null;
    auctionId: string;
    transactionId: string;
    raisedByRole: string;
    createdAt: string | null;
  }>;
};

export async function fetchAdminUserProfile(id: string, limit = 10): Promise<AdminUserProfile> {
  const data = await fetchWithSession(`${API_BASE_URL}/admin/users/${id}/profile?limit=${limit}`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  const payload = (await data.json()) as ApiOk<AdminUserProfile> | ApiError;
  if (!data.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Profile failed", data.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}
