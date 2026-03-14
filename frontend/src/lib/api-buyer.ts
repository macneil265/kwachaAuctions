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

export interface BuyerEscrowInfo {
  id: string;
  status: string | null;
  heldAmount: number;
  handoverDeadline: string | null;
  confirmedAt: string | null;
  releasedAt: string | null;
  notes?: string | null;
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
    seller: {
      id: string;
      name: string | null;
      email?: string | null;
      phone?: string | null;
    } | null;
  } | null;
  grossAmount: number;
  commissionAmount: number | null;
  netAmount: number;
  escrow: BuyerEscrowInfo | null;
}

export interface BuyerPaymentSession {
  checkoutUrl: string;
  transactionId: string;
  escrowId: string | null;
}

export interface BuyerDashboardResponse {
  activeBids: BuyerActiveBid[];
  watchlist: BuyerAuctionWithStats[];
  wonAuctions: BuyerAuctionWithStats[];
  recentPurchases: BuyerPurchaseRecord[];
}

export interface TransactionMessage {
  id: string;
  content: string | null;
  senderId: string;
  recipientId: string | null;
  createdAt: string | null;
  isSystemMessage: boolean | null;
}

export interface BuyerDisputePayload {
  reason: string;
  description?: string;
  evidence?: string[];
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

export async function initiateBuyerPayment(auctionId: string, returnUrl?: string): Promise<BuyerPaymentSession> {
  const response = await fetchWithSession(`${API_BASE_URL}/buyer/auctions/${auctionId}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(returnUrl ? { returnUrl } : {}),
  });
  return parseBuyerResponse<BuyerPaymentSession>(response, "Unable to start payment");
}

export async function confirmBuyerEscrowReceipt(escrowId: string): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/buyer/escrow/${escrowId}/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  await parseBuyerResponse<{ escrow: BuyerEscrowInfo }>(response, "Unable to confirm receipt");
}

export async function fetchTransactionMessages(transactionId: string): Promise<TransactionMessage[]> {
  const response = await fetchWithSession(`${API_BASE_URL}/buyer/transactions/${transactionId}/messages`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  const data = await parseBuyerResponse<{ messages: TransactionMessage[] }>(response, "Unable to load messages");
  return data.messages;
}

export async function sendTransactionMessage(transactionId: string, content: string): Promise<TransactionMessage> {
  const response = await fetchWithSession(`${API_BASE_URL}/buyer/transactions/${transactionId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  const data = await parseBuyerResponse<{ message: TransactionMessage }>(response, "Unable to send message");
  return data.message;
}

export async function openBuyerDispute(transactionId: string, payload: BuyerDisputePayload): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/buyer/transactions/${transactionId}/dispute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  await parseBuyerResponse<{ dispute: unknown }>(response, "Unable to open dispute");
}
