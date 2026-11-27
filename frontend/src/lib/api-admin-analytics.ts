import { API_BASE_URL, ApiError, ApiOk, ApiRequestError, fetchWithSession } from "./api";

export interface AdminAnalyticsAuctionRow {
  date: string;
  auctionsCreated: number;
  auctionsCompleted: number;
  bids: number;
  revenue: number;
}

export interface AdminAnalyticsFunnelEntry {
  label: string;
  count: number;
}

export interface AdminAnalyticsAuctionPerformance {
  timeSeries: AdminAnalyticsAuctionRow[];
  funnel: AdminAnalyticsFunnelEntry[];
}

export interface AdminAnalyticsCategoryRow {
  category: string;
  auctions: number;
  revenue: number;
  bids: number;
  disputes: number;
}

export interface AdminAnalyticsCategoriesResponse {
  categories: AdminAnalyticsCategoryRow[];
}

export interface AdminAnalyticsUserGrowthRow {
  date: string;
  buyers: number;
  sellers: number;
}

export interface AdminAnalyticsUserGrowthResponse {
  growth: AdminAnalyticsUserGrowthRow[];
}

export interface AdminAnalyticsTopSeller {
  userId: string;
  name: string;
  revenue: number;
  transactions: number;
}

export interface AdminAnalyticsTopBuyer {
  userId: string;
  name: string;
  bids: number;
}

export interface AdminAnalyticsLeaderboardsResponse {
  topSellers: AdminAnalyticsTopSeller[];
  topBuyers: AdminAnalyticsTopBuyer[];
}

export interface AdminAnalyticsReserveDecisionStats {
  total: number;
  autoAccepted: number;
  autoCancelled: number;
}

export async function getAdminAnalyticsReserveDecisions(): Promise<AdminAnalyticsReserveDecisionStats> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/analytics/reserve-decisions`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseAnalyticsResponse(response, "Failed to load reserve decision stats");
}

async function parseAnalyticsResponse<T>(response: Response, fallback: string): Promise<T> {
  const payload = (await response.json()) as ApiOk<T> | ApiError;
  if (!response.ok || payload.status === "error") {
    const message = payload.status === "error" ? payload.message : fallback;
    const data = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(message ?? fallback, response.status, data);
  }
  return payload.data;
}

export async function getAdminAnalyticsAuctions(): Promise<AdminAnalyticsAuctionPerformance> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/analytics/auctions`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseAnalyticsResponse(response, "Failed to load auction performance");
}

export async function getAdminAnalyticsCategories(): Promise<AdminAnalyticsCategoriesResponse> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/analytics/categories`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseAnalyticsResponse(response, "Failed to load category performance");
}

export async function getAdminAnalyticsUsers(): Promise<AdminAnalyticsUserGrowthResponse> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/analytics/users`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseAnalyticsResponse(response, "Failed to load user growth");
}

export async function getAdminAnalyticsLeaderboards(): Promise<AdminAnalyticsLeaderboardsResponse> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/analytics/leaderboards`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseAnalyticsResponse(response, "Failed to load leaderboards");
}

export const ADMIN_ANALYTICS_CSV_BASE = `${API_BASE_URL}/admin/analytics`;
