import { API_BASE_URL, ApiError, ApiOk, ApiRequestError, fetchWithSession } from "./api";

export interface BuyerAuctionWithStats {
  id: string;
  title: string;
  category: string;
  currentPrice: number;
  reservePrice: number | null;
  buyItNowPrice: number | null;
  minBidIncrement: number | null;
  status: string | null;
  endTime: string | null;
  startTime: string | null;
  images: string[];
  seller?: { id: string; name: string | null };
  bidCount: number;
}

export interface BuyerActiveBid {
  auction: BuyerAuctionWithStats;
  amount: number;
  isWinning: boolean;
  placedAt: string | null;
}

export interface BuyerPurchaseRecord {
  id: string;
  type: string;
  amount: number;
  status: string | null;
  createdAt: string | null;
  auction: {
    id: string;
    title: string;
  } | null;
}

export interface BuyerDashboardResponse {
  activeBids: BuyerActiveBid[];
  watchlist: BuyerAuctionWithStats[];
  wonAuctions: BuyerAuctionWithStats[];
  recentPurchases: BuyerPurchaseRecord[];
}

async function parseBuyerResponse<T>(response: Response, fallback: string): Promise<T> {
  const payload = (await response.json()) as ApiOk<T> | ApiError;
  if (!response.ok || payload.status === "error") {
    const message = payload.status === "error" ? payload.message : fallback;
    const data = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(message ?? fallback, response.status, data);
  }
  return payload.data;
}

export async function fetchBuyerDashboard(): Promise<BuyerDashboardResponse> {
  const response = await fetchWithSession(`${API_BASE_URL}/buyer/dashboard`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseBuyerResponse(response, "Failed to load buyer dashboard");
}
