import type { Auction, Bid, PaginatedResponse } from "@/types/auction";

const envApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? process.env.NEXT_PUBLIC_API_URL;
export const API_BASE_URL = envApiBaseUrl ?? "http://localhost:4000/api/v1";
type NextRequestInit = RequestInit & { next?: { revalidate?: number } };

export type ApiOk<T> = {
  status: "ok";
  data: T;
  message?: string;
};

export type ApiError = {
  status: "error";
  message: string;
  data?: unknown;
};

export type ApiFetchInit = RequestInit & {
  skipAuthRefresh?: boolean;
};
const CSRF_COOKIE_NAME = "kwacha_csrf_token";

export class ApiRequestError extends Error {
  statusCode: number;
  data?: unknown;

  constructor(message: string, statusCode: number, data?: unknown) {
    super(message);
    this.name = "ApiRequestError";
    this.statusCode = statusCode;
    this.data = data;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;

  for (const part of document.cookie.split(";")) {
    const [key, ...valueParts] = part.trim().split("=");
    if (key === name) {
      const value = valueParts.join("=");
      return value ? decodeURIComponent(value) : null;
    }
  }

  return null;
}

export async function ensureCsrfCookie(): Promise<string | null> {
  const existing = readCookie(CSRF_COOKIE_NAME);
  if (existing) return existing;

  const response = await fetch(`${API_BASE_URL}/auth/csrf`, {
    credentials: "include",
  });
  if (!response.ok) return null;

  return readCookie(CSRF_COOKIE_NAME);
}

export function getCsrfCookieToken(): string | null {
  return readCookie(CSRF_COOKIE_NAME);
}

export async function fetchWithSession(input: string, init?: ApiFetchInit): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers ?? {});

  if (typeof window !== "undefined") {
    const impersonationToken = window.localStorage.getItem("kwacha_impersonation_token");
    const path = window.location?.pathname ?? "";
    const isAdminPath = path.startsWith("/admin") || path.startsWith("/dashboard/admin");
    if (impersonationToken && !isAdminPath) {
      headers.set("Authorization", `Bearer ${impersonationToken}`);
    }
  }

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrfToken = await ensureCsrfCookie();
    if (csrfToken) {
      headers.set("X-CSRF-Token", csrfToken);
    }
  }

  const response = await fetch(input, {
    ...init,
    credentials: "include",
    headers,
  });

  if (init?.skipAuthRefresh || response.status !== 401 || input.endsWith("/auth/refresh")) {
    return response;
  }

  const refreshResponse = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(headers.get("X-CSRF-Token") ? { "X-CSRF-Token": headers.get("X-CSRF-Token")! } : {}),
    },
    body: JSON.stringify({}),
  });

  if (!refreshResponse.ok) {
    return response;
  }

  return fetch(input, {
    ...init,
    credentials: "include",
    headers,
  });
}

async function apiGet<T>(path: string, init?: NextRequestInit): Promise<T> {
  const response = await fetchWithSession(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (response.status === 204) {
    // Allow callers to treat 204 as "no data" without throwing due to JSON parsing.
    return undefined as T;
  }

  let payload: ApiOk<T> | ApiError;

  try {
    payload = (await response.json()) as ApiOk<T> | ApiError;
  } catch {
    throw new ApiRequestError("Invalid response from server", response.status);
  }

  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Request failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data;
}

export interface PlaceBidPlacedResponse {
  bid: Bid;
  auction: Auction;
  autoBid?: Bid;
  antiSniping?: {
    extendedBySeconds?: number;
  };
}

export interface PlaceBidMaxUpdatedResponse {
  auction: Auction;
  maxProxyAmount: number;
}

export type PlaceBidResponse = PlaceBidPlacedResponse | PlaceBidMaxUpdatedResponse;

export interface CreateAuctionInput {
  title: string;
  description: string;
  category: "physical_goods" | "digital_assets" | "real_estate" | "vehicles" | "art_collectibles" | "general";
  images: string[];
  startingPrice: number;
  reservePrice?: number;
  buyItNowPrice?: number;
  minBidIncrement?: number;
  endTime: string;
  status?: "draft" | "pending_review";
}

export interface UpdateAuctionInput {
  title?: string;
  description?: string;
  category?: CreateAuctionInput["category"];
  images?: string[];
  startingPrice?: number;
  reservePrice?: number;
  buyItNowPrice?: number;
  minBidIncrement?: number;
  endTime?: string;
}

export interface RelistAuctionInput {
  title?: string;
  description?: string;
  category?: CreateAuctionInput["category"];
  images?: string[];
  startingPrice?: number;
  reservePrice?: number;
  buyItNowPrice?: number;
  minBidIncrement?: number;
  endTime?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  roles: string[];
  authProviders?: OAuthProvider[];
  isVerified: boolean;
  createdAt: string | null;
}

export type OAuthProvider = "google" | "facebook";

export interface AuthProviderInfo {
  provider: OAuthProvider;
  enabled: boolean;
  authUrl: string | null;
}

export interface AuthPayload {
  user: AuthUser;
  requiresProfileCompletion?: boolean;
}

export interface AdminPendingAuction {
  id: string;
  sellerId: string;
  title: string;
  status: string | null;
  rejectionReason: string | null;
  createdAt: string | null;
  seller?: { id: string; email: string };
}

export interface AdminUserItem {
  id: string;
  email: string;
  name: string | null;
  roles: string[];
  isVerified: boolean;
  isBanned: boolean;
  banReason?: string | null;
  isSuspended?: boolean;
  suspendedUntil?: string | null;
  suspensionReason?: string | null;
  createdAt: string | null;
  authProviders: OAuthProvider[];
}

export interface AdminUsersResponse {
  items: AdminUserItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminFinanceOverview {
  summary: {
    pendingTransactions: number;
    completedTransactions: number;
    totalGrossAmount: number;
    escrowHeld: number;
    escrowReleased: number;
    escrowDisputed: number;
  };
  recentTransactions: Array<{
    id: string;
    type: string;
    status: string | null;
    grossAmount: number;
    netAmount: number;
    createdAt: string | null;
    auctionId: string | null;
  }>;
}

export interface AdminAnalyticsOverview {
  summary: {
    totalUsers: number;
    totalSellers: number;
    totalAuctions: number;
    activeAuctions: number;
    endedAuctions: number;
    completedAuctions: number;
    totalBids: number;
    avgBidsPerAuction: number;
  };
}

export async function fetchAdminPendingAuctions(): Promise<Auction[]> {
  const data = await apiGet<{ items: Auction[] }>("/admin/auctions/pending", { cache: "no-store" });
  return data.items;
}

export interface AdminAuctionListParams {
  page?: number;
  limit?: number;
  status?: string;
  query?: string;
}

export async function fetchAdminAuctions(params: AdminAuctionListParams = {}) {
  const search = new URLSearchParams();
  if (params.page) search.set("page", String(params.page));
  if (params.limit) search.set("limit", String(params.limit));
  if (params.status && params.status !== "all") search.set("status", params.status);
  if (params.query) search.set("q", params.query);

  return apiGet<PaginatedResponse<Auction>>(`/admin/auctions?${search.toString()}`, {
    cache: "no-store",
  });
}

export async function extendAdminAuction(id: string, minutes: number): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/${id}/extend`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ minutes }),
  });
  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Extend failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.auction;
}

export async function cancelAdminAuction(id: string, reason: string): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/${id}/cancel`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Cancel failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.auction;
}

export async function fetchAdminAuctionBids(id: string) {
  const data = await apiGet<{ bids: Array<{ id: string; amount: number; isProxyBid: boolean; isWinningBid: boolean; placedAt: string | null; bidder: { id: string; email?: string | null; name?: string | null } }> }>(
    `/admin/auctions/${id}/bids`,
    { cache: "no-store" },
  );
  return data.bids;
}

export async function exportAdminAuctionsCsv(params: { status?: string; q?: string; limit?: number } = {}): Promise<Blob> {
  const search = new URLSearchParams();
  if (params.status) search.set("status", params.status);
  if (params.q) search.set("q", params.q);
  if (params.limit) search.set("limit", String(params.limit));
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/export?${search.toString()}`, {
    method: "GET",
  });
  if (!response.ok) {
    throw new ApiRequestError("Export failed", response.status);
  }
  return response.blob();
}

export async function overrideAdminReserveDecision(id: string, reason?: string): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/${id}/override-reserve`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Override failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.auction;
}

export type AdminErrorEvent = {
  id: string;
  timestamp: string;
  message: string;
  context?: Record<string, unknown>;
};

export async function fetchAdminErrors(limit = 20): Promise<AdminErrorEvent[]> {
  const data = await apiGet<{ items: AdminErrorEvent[] }>(`/admin/errors?limit=${limit}`, { cache: "no-store" });
  return data.items;
}

export type AdminRevenueOverview = {
  range: { from: string | null; to: string | null };
  totals: { gross: number; net: number; gmv: number };
  byType: Array<{ type: string; gross: number; net: number; count: number }>;
  byCategory: Array<{ category: string; gross: number; count: number }>;
  daily: Array<{ date: string; gross: number; net: number }>;
};

export async function getAdminRevenueOverview(params: { from?: string; to?: string } = {}): Promise<AdminRevenueOverview> {
  const search = new URLSearchParams();
  if (params.from) search.set("from", params.from);
  if (params.to) search.set("to", params.to);
  return apiGet<AdminRevenueOverview>(`/admin/finance/revenue?${search.toString()}`, { cache: "no-store" });
}

export async function fetchAdminTransactions(params: {
  page?: number;
  limit?: number;
  status?: string;
  type?: string;
  q?: string;
  from?: string;
  to?: string;
}) {
  const search = new URLSearchParams();
  if (params.page) search.set("page", String(params.page));
  if (params.limit) search.set("limit", String(params.limit));
  if (params.status) search.set("status", params.status);
  if (params.type) search.set("type", params.type);
  if (params.q) search.set("q", params.q);
  if (params.from) search.set("from", params.from);
  if (params.to) search.set("to", params.to);
  return apiGet<{ items: Array<unknown>; pagination: PaginatedResponse<unknown>["pagination"] }>(`/admin/finance/transactions?${search.toString()}`, { cache: "no-store" });
}

export async function fetchAdminEscrowRecords(params: { page?: number; limit?: number; status?: string }) {
  const search = new URLSearchParams();
  if (params.page) search.set("page", String(params.page));
  if (params.limit) search.set("limit", String(params.limit));
  if (params.status) search.set("status", params.status);
  return apiGet<{ items: Array<unknown>; pagination: PaginatedResponse<unknown>["pagination"] }>(`/admin/finance/escrow?${search.toString()}`, { cache: "no-store" });
}

export async function fetchAdminPayouts(params: { page?: number; limit?: number; status?: string; q?: string; from?: string; to?: string }) {
  const search = new URLSearchParams();
  if (params.page) search.set("page", String(params.page));
  if (params.limit) search.set("limit", String(params.limit));
  if (params.status) search.set("status", params.status);
  if (params.q) search.set("q", params.q);
  if (params.from) search.set("from", params.from);
  if (params.to) search.set("to", params.to);
  return apiGet<{ items: Array<unknown>; pagination: PaginatedResponse<unknown>["pagination"] }>(`/admin/finance/payouts?${search.toString()}`, { cache: "no-store" });
}

export async function triggerAdminPayout(id: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/finance/payouts/${id}/trigger`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const payload = (await response.json()) as ApiOk<unknown> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Trigger failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function releaseAdminEscrow(id: string, reason?: string) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/finance/escrow/${id}/release`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  const payload = (await response.json()) as ApiOk<unknown> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Release failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function refundAdminTransaction(id: string, reason: string, amount?: number) {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/finance/transactions/${id}/refund`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason, amount }),
  });
  const payload = (await response.json()) as ApiOk<unknown> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Refund failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function exportAdminTransactionsCsv(params: { status?: string; type?: string; q?: string; from?: string; to?: string } = {}): Promise<Blob> {
  const search = new URLSearchParams();
  if (params.status) search.set("status", params.status);
  if (params.type) search.set("type", params.type);
  if (params.q) search.set("q", params.q);
  if (params.from) search.set("from", params.from);
  if (params.to) search.set("to", params.to);
  const response = await fetchWithSession(`${API_BASE_URL}/admin/finance/export?${search.toString()}`, { method: "GET" });
  if (!response.ok) {
    throw new ApiRequestError("Export failed", response.status);
  }
  return response.blob();
}

export async function approveAdminAuction(id: string): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/${id}/approve`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
  });
  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Approve failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.auction;
}

export async function rejectAdminAuction(id: string, reason: string): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/${id}/reject`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Reject failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.auction;
}

export async function editAdminAuction(id: string, input: Partial<{
  title: string;
  description: string;
  category: string;
  images: string[];
  startingPrice: number;
  currentPrice: number;
  reservePrice: number | null;
  buyItNowPrice: number | null;
  minBidIncrement: number;
  endTime: string;
}>): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/${id}/edit`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Edit failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.auction;
}

export async function flagAdminAuction(id: string, input: { flagged: boolean; reason?: string; freezeBidding?: boolean }): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/${id}/flag`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Flag update failed", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data.auction;
}

export type AdminActivityEventType =
  | "bid"
  | "listing"
  | "payment"
  | "dispute"
  | "user"
  | "system"
  | "payout"
  | "notification";

export interface AdminActivityEvent {
  id: string;
  type: AdminActivityEventType;
  message: string;
  timestamp: string;
  actor?: string | null;
  auctionId?: string | null;
  amount?: number | null;
  currency?: string | null;
}

export interface AdminOverviewResponse {
  metrics: {
    liveAuctions: number;
    bidsToday: number;
    revenueToday: number;
    revenueYesterday: number;
    newUsers: number;
    pendingApprovals: number;
    openDisputes: number;
  };
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  return apiGet<AdminOverviewResponse>("/admin/overview", { cache: "no-store" });
}

export async function fetchAdminActivityFeed(limit = 40): Promise<AdminActivityEvent[]> {
  const data = await apiGet<{ events: AdminActivityEvent[] }>(`/admin/activity?limit=${limit}`, {
    cache: "no-store",
  });
  return data.events;
}

export async function loginUser(params: { email: string; password: string }): Promise<AuthPayload> {
  const response = await fetchWithSession(`${API_BASE_URL}/auth/login`, {
    method: "POST",
    skipAuthRefresh: true,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });

  const payload = (await response.json()) as ApiOk<AuthPayload> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Login failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data;
}

export async function adminLoginUser(params: { email: string; password: string }): Promise<AuthPayload> {
  const response = await fetchWithSession(`${API_BASE_URL}/auth/admin/login`, {
    method: "POST",
    skipAuthRefresh: true,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });

  const payload = (await response.json()) as ApiOk<AuthPayload> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Admin login failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data;
}

export async function registerUser(params: { name: string; email: string; password: string; role: "buyer" | "seller" }): Promise<AuthPayload> {
  const response = await fetchWithSession(`${API_BASE_URL}/auth/register`, {
    method: "POST",
    skipAuthRefresh: true,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });

  const payload = (await response.json()) as ApiOk<AuthPayload> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Registration failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data;
}

export async function logoutUser(): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/auth/logout`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
  });

  const payload = (await response.json()) as ApiOk<null> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Logout failed";
    throw new ApiRequestError(errorMessage, response.status, payload.status === "error" ? payload.data : undefined);
  }
}

export async function listAuthProviders(): Promise<AuthProviderInfo[]> {
  const data = await apiGet<{ providers: AuthProviderInfo[] }>("/auth/providers", {
    cache: "no-store",
  });
  return data.providers;
}

export async function fetchCurrentUser(): Promise<AuthPayload> {
  const data = await apiGet<AuthPayload>("/auth/me", {
    cache: "no-store",
  });
  return data;
}

export async function createProviderLinkIntent(params: { provider: OAuthProvider }): Promise<{ provider: OAuthProvider; authorizationUrl: string | null }> {
  const response = await fetchWithSession(`${API_BASE_URL}/auth/providers/${params.provider}/link`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
  });

  const payload = (await response.json()) as ApiOk<{ provider: OAuthProvider; authorizationUrl: string | null }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Provider link failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }
  return payload.data;
}

export async function createGoogleSignInIntent(params?: { returnTo?: string }): Promise<{ provider: OAuthProvider; authorizationUrl: string | null }> {
  const response = await fetchWithSession(`${API_BASE_URL}/auth/providers/google/signin`, {
    method: "POST",
    skipAuthRefresh: true,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ returnTo: params?.returnTo }),
  });

  const payload = (await response.json()) as ApiOk<{ provider: OAuthProvider; authorizationUrl: string | null }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Google sign-in start failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }
  return payload.data;
}

export async function createFacebookSignInIntent(params?: { returnTo?: string }): Promise<{ provider: OAuthProvider; authorizationUrl: string | null }> {
  const response = await fetchWithSession(`${API_BASE_URL}/auth/providers/facebook/signin`, {
    method: "POST",
    skipAuthRefresh: true,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ returnTo: params?.returnTo }),
  });

  const payload = (await response.json()) as ApiOk<{ provider: OAuthProvider; authorizationUrl: string | null }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Facebook sign-in start failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }
  return payload.data;
}

export async function exchangeOAuthCode(params: { code: string }): Promise<AuthPayload> {
  const response = await fetchWithSession(`${API_BASE_URL}/auth/oauth/exchange`, {
    method: "POST",
    skipAuthRefresh: true,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });

  const payload = (await response.json()) as ApiOk<AuthPayload> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "OAuth exchange failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }
  return payload.data;
}

export async function completeProfile(params: { role: "buyer" | "seller" }): Promise<{ user: AuthUser }> {
  const response = await fetchWithSession(`${API_BASE_URL}/auth/complete-profile`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ role: params.role }),
  });

  const payload = (await response.json()) as ApiOk<{ user: AuthUser }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Profile completion failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data;
}

export async function listPendingAdminAuctions(): Promise<AdminPendingAuction[]> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/pending`, {
    headers: {
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });

  const payload = (await response.json()) as ApiOk<{ items: AdminPendingAuction[] }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Failed to load pending auctions";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data.items;
}

export async function approvePendingAuction(params: { id: string }): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/${params.id}/approve`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
  });
  const payload = (await response.json()) as ApiOk<unknown> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Approve failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }
}

export async function rejectPendingAuction(params: { id: string; reason: string }): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/auctions/${params.id}/reject`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ reason: params.reason }),
  });
  const payload = (await response.json()) as ApiOk<unknown> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Reject failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }
}

export async function listAdminUsers(params: {
  accessToken: string;
  page?: number;
  limit?: number;
  role?: "buyer" | "seller" | "admin";
  search?: string;
  suspended?: boolean;
}): Promise<AdminUsersResponse> {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.limit) query.set("limit", String(params.limit));
  if (params.role) query.set("role", params.role);
  if (params.search) query.set("search", params.search);
  if (typeof params.suspended === "boolean") query.set("suspended", params.suspended ? "true" : "false");
  const suffix = query.toString() ? `?${query.toString()}` : "";

  const response = await fetchWithSession(`${API_BASE_URL}/admin/users${suffix}`, {
    headers: {
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });

  const payload = (await response.json()) as ApiOk<AdminUsersResponse> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Failed to load users";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data;
}

export async function updateAdminUserRoles(params: { id: string; roles: Array<"buyer" | "seller" | "admin">; accessToken: string }): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/users/${params.id}/roles`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ roles: params.roles }),
  });

  const payload = (await response.json()) as ApiOk<unknown> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Failed to update roles";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }
}

export async function getAdminFinanceOverview(params: { accessToken: string }): Promise<AdminFinanceOverview> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/finance/overview`, {
    headers: {
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });

  const payload = (await response.json()) as ApiOk<AdminFinanceOverview> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Failed to load finance overview";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data;
}

export async function getAdminAnalyticsOverview(params: { accessToken: string }): Promise<AdminAnalyticsOverview> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/analytics/overview`, {
    headers: {
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });

  const payload = (await response.json()) as ApiOk<AdminAnalyticsOverview> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Failed to load analytics overview";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data;
}

export async function unlinkProvider(params: { provider: OAuthProvider; accessToken: string }): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/auth/providers/${params.provider}/unlink`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
  });

  const payload = (await response.json()) as ApiOk<null> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Provider unlink failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }
}

export async function placeBid(params: { auctionId: string; amount: number; maxAmount?: number; accessToken: string }): Promise<PlaceBidResponse> {
  const response = await fetchWithSession(`${API_BASE_URL}/auctions/${params.auctionId}/bids`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ amount: params.amount, ...(params.maxAmount ? { maxAmount: params.maxAmount } : {}) }),
  });

  const payload = (await response.json()) as ApiOk<PlaceBidResponse> | ApiError;

  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Request failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data;
}

export async function createAuction(params: { input: CreateAuctionInput; accessToken: string }): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/auctions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params.input),
  });

  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Create auction failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data.auction;
}

export async function updateAuction(params: { id: string; input: UpdateAuctionInput; accessToken: string }): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/auctions/${params.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params.input),
  });

  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Update auction failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data.auction;
}

export async function deleteAuction(params: { id: string; accessToken: string }): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/auctions/${params.id}`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (response.status === 204) {
    return;
  }

  const payload = (await response.json()) as ApiOk<null> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Delete failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }
}

export async function submitAuctionDraft(params: { id: string; accessToken: string }): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/auctions/${params.id}/submit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
  });

  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Submit failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data.auction;
}

export async function relistAuction(params: { id: string; input?: RelistAuctionInput; accessToken: string }): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/auctions/${params.id}/relist`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params.input ?? {}),
  });

  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Relist failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data.auction;
}

export async function decideReserve(params: { id: string; decision: "accept" | "relist" | "cancel"; reason?: string; accessToken: string }): Promise<Auction> {
  const response = await fetchWithSession(`${API_BASE_URL}/auctions/${params.id}/reserve-decision`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ decision: params.decision, reason: params.reason }),
  });

  const payload = (await response.json()) as ApiOk<{ auction: Auction }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Action failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data.auction;
}

export async function uploadListingImages(params: { files: File[]; accessToken: string }): Promise<string[]> {
  const formData = new FormData();
  params.files.forEach((file) => formData.append("images", file));

  const response = await fetchWithSession(`${API_BASE_URL}/uploads/images`, {
    method: "POST",
    body: formData,
  });

  const payload = (await response.json()) as ApiOk<{ urls: string[] }> | ApiError;
  if (!response.ok || payload.status === "error") {
    const errorMessage = payload.status === "error" ? payload.message : payload.message ?? "Image upload failed";
    const errorData = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(errorMessage, response.status, errorData);
  }

  return payload.data.urls;
}

type AuctionQueryParams = {
  page?: number;
  limit?: number;
  status?: string;
  category?: string;
  sellerId?: string;
  priceMin?: number;
  priceMax?: number;
  location?: string;
  endingSoon?: boolean;
  newlyListed?: boolean;
};

const AUCTION_CACHE_TTL = 15 * 1000;
const auctionCache =
  (globalThis as unknown as { __auctionCache?: Map<string, { expiresAt: number; data: PaginatedResponse<Auction> }> }).__auctionCache ??
  new Map<string, { expiresAt: number; data: PaginatedResponse<Auction> }>();
(globalThis as unknown as { __auctionCache?: typeof auctionCache }).__auctionCache = auctionCache;

function buildAuctionCacheKey(params?: AuctionQueryParams): string {
  if (!params) return "default";
  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [key, String(value)]);
  entries.sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(entries);
}

export async function getAuctions(params?: AuctionQueryParams): Promise<PaginatedResponse<Auction>> {
  const cacheKey = buildAuctionCacheKey(params);
  const now = Date.now();
  const existing = auctionCache.get(cacheKey);
  if (existing && existing.expiresAt > now) {
    return existing.data;
  }

  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.status) query.set("status", params.status);
  if (params?.category) query.set("category", params.category);
  if (params?.sellerId) query.set("sellerId", params.sellerId);
  if (params?.priceMin !== undefined) query.set("priceMin", String(params.priceMin));
  if (params?.priceMax !== undefined) query.set("priceMax", String(params.priceMax));
  if (params?.location) query.set("location", params.location);
  if (params?.endingSoon) query.set("endingSoon", "true");
  if (params?.newlyListed) query.set("newlyListed", "true");

  const suffix = query.size ? `?${query.toString()}` : "";
  let data: PaginatedResponse<Auction>;
  try {
    data = await apiGet<PaginatedResponse<Auction>>(`/auctions${suffix}`, {
      next: { revalidate: 30 },
    });
  } catch (error) {
    if (error instanceof ApiRequestError && error.statusCode === 429) {
      const fallback = auctionCache.get(cacheKey);
      if (fallback) {
        return fallback.data;
      }
    }
    throw error;
  }

  auctionCache.set(cacheKey, {
    expiresAt: now + AUCTION_CACHE_TTL,
    data,
  });

  if (auctionCache.size > 120) {
    const oldestKey = auctionCache.keys().next().value;
    if (oldestKey) auctionCache.delete(oldestKey);
  }

  return data;
}

export async function getAuctionById(id: string): Promise<Auction> {
  const data = await apiGet<{ auction: Auction }>(`/auctions/${id}`, {
    cache: "no-store",
  });
  return data.auction;
}

export async function getAuctionBids(id: string, params?: { page?: number; limit?: number }): Promise<PaginatedResponse<Bid>> {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));

  const suffix = query.size ? `?${query.toString()}` : "";
  return apiGet<PaginatedResponse<Bid>>(`/auctions/${id}/bids${suffix}`, {
    cache: "no-store",
  });
}
