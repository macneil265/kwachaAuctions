import { API_BASE_URL, ApiError, ApiOk, ApiRequestError, fetchWithSession } from "./api";

export interface SellerOverviewTimelinePoint {
  label: string;
  value: number;
}

export interface SellerOverview {
  totalListings: number;
  activeListings: number;
  pendingApprovals: number;
  earningsThisMonth: number;
  earningsTimeline: SellerOverviewTimelinePoint[];
  pendingEscrowCount: number;
  pendingEscrowAmount: number;
}

export interface SellerFinanceTransaction {
  id: string;
  type: string;
  status: string | null;
  grossAmount: number;
  commissionRate: number | null;
  commission_amount: number | null;
  netAmount: number;
  auctionId: string | null;
  createdAt: string | null;
}

export interface SellerFinanceEscrowRecord {
  id: string;
  auction_id: string;
  held_amount: number;
  status: string | null;
  created_at: string;
  released_at: string | null;
}

export interface SellerPayoutRequest {
  id: string;
  amount: number;
  method: string;
  destination: string;
  status: string;
  transaction_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface SellerFinance {
  transactions: SellerFinanceTransaction[];
  escrowRecords: SellerFinanceEscrowRecord[];
  availableBalance: number;
  payoutRequests: SellerPayoutRequest[];
}

export interface SellerHandoverBuyer {
  id: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface SellerHandoverEscrowRecord {
  id: string;
  status: string | null;
  heldAmount: number;
  handoverDeadline: string | null;
  releasedAt: string | null;
  confirmedAt: string | null;
  notes: string | null;
}

export interface SellerHandoverItem {
  transactionId: string;
  auctionId: string | null;
  auctionTitle: string | null;
  status: string | null;
  createdAt: string | null;
  buyer: SellerHandoverBuyer | null;
  escrow: SellerHandoverEscrowRecord;
}

export interface SellerHandoversResponse {
  handovers: SellerHandoverItem[];
}

export interface NotificationPrefs {
  email?: boolean;
  sms?: boolean;
  push?: boolean;
  inApp?: boolean;
}

export interface SellerProfile {
  location: string | null;
  idDocumentUrl: string | null;
  bankName: string | null;
  bankAccount: string | null;
  mobileMoney: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface SellerProfileUser {
  name: string | null;
  email: string;
  phone: string | null;
  notificationPrefs: NotificationPrefs;
}

export interface SellerProfileResponse {
  profile: SellerProfile | null;
  user: SellerProfileUser | null;
}

export interface SellerSubscription {
  id: string;
  user_id: string;
  plan: "free" | "pro" | "business" | null;
  status: string | null;
  price_per_cycle: number | null;
  current_period_start: string | null;
  current_period_end: string | null;
  paychangu_subscription_id: string | null;
  features: Record<string, unknown> | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface SellerProfileUpdatePayload {
  name?: string;
  phone?: string;
  notificationPrefs?: NotificationPrefs;
  location?: string;
  idDocumentUrl?: string;
  bankName?: string;
  bankAccount?: string;
  mobileMoney?: string;
}

export interface SellerPayoutRequestInput {
  amount?: number;
  method: "mobile_money" | "bank";
  destination: string;
}

export interface SellerPayoutRequestResponse {
  request: SellerPayoutRequest;
}

export interface SellerPasswordChangePayload {
  currentPassword: string;
  newPassword: string;
}

export interface SellerCancelAuctionPayload {
  auctionId: string;
  reason?: string | null;
}

async function parseSellerResponse<T>(response: Response, fallback: string): Promise<T> {
  let payload: ApiOk<T> | ApiError;
  try {
    payload = (await response.json()) as ApiOk<T> | ApiError;
  } catch (err) {
    throw new ApiRequestError("Invalid response from server", response.status);
  }

  if (!response.ok || payload.status === "error") {
    const message = payload.status === "error" ? payload.message : fallback;
    const data = payload.status === "error" ? payload.data : undefined;
    throw new ApiRequestError(message ?? fallback, response.status, data);
  }

  return payload.data;
}

export async function fetchSellerOverview(): Promise<SellerOverview> {
  const response = await fetchWithSession(`${API_BASE_URL}/seller/overview`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseSellerResponse(response, "Failed to load overview");
}

export async function fetchSellerFinance(): Promise<SellerFinance> {
  const response = await fetchWithSession(`${API_BASE_URL}/seller/finance`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseSellerResponse(response, "Failed to load finance data");
}

export async function requestSellerPayout(input: SellerPayoutRequestInput): Promise<SellerPayoutRequestResponse> {
  const response = await fetchWithSession(`${API_BASE_URL}/seller/payouts/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseSellerResponse(response, "Unable to request payout");
}

export async function cancelSellerAuction(payload: SellerCancelAuctionPayload): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/seller/auctions/${payload.auctionId}/cancel`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload.reason ? { reason: payload.reason } : {}),
  });
  await parseSellerResponse<unknown>(response, "Unable to cancel auction");
}

export async function fetchSellerProfile(): Promise<SellerProfileResponse> {
  const response = await fetchWithSession(`${API_BASE_URL}/seller/profile`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseSellerResponse(response, "Failed to load seller profile");
}

export async function changeSellerPassword(payload: SellerPasswordChangePayload): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/seller/profile/password`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  await parseSellerResponse<unknown>(response, "Unable to change password");
}

export async function updateSellerProfile(payload: SellerProfileUpdatePayload): Promise<SellerProfileResponse> {
  const response = await fetchWithSession(`${API_BASE_URL}/seller/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseSellerResponse(response, "Unable to update seller profile");
}

export async function fetchSellerSubscription(): Promise<SellerSubscription> {
  const response = await fetchWithSession(`${API_BASE_URL}/seller/subscriptions`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  return parseSellerResponse(response, "Failed to load subscription data");
}

export async function fetchSellerHandovers(): Promise<SellerHandoverItem[]> {
  const response = await fetchWithSession(`${API_BASE_URL}/seller/handovers`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  const data = await parseSellerResponse<SellerHandoversResponse>(response, "Failed to load handovers");
  return data.handovers;
}

export async function markSellerHandoverReady(transactionId: string, note?: string): Promise<void> {
  const response = await fetchWithSession(`${API_BASE_URL}/seller/handovers/${transactionId}/ready`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(note ? { note } : {}),
  });
  await parseSellerResponse<{ escrow: { id: string; notes: string | null } }>(response, "Unable to update handover status");
}
