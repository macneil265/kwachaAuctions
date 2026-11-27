export type AuctionStatus =
  | "draft"
  | "pending_review"
  | "rejected"
  | "scheduled"
  | "active"
  | "ended"
  | "reserve_not_met"
  | "awaiting_payment"
  | "escrow_held"
  | "arranging_handover"
  | "completed"
  | "cancelled";

export interface SellerSummary {
  id: string;
  name: string | null;
  email?: string | null;
}

export interface Auction {
  id: string;
  sellerId: string;
  title: string;
  description: string;
  category: string;
  images: string[];
  startingPrice: number;
  currentPrice: number;
  reservePrice: number | null;
  buyItNowPrice: number | null;
  minBidIncrement: number | null;
  status: AuctionStatus | null;
  bidCount?: number;
  finalPrice?: number;
  hasWinner?: boolean;
  startTime: string | null;
  endTime: string;
  createdAt: string | null;
  updatedAt: string | null;
  seller?: SellerSummary;
  adminFlagged?: boolean;
  adminFlagReason?: string | null;
  adminFlaggedAt?: string | null;
  freezeBidding?: boolean;
  location?: string | null;
  reserveMet?: boolean;
  metadata?: Record<string, unknown>;
  systemAuction?: boolean;
}

export interface Bid {
  id: string;
  auctionId: string;
  bidderAlias: string;
  amount: number;
  isProxyBid: boolean;
  maxProxyAmount: number | null;
  isWinningBid: boolean;
  placedAt: string | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
