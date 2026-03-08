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
};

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
    throw new Error("message" in payload ? payload.message : "Request failed");
  }

  return payload.data;
}

export async function getAuctions(params?: {
  page?: number;
  limit?: number;
  status?: string;
  category?: string;
}): Promise<PaginatedResponse<Auction>> {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.status) query.set("status", params.status);
  if (params?.category) query.set("category", params.category);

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
