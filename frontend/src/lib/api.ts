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

async function apiGet<T>(path: string, init?: NextRequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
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

export interface PlaceBidResponse {
  bid: Bid;
  auction: Auction;
  autoBid?: Bid;
  antiSniping?: {
    extendedBySeconds?: number;
  };
}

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
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export async function loginUser(params: { email: string; password: string }): Promise<AuthPayload> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: "POST",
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
  const response = await fetch(`${API_BASE_URL}/auth/register`, {
    method: "POST",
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

export async function logoutUser(params: { refreshToken: string }): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/auth/logout`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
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
  const response = await fetch(`${API_BASE_URL}/auth/providers/${params.provider}/link`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.accessToken}`,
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
  const response = await fetch(`${API_BASE_URL}/auth/providers/google/signin`, {
    method: "POST",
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
  const response = await fetch(`${API_BASE_URL}/auth/providers/facebook/signin`, {
    method: "POST",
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
  const response = await fetch(`${API_BASE_URL}/auth/oauth/exchange`, {
    method: "POST",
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

export async function unlinkProvider(params: { provider: OAuthProvider; accessToken: string }): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/auth/providers/${params.provider}/unlink`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.accessToken}`,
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
  const response = await fetch(`${API_BASE_URL}/auctions/${params.auctionId}/bids`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.accessToken}`,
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
  const response = await fetch(`${API_BASE_URL}/auctions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.accessToken}`,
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

  const response = await fetch(`${API_BASE_URL}/uploads/images`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
    },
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
