import type { Auction, Bid, PaginatedResponse } from "@/types/auction";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";
type NextRequestInit = RequestInit & { next?: { revalidate?: number } };

type ApiOk<T> = {
  status: "ok";
  data: T;
  message?: string;
};

type ApiError = {
  status: "error";
  message: string;
  data?: unknown;
};

type ApiFetchInit = RequestInit & {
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

async function fetchWithSession(input: string, init?: ApiFetchInit): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers ?? {});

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

  const payload = (await response.json()) as ApiOk<T> | ApiError;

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

export async function createProviderLinkIntent(params: { provider: OAuthProvider; accessToken: string }): Promise<{ provider: OAuthProvider; authorizationUrl: string | null }> {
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

export async function listPendingAdminAuctions(params: { accessToken: string }): Promise<AdminPendingAuction[]> {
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

export async function approvePendingAuction(params: { id: string; accessToken: string }): Promise<void> {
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

export async function rejectPendingAuction(params: { id: string; reason: string; accessToken: string }): Promise<void> {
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

export async function listAdminUsers(params: { accessToken: string; page?: number; limit?: number; role?: "buyer" | "seller" | "admin"; search?: string }): Promise<AdminUsersResponse> {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.limit) query.set("limit", String(params.limit));
  if (params.role) query.set("role", params.role);
  if (params.search) query.set("search", params.search);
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

export async function placeBid(params: { auctionId: string; amount: number; accessToken: string }): Promise<PlaceBidResponse> {
  const response = await fetchWithSession(`${API_BASE_URL}/auctions/${params.auctionId}/bids`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ amount: params.amount }),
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

export async function getAuctions(params?: {
  page?: number;
  limit?: number;
  status?: string;
  category?: string;
  sellerId?: string;
}): Promise<PaginatedResponse<Auction>> {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.status) query.set("status", params.status);
  if (params?.category) query.set("category", params.category);
  if (params?.sellerId) query.set("sellerId", params.sellerId);

  const suffix = query.size ? `?${query.toString()}` : "";
  return apiGet<PaginatedResponse<Auction>>(`/auctions${suffix}`, {
    next: { revalidate: 30 },
  });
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
