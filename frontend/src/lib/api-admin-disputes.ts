import { API_BASE_URL, ApiRequestError, type ApiError, type ApiOk, fetchWithSession } from "./api";

export type AdminDisputeListItem = {
  id: string;
  status: string | null;
  reason: string;
  raisedByRole: string | null;
  createdAt: string | null;
  auctionId: string;
};

export type AdminDispute = {
  id: string;
  status: string | null;
  reason: string;
  description?: string | null;
  raisedByRole: string | null;
  createdAt: string | null;
  auctionId: string;
  transactionId: string;
  raisedBy?: { id: string; email?: string | null; name?: string | null };
  auction?: { id: string; title: string };
  transaction?: { id: string; grossAmount: number; netAmount: number; status: string | null };
  evidence: string[];
  messages: Array<{
    id: string;
    content: string | null;
    imageUrl: string | null;
    isSystem: boolean;
    createdAt: string | null;
    sender: { id: string; email?: string | null; name?: string | null } | null;
  }>;
  escrowRecords: Array<{
    id: string;
    status: string | null;
    notes: string | null;
    createdAt: string | null;
  }>;
  timeline: Array<{
    id: string;
    type: "payment" | "escrow" | "message";
    label: string;
    detail: string;
    time: string | null;
    actor?: string | null;
  }>;
};

export async function fetchAdminDisputes(params: { page?: number; limit?: number; status?: string; search?: string }) {
  const search = new URLSearchParams();
  if (params.page) search.set("page", String(params.page));
  if (params.limit) search.set("limit", String(params.limit));
  if (params.status && params.status !== "all") search.set("status", params.status);
  if (params.search) search.set("search", params.search);

  const response = await fetchWithSession(`${API_BASE_URL}/admin/disputes?${search.toString()}`, {
    cache: "no-store",
  });
  const payload = (await response.json()) as ApiOk<{ items: AdminDisputeListItem[]; pagination: any }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to load disputes", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function fetchAdminDispute(id: string): Promise<AdminDispute> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/disputes/${id}`, {
    cache: "no-store",
  });
  const payload = (await response.json()) as ApiOk<AdminDispute> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to load dispute", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function ruleAdminDispute(id: string, outcome: "buyer" | "seller" | "partial", notes?: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/disputes/${id}/rule`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ outcome, notes }),
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to resolve dispute", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function requestInfoForDispute(id: string, message: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/disputes/${id}/request-info`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to request info", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function escalateDispute(id: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/disputes/${id}/escalate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to escalate", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function closeDispute(id: string, notes?: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/disputes/${id}/close`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ notes }),
  });
  const payload = (await response.json()) as ApiOk<any> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to close", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}
