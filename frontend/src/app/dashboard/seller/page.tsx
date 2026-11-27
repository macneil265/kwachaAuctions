"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ApiRequestError,
  createAuction,
  decideReserve,
  deleteAuction,
  getAuctions,
  relistAuction,
  submitAuctionDraft,
  type CreateAuctionInput,
  type UpdateAuctionInput,
  updateAuction,
  uploadListingImages,
} from "@/lib/api";
import { getStoredUser, hasStoredSession } from "@/lib/auth-storage";
import { formatCurrency, formatDate } from "@/lib/format";
import type { Auction, AuctionStatus } from "@/types/auction";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import {
  cancelSellerAuction,
  changeSellerPassword,
  fetchSellerFinance,
  fetchSellerOverview,
  fetchSellerProfile,
  fetchSellerSubscription,
  requestSellerPayout,
  updateSellerProfile,
  type NotificationPrefs,
  type SellerFinance,
  type SellerOverview,
  type SellerPayoutRequestInput,
  type SellerProfile,
  type SellerProfileUpdatePayload,
  type SellerSubscription,
} from "@/lib/api-seller";
import {
  FALLBACK_SUBSCRIPTION_PLAN_DEFINITIONS,
  fetchPublicSubscriptionPlans,
  type SubscriptionPlanDefinition,
} from "@/lib/api-subscriptions";
import "./seller-dashboard.css";

type ListingStatusFilter = "all" | AuctionStatus;

const CATEGORY_OPTIONS: Array<{ value: CreateAuctionInput["category"]; label: string }> = [
  { value: "general", label: "General" },
  { value: "vehicles", label: "Vehicles" },
  { value: "physical_goods", label: "Physical Goods" },
  { value: "digital_assets", label: "Digital Assets" },
  { value: "real_estate", label: "Real Estate" },
  { value: "art_collectibles", label: "Art & Collectibles" },
];

const STATUS_DISPLAY_LABEL: Record<AuctionStatus, string> = {
  draft: "Draft",
  pending_review: "Pending review",
  rejected: "Rejected",
  scheduled: "Scheduled",
  active: "Active",
  ended: "Ended",
  reserve_not_met: "Reserve not met",
  awaiting_payment: "Awaiting payment",
  escrow_held: "Escrow held",
  arranging_handover: "Arranging handover",
  completed: "Completed",
  cancelled: "Cancelled",
};

const STATUS_CHIP_ORDER: ListingStatusFilter[] = [
  "all",
  "pending_review",
  "active",
  "awaiting_payment",
  "reserve_not_met",
  "escrow_held",
  "arranging_handover",
  "completed",
  "ended",
  "rejected",
];

const STATUS_SELECT_OPTIONS: Array<{ value: ListingStatusFilter; label: string }> = [
  { value: "all", label: "All statuses" },
  ...Object.keys(STATUS_DISPLAY_LABEL).map((key) => ({ value: key as AuctionStatus, label: STATUS_DISPLAY_LABEL[key as AuctionStatus] })),
];

const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  email: true,
  sms: true,
  push: true,
  inApp: true,
};

type SellerProfileForm = {
  name: string;
  phone: string;
  location: string;
  bankName: string;
  bankAccount: string;
  mobileMoney: string;
  idDocumentUrl: string;
};

const INITIAL_PROFILE_FORM: SellerProfileForm = {
  name: "",
  phone: "",
  location: "",
  bankName: "",
  bankAccount: "",
  mobileMoney: "",
  idDocumentUrl: "",
};

function mergeNotificationPrefs(input?: NotificationPrefs): NotificationPrefs {
  return {
    email: input?.email ?? DEFAULT_NOTIFICATION_PREFS.email,
    sms: input?.sms ?? DEFAULT_NOTIFICATION_PREFS.sms,
    push: input?.push ?? DEFAULT_NOTIFICATION_PREFS.push,
    inApp: input?.inApp ?? DEFAULT_NOTIFICATION_PREFS.inApp,
  };
}

function normalizeStringInput(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function toIsoFromLocal(localDateTime: string): string | null {
  if (!localDateTime) return null;
  const date = new Date(localDateTime);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function toPositiveInt(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.floor(n);
}

const SELLER_SIDEBAR_LINKS = [
  { id: "overview", label: "Overview", meta: "Snapshot & alerts" },
  { id: "listings", label: "Listings", meta: "Manage auctions" },
  { id: "finance", label: "Finance", meta: "Transactions & payouts" },
  { id: "post-purchase", label: "Post-purchase", meta: "Escrow & handover" },
  { id: "profile", label: "Profile", meta: "Identity & verification" },
];

const WIZARD_STEPS = ["Category", "Details", "Photos", "Pricing", "Payment"] as const;
type WizardAction = "draft" | "review";

function toDateTimeLocal(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const iso = date.toISOString();
  return iso.slice(0, 16);
}

type BadgeTone = "success" | "warning" | "muted";

const TRANSACTION_TYPE_LABELS: Record<string, string> = {
  listing_fee: "Listing fee",
  winning_bid_payment: "Winning bid",
  commission: "Commission",
  seller_payout: "Seller payout",
  subscription: "Subscription",
  refund: "Refund",
};

const TRANSACTION_STATUS_META: Record<string, { label: string; tone: BadgeTone }> = {
  completed: { label: "Completed", tone: "success" },
  pending: { label: "Pending", tone: "warning" },
  failed: { label: "Failed", tone: "muted" },
};

const ESCROW_STATUS_META: Record<string, { label: string; tone: BadgeTone }> = {
  held: { label: "Held", tone: "warning" },
  released: { label: "Released", tone: "success" },
  disputed: { label: "Disputed", tone: "muted" },
};

function formatTransactionTypeLabel(type?: string | null): string {
  if (!type) return "Unknown";
  return TRANSACTION_TYPE_LABELS[type] ?? type.replace(/_/g, " ");
}

function getTransactionStatusMeta(status?: string | null) {
  if (!status) {
    return { label: "Unknown", tone: "muted" as BadgeTone };
  }
  return TRANSACTION_STATUS_META[status] ?? { label: status, tone: "muted" };
}

function getEscrowStatusMeta(status?: string | null) {
  if (!status) {
    return { label: "Unknown", tone: "muted" as BadgeTone };
  }
  return ESCROW_STATUS_META[status] ?? { label: status, tone: "muted" };
}

function formatSubscriptionStatus(status?: string | null): string {
  if (!status) return "Active";
  return status
    .split(/_|\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatShortId(value?: string | null): string {
  if (!value) return "-";
  return value.slice(-6).toUpperCase();
}

function getStatusLabel(value: ListingStatusFilter): string {
  if (value === "all") return "All listings";
  return STATUS_DISPLAY_LABEL[value as AuctionStatus] ?? value;
}

const PAYOUT_METHOD_LABELS: Record<"mobile_money" | "bank", string> = {
  mobile_money: "Mobile money",
  bank: "Bank transfer",
};

function formatCommissionRate(value?: number | string | null): string {
  if (value === null || value === undefined) return "-";
  const rate = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(rate)) return "-";
  return `${rate.toFixed(2)}%`;
}

function calculateTotalFees(gross: number, net: number) {
  const fees = gross - net;
  return fees > 0 ? fees : 0;
}

function parsePayoutAmount(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value.replace(/,/g, ""));
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return Math.floor(parsed);
}

export default function SellerDashboardPage() {
  const user = useMemo(() => getStoredUser(), []);
  const [sidebarHydrated, setSidebarHydrated] = useState(false);
  const sidebarDisplayName = useMemo(() => {
    if (!sidebarHydrated) return "Kwacha seller";
    return user?.name ?? "Kwacha seller";
  }, [user?.name, sidebarHydrated]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasMounted, setHasMounted] = useState(false);
  const [listings, setListings] = useState<Auction[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ListingStatusFilter>("all");
  const [sorting, setSorting] = useState<SortingState>([]);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<CreateAuctionInput["category"]>("general");
  const [startingPrice, setStartingPrice] = useState("");
  const [reservePrice, setReservePrice] = useState("");
  const [buyItNowPrice, setBuyItNowPrice] = useState("");
  const [minBidIncrement, setMinBidIncrement] = useState("500");
  const [endTime, setEndTime] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [wizardError, setWizardError] = useState("");
  const [wizardSuccess, setWizardSuccess] = useState("");
  const [wizardActionLoading, setWizardActionLoading] = useState<WizardAction | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [mutatingAuctionId, setMutatingAuctionId] = useState<string | null>(null);
  const [finance, setFinance] = useState<SellerFinance | null>(null);
  const [financeLoading, setFinanceLoading] = useState(false);
  const [financeError, setFinanceError] = useState<string | null>(null);
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState<"mobile_money" | "bank">("mobile_money");
  const [payoutDestination, setPayoutDestination] = useState("");
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [payoutSuccess, setPayoutSuccess] = useState<string | null>(null);

  const [profile, setProfile] = useState<SellerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaveSuccess, setProfileSaveSuccess] = useState<string | null>(null);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [profileForm, setProfileForm] = useState<SellerProfileForm>(INITIAL_PROFILE_FORM);
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const [idUploadLoading, setIdUploadLoading] = useState(false);
  const [idUploadError, setIdUploadError] = useState<string | null>(null);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<SellerSubscription | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState(true);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);
  const [planCatalog, setPlanCatalog] = useState<SubscriptionPlanDefinition[]>(FALLBACK_SUBSCRIPTION_PLAN_DEFINITIONS);
  const [planCatalogLoading, setPlanCatalogLoading] = useState(true);
  const [planCatalogError, setPlanCatalogError] = useState<string | null>(null);

  const roles = user?.roles ?? [];
  const canManageListings = roles.includes("seller") || roles.includes("admin");
  const activeSubscriptionPlan = useMemo(() => {
    const activeCode = (subscription?.plan ?? "free") as SubscriptionPlanDefinition["code"];
    const activePlan = planCatalog.find((plan) => plan.code === activeCode);
    return activePlan ?? planCatalog[0] ?? FALLBACK_SUBSCRIPTION_PLAN_DEFINITIONS[0];
  }, [planCatalog, subscription?.plan]);

  const loadListings = useCallback(async () => {
    if (!user?.id) {
      setError("Sign in to access your dashboard.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError("");
      const response = await getAuctions({
        page: 1,
        limit: 100,
        sellerId: user.id,
      });
      setListings(response.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load listings.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  useEffect(() => {
    setSidebarHydrated(true);
  }, []);

  const loadFinance = useCallback(async () => {
    if (!user?.id) {
      setFinance(null);
      setFinanceError("Sign in to view finance history.");
      return;
    }

    try {
      setFinanceLoading(true);
      setFinanceError(null);
      const data = await fetchSellerFinance();
      setFinance(data);
    } catch (err) {
      setFinance(null);
      setFinanceError(err instanceof Error ? err.message : "Unable to load finance data.");
    } finally {
      setFinanceLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const loadProfile = useCallback(async () => {
    if (!user?.id) {
      setProfile(null);
      setProfileForm(INITIAL_PROFILE_FORM);
      setNotificationPrefs(DEFAULT_NOTIFICATION_PREFS);
      setProfileLoading(false);
      return;
    }

    try {
      setProfileLoading(true);
      setProfileError(null);
      const data = await fetchSellerProfile();
      setProfile(data.profile);
      setProfileForm({
        name: data.user?.name ?? "",
        phone: data.user?.phone ?? "",
        location: data.profile?.location ?? "",
        bankName: data.profile?.bankName ?? "",
        bankAccount: data.profile?.bankAccount ?? "",
        mobileMoney: data.profile?.mobileMoney ?? "",
        idDocumentUrl: data.profile?.idDocumentUrl ?? "",
      });
      setNotificationPrefs(mergeNotificationPrefs(data.user?.notificationPrefs));
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Unable to load profile.");
    } finally {
      setProfileLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const loadSubscription = useCallback(async () => {
    if (!user?.id) {
      setSubscription(null);
      setSubscriptionError("Sign in to view subscription status.");
      setSubscriptionLoading(false);
      return;
    }

    try {
      setSubscriptionLoading(true);
      setSubscriptionError(null);
      const data = await fetchSellerSubscription();
      setSubscription(data);
    } catch (err) {
      setSubscription(null);
      setSubscriptionError(err instanceof Error ? err.message : "Unable to load subscription data.");
    } finally {
      setSubscriptionLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadSubscription();
  }, [loadSubscription]);

  const loadPlanCatalog = useCallback(async () => {
    try {
      setPlanCatalogLoading(true);
      setPlanCatalogError(null);
      const data = await fetchPublicSubscriptionPlans();
      if (data && data.length > 0) {
        setPlanCatalog(data);
      } else {
        setPlanCatalog(FALLBACK_SUBSCRIPTION_PLAN_DEFINITIONS);
      }
    } catch (err) {
      setPlanCatalogError(err instanceof Error ? err.message : "Unable to load subscription plans.");
      setPlanCatalog(FALLBACK_SUBSCRIPTION_PLAN_DEFINITIONS);
    } finally {
      setPlanCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlanCatalog();
  }, [loadPlanCatalog]);

  const filtered = useMemo(() => {
    const q = normalize(search);
    return listings.filter((item) => {
      const matchesStatus = statusFilter === "all" ? true : item.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      const source = `${item.title} ${item.description} ${item.category}`.toLowerCase();
      return source.includes(q);
    });
  }, [listings, search, statusFilter]);

  const tableColumns = useMemo<ColumnDef<Auction>[]>(
    () => [
      {
        header: "Listing",
        accessorKey: "title",
        cell: ({ row }) => (
          <div>
            <div className="font-medium">{row.original.title}</div>
            <div className="text-xs" style={{ color: "var(--app-muted)" }}>
              {row.original.category}
            </div>
          </div>
        ),
      },
      {
        header: "Status",
        accessorKey: "status",
        cell: ({ row }) => row.original.status ?? "-",
      },
      {
        header: "Current Price",
        accessorKey: "currentPrice",
        cell: ({ row }) => formatCurrency(row.original.currentPrice),
      },
      {
        header: "Ends",
        accessorKey: "endTime",
        cell: ({ row }) => formatDate(row.original.endTime),
      },
      {
        header: "Actions",
        id: "actions",
        enableSorting: false,
        cell: ({ row }) => {
          const auction = row.original;
          const canCancel = (auction.status === "active" || auction.status === "scheduled") && (auction.bidCount ?? 0) === 0;
          const isDraft = auction.status === "draft" || auction.status === "rejected";
          return (
            <div className="seller-actions-cell">
              <Link href={`/auctions/${auction.id}`} className="seller-actions-link">
                View
              </Link>
              {canCancel ? (
                <Button
                  variant="destructive"
                  size="xs"
                  onClick={() => handleCancelAuction(auction)}
                  disabled={mutatingAuctionId === auction.id}
                >
                  Cancel auction
                </Button>
              ) : null}
              {isDraft ? (
                <div className="seller-actions-group">
                  <Button variant="ghost" size="xs" onClick={() => loadAuctionIntoWizard(auction)} disabled={mutatingAuctionId === auction.id}>
                    Edit draft
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => handleSubmitDraft(auction)} disabled={mutatingAuctionId === auction.id}>
                    Submit
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => handleDeleteDraft(auction)} disabled={mutatingAuctionId === auction.id}>
                    Delete
                  </Button>
                </div>
              ) : null}
              {auction.status === "reserve_not_met" ? (
                <div className="seller-actions-group seller-actions-group--reserve">
                  <Button variant="outline" size="xs" onClick={() => handleReserveDecisionAction(auction, "accept")} disabled={mutatingAuctionId === auction.id}>
                    Accept highest bid
                  </Button>
                  <Button variant="outline" size="xs" onClick={() => handleReserveDecisionAction(auction, "relist")} disabled={mutatingAuctionId === auction.id}>
                    Relist
                  </Button>
                  <Button variant="outline" size="xs" onClick={() => handleReserveDecisionAction(auction, "cancel")} disabled={mutatingAuctionId === auction.id}>
                    Cancel
                  </Button>
                </div>
              ) : null}
              {(auction.status === "reserve_not_met" || auction.status === "ended") && (
                <Button variant="ghost" size="xs" onClick={() => handleRelistAuction(auction)} disabled={mutatingAuctionId === auction.id}>
                  Relist auction
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [],
  );

  const listingsTable = useReactTable({
    data: filtered,
    columns: tableColumns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const stats = useMemo(() => {
    const total = listings.length;
    const active = listings.filter((item) => item.status === "active").length;
    const pending = listings.filter((item) => item.status === "pending_review").length;
    const ended = listings.filter((item) => item.status === "ended").length;
    return { total, active, pending, ended };
  }, [listings]);

  const statusCounts = useMemo(() => {
    const counts = Object.keys(STATUS_DISPLAY_LABEL).reduce<Record<AuctionStatus, number>>((memo, key) => {
      memo[key as AuctionStatus] = 0;
      return memo;
    }, {} as Record<AuctionStatus, number>);
    listings.forEach((item) => {
      if (item.status && counts[item.status] !== undefined) {
        counts[item.status] += 1;
      }
    });
    return counts;
  }, [listings]);

  const arrangingHandoverCount = useMemo(
    () => listings.filter((item) => item.status === "arranging_handover").length,
    [listings],
  );
  const escrowHeldCount = useMemo(() => listings.filter((item) => item.status === "escrow_held").length, [listings]);

  const financeTransactions = finance?.transactions ?? [];
  const escrowRecords = finance?.escrowRecords ?? [];
  const payoutRequests = finance?.payoutRequests ?? [];
  const availableBalance = finance?.availableBalance ?? 0;
  const pendingEscrowHeldAmount = escrowRecords.reduce((total, record) => (record.status === "held" ? total + record.held_amount : total), 0);

  const [overview, setOverview] = useState<SellerOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;

    async function loadOverview() {
      try {
        setOverviewLoading(true);
        setOverviewError(null);
        const data = await fetchSellerOverview();
        if (cancelled) return;
        setOverview(data);
      } catch (err: any) {
        if (!cancelled) setOverviewError(err?.message ?? "Failed to load overview");
      } finally {
        if (!cancelled) setOverviewLoading(false);
      }
    }

    void loadOverview();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const earningsTimeline = overview?.earningsTimeline ?? [];

  async function onFilesSelected(event: React.ChangeEvent<HTMLInputElement>) {
    if (!hasStoredSession()) {
      setWizardError("Sign in first to upload listing images.");
      return;
    }

    const selected = event.target.files ? Array.from(event.target.files) : [];
    if (!selected.length) return;

    setWizardError("");
    setUploading(true);
    try {
      const urls = await uploadListingImages({ files: selected, accessToken: "" });
      setImages((prev) => [...prev, ...urls]);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setWizardError(err.message);
      } else {
        setWizardError("Image upload failed.");
      }
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, idx) => idx !== index));
  }

  function buildWizardPayload(): CreateAuctionInput {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      throw new Error("Title is required.");
    }
    const trimmedDescription = description.trim();
    if (trimmedDescription.length < 10) {
      throw new Error("Description must be at least 10 characters.");
    }
    const parsedStart = toPositiveInt(startingPrice);
    if (!parsedStart) {
      throw new Error("Starting price must be a positive number.");
    }
    const parsedMinIncrement = toPositiveInt(minBidIncrement) ?? 500;
    const isoEndTime = toIsoFromLocal(endTime);
    if (!isoEndTime) {
      throw new Error("Select a valid end date and time.");
    }

    return {
      title: trimmedTitle,
      description: trimmedDescription,
      category,
      images,
      startingPrice: parsedStart,
      endTime: isoEndTime,
      minBidIncrement: parsedMinIncrement,
      reservePrice: toPositiveInt(reservePrice),
      buyItNowPrice: toPositiveInt(buyItNowPrice),
    };
  }

  function resetWizardForm() {
    setTitle("");
    setDescription("");
    setCategory("general");
    setStartingPrice("");
    setReservePrice("");
    setBuyItNowPrice("");
    setMinBidIncrement("500");
    setEndTime("");
    setImages([]);
    setEditingDraftId(null);
    setWizardStep(0);
  }

  function loadAuctionIntoWizard(auction: Auction) {
    setTitle(auction.title);
    setDescription(auction.description);
    setCategory(auction.category as CreateAuctionInput["category"]);
    setStartingPrice(String(auction.startingPrice));
    setReservePrice(auction.reservePrice ? String(auction.reservePrice) : "");
    setBuyItNowPrice(auction.buyItNowPrice ? String(auction.buyItNowPrice) : "");
    setMinBidIncrement(auction.minBidIncrement ? String(auction.minBidIncrement) : "500");
    setEndTime(toDateTimeLocal(auction.endTime));
    setImages(auction.images);
    setWizardStep(0);
    setEditingDraftId(auction.id);
    setWizardSuccess(`Editing draft ${formatShortId(auction.id)}.`);
  }

  async function persistWizardListing(action: WizardAction) {
    if (!hasStoredSession()) {
      setWizardError("Sign in first to save listings.");
      return;
    }

    if (!canManageListings) {
      setWizardError("Your account role cannot manage listings.");
      return;
    }

    setWizardError("");
    setWizardSuccess("");
    setWizardActionLoading(action);

    try {
      const payload = buildWizardPayload();
      if (action === "review" && images.length === 0) {
        throw new Error("Upload at least one image before submitting for review.");
      }

      const updatePayload: UpdateAuctionInput = {
        title: payload.title,
        description: payload.description,
        category: payload.category,
        images: payload.images,
        startingPrice: payload.startingPrice,
        reservePrice: payload.reservePrice,
        buyItNowPrice: payload.buyItNowPrice,
        minBidIncrement: payload.minBidIncrement,
        endTime: payload.endTime,
      };

      if (editingDraftId) {
        const updated = await updateAuction({ id: editingDraftId, input: updatePayload, accessToken: "" });
        if (action === "review") {
          const submitted = await submitAuctionDraft({ id: editingDraftId, accessToken: "" });
          setWizardSuccess(`Listing ${formatShortId(submitted.id)} submitted for review.`);
        } else {
          setWizardSuccess(`Draft ${formatShortId(updated.id)} updated.`);
        }
      } else {
        const createPayload: CreateAuctionInput = {
          ...payload,
          status: action === "draft" ? "draft" : "pending_review",
        };
        const created = await createAuction({ input: createPayload, accessToken: "" });
        setWizardSuccess(
          action === "draft" ? `Draft ${formatShortId(created.id)} saved.` : `Listing ${formatShortId(created.id)} submitted for review.`,
        );
      }

      await loadListings();
      void loadFinance();
      resetWizardForm();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setWizardError(err.message);
      } else {
        setWizardError(err instanceof Error ? err.message : "Unable to save listing right now.");
      }
    } finally {
      setWizardActionLoading(null);
    }
  }

  async function handleDeleteDraft(auction: Auction) {
    if (!hasStoredSession()) {
      setWizardError("Sign in first to delete drafts.");
      return;
    }
    setWizardError("");
    setWizardActionLoading(null);
    setMutatingAuctionId(auction.id);
    try {
      await deleteAuction({ id: auction.id, accessToken: "" });
      setWizardSuccess(`Draft ${formatShortId(auction.id)} deleted.`);
      if (editingDraftId === auction.id) {
        resetWizardForm();
      }
      await loadListings();
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : "Unable to delete draft.");
    } finally {
      setMutatingAuctionId(null);
    }
  }

  async function handleSubmitDraft(auction: Auction) {
    if (!hasStoredSession()) {
      setWizardError("Sign in first to submit drafts.");
      return;
    }
    setWizardError("");
    setMutatingAuctionId(auction.id);
    try {
      const submitted = await submitAuctionDraft({ id: auction.id, accessToken: "" });
      setWizardSuccess(`Listing ${formatShortId(submitted.id)} submitted for review.`);
      if (editingDraftId === auction.id) {
        resetWizardForm();
      }
      await loadListings();
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : "Unable to submit draft.");
    } finally {
      setMutatingAuctionId(null);
    }
  }

  async function handleRelistAuction(auction: Auction) {
    if (!hasStoredSession()) {
      setWizardError("Sign in first to relist auctions.");
      return;
    }
    setWizardError("");
    setMutatingAuctionId(auction.id);
    try {
      const relisted = await relistAuction({ id: auction.id, accessToken: "" });
      setWizardSuccess(`Relisted auction ${formatShortId(relisted.id)} as a draft.`);
      await loadListings();
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : "Unable to relist auction.");
    } finally {
      setMutatingAuctionId(null);
    }
  }

  async function handleReserveDecisionAction(auction: Auction, decision: "accept" | "relist" | "cancel") {
    if (!hasStoredSession()) {
      setWizardError("Sign in first to override reserve decisions.");
      return;
    }
    setWizardError("");
    setMutatingAuctionId(auction.id);
    try {
      const result = await decideReserve({ id: auction.id, decision, reason: "Seller override", accessToken: "" });
      setWizardSuccess(
        `Reserve decision applied (${decision}) on ${formatShortId(result.id)}.`,
      );
      await loadListings();
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : "Unable to apply reserve decision.");
    } finally {
      setMutatingAuctionId(null);
    }
  }

  async function handleCancelAuction(auction: Auction) {
    if (!hasStoredSession()) {
      setError("Sign in first to cancel auctions.");
      return;
    }
    if (!window.confirm(`Cancel auction ${auction.title}? This cannot be undone.`)) {
      return;
    }
    const reasonPrompt = window.prompt("Optional reason for cancelling:", "")?.trim() ?? "";
    setMutatingAuctionId(auction.id);
    setError("");
    try {
      await cancelSellerAuction({ auctionId: auction.id, reason: reasonPrompt || undefined });
      window.alert(`Auction ${formatShortId(auction.id)} was cancelled.`);
      await loadListings();
    } catch (err) {
      const message = err instanceof ApiRequestError ? err.message : err instanceof Error ? err.message : "Unable to cancel auction.";
      window.alert(message);
      setError(message);
    } finally {
      setMutatingAuctionId(null);
    }
  }

  async function handleRequestPayout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasStoredSession()) {
      setPayoutError("Sign in first to request payouts.");
      return;
    }

    const destination = payoutDestination.trim();
    if (!destination) {
      setPayoutError("Enter a destination for the payout.");
      return;
    }

    const amount = parsePayoutAmount(payoutAmount);
    if (amount !== undefined && amount > availableBalance) {
      setPayoutError("Requested amount exceeds available balance.");
      return;
    }

    setPayoutLoading(true);
    setPayoutError(null);
    setPayoutSuccess(null);
    try {
      const payload: SellerPayoutRequestInput = {
        method: payoutMethod,
        destination,
        ...(amount ? { amount } : {}),
      };
      const response = await requestSellerPayout(payload);
      setPayoutSuccess(
        `Requested ${formatCurrency(response.request.amount)} via ${PAYOUT_METHOD_LABELS[payoutMethod]}.`,
      );
      setPayoutAmount("");
      setPayoutDestination("");
      await loadFinance();
    } catch (err) {
      setPayoutError(err instanceof Error ? err.message : "Unable to request payout.");
    } finally {
      setPayoutLoading(false);
    }
  }

  async function handleIdDocumentUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setIdUploadLoading(true);
    setIdUploadError(null);
    try {
      const [url] = await uploadListingImages({ files: [file], accessToken: "" });
      if (url) {
        setProfileForm((prev) => ({ ...prev, idDocumentUrl: url }));
      }
    } catch (err) {
      setIdUploadError(err instanceof Error ? err.message : "Unable to upload document.");
    } finally {
      setIdUploadLoading(false);
      event.target.value = "";
    }
  }

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.id) {
      setProfileSaveError("Sign in first to update your profile.");
      return;
    }

    setProfileSaving(true);
    setProfileSaveError(null);
    setProfileSaveSuccess(null);
    try {
      const payload: SellerProfileUpdatePayload = {
        name: normalizeStringInput(profileForm.name),
        phone: normalizeStringInput(profileForm.phone),
        notificationPrefs,
        location: normalizeStringInput(profileForm.location),
        idDocumentUrl: profileForm.idDocumentUrl || undefined,
        bankName: normalizeStringInput(profileForm.bankName),
        bankAccount: normalizeStringInput(profileForm.bankAccount),
        mobileMoney: normalizeStringInput(profileForm.mobileMoney),
      };
      const response = await updateSellerProfile(payload);
      setProfile(response.profile);
      setNotificationPrefs(mergeNotificationPrefs(response.user?.notificationPrefs));
      setProfileForm({
        name: response.user?.name ?? profileForm.name,
        phone: response.user?.phone ?? profileForm.phone,
        location: response.profile?.location ?? profileForm.location,
        bankName: response.profile?.bankName ?? profileForm.bankName,
        bankAccount: response.profile?.bankAccount ?? profileForm.bankAccount,
        mobileMoney: response.profile?.mobileMoney ?? profileForm.mobileMoney,
        idDocumentUrl: response.profile?.idDocumentUrl ?? profileForm.idDocumentUrl,
      });
      setProfileSaveSuccess("Profile updated successfully.");
    } catch (err) {
      setProfileSaveError(err instanceof Error ? err.message : "Unable to save profile.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError("New password and confirmation must match.");
      return;
    }
    setPasswordSaving(true);
    try {
      await changeSellerPassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordSuccess("Password updated.");
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Unable to update password.");
    } finally {
      setPasswordSaving(false);
    }
  }

  function renderWizardStep(): ReactNode {
    switch (wizardStep) {
      case 0:
        return (
          <div className="seller-wizard-step-body">
            <label className="seller-wizard-step-label">Listing category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CreateAuctionInput["category"])}
              className="h-10 w-full rounded-md border px-3 text-sm outline-none"
              style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
            >
              {CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className="seller-wizard-step-note">Picking the right category keeps your listing visible to the right buyers.</p>
          </div>
        );
      case 1:
        return (
          <div className="seller-wizard-step-body space-y-3">
            <label className="seller-wizard-step-label">Listing title</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="MacBook Pro M1 13-inch" />
            <label className="seller-wizard-step-label">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="min-h-28 w-full rounded-md border px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
              placeholder="Describe the condition, accessories, and any extras."
            />
          </div>
        );
      case 2:
        return (
          <div className="seller-wizard-step-body">
            <div className="seller-wizard-step-body-header">
              <h3 className="seller-wizard-step-label">Listing images</h3>
              <label
                className="inline-flex h-8 cursor-pointer items-center rounded-md border px-3 text-xs font-medium"
                style={{ borderColor: "var(--app-border)", color: "var(--app-text)", background: "var(--app-bg)" }}
              >
                {uploading ? "Uploading..." : "Upload Files"}
                <input type="file" accept="image/*" multiple className="hidden" disabled={uploading} onChange={onFilesSelected} />
              </label>
            </div>
            {images.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--app-muted)" }}>
                No images uploaded yet. Add at least one before submitting for review.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {images.map((url, index) => (
                  <div key={`${url}-${index}`} className="rounded-md border p-1" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
                    <img src={url} alt={`Listing ${index + 1}`} className="h-24 w-full rounded-sm object-cover" />
                    <div className="mt-1 flex justify-end">
                      <Button type="button" variant="outline" size="sm" onClick={() => removeImage(index)}>
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="seller-wizard-step-note">High-quality photos improve buyer confidence. Upload up to 15 images.</p>
          </div>
        );
      case 3:
        return (
          <div className="seller-wizard-step-body grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="seller-wizard-step-label">Starting price</label>
              <Input inputMode="numeric" value={startingPrice} onChange={(e) => setStartingPrice(e.target.value)} placeholder="1,200,000" />
            </div>
            <div>
              <label className="seller-wizard-step-label">Minimum increment</label>
              <Input inputMode="numeric" value={minBidIncrement} onChange={(e) => setMinBidIncrement(e.target.value)} placeholder="500" />
            </div>
            <div>
              <label className="seller-wizard-step-label">Reserve price (optional)</label>
              <Input inputMode="numeric" value={reservePrice} onChange={(e) => setReservePrice(e.target.value)} placeholder="1,500,000" />
            </div>
            <div>
              <label className="seller-wizard-step-label">Buy It Now (optional)</label>
              <Input inputMode="numeric" value={buyItNowPrice} onChange={(e) => setBuyItNowPrice(e.target.value)} placeholder="1,800,000" />
            </div>
            <div className="md:col-span-2">
              <label className="seller-wizard-step-label">End time</label>
              <Input type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </div>
            <p className="seller-wizard-step-note md:col-span-2">
              Finalize your pricing before moving to the payment step where the listing fee is collected and the auction is queued for review.
            </p>
          </div>
        );
      case 4:
        return (
          <div className="seller-wizard-step-body space-y-4">
            <div className="seller-wizard-summary">
              <div className="seller-wizard-summary-item">
                <p className="seller-wizard-summary-label">Title</p>
                <p className="seller-wizard-summary-value">{title || "Untitled listing"}</p>
              </div>
              <div className="seller-wizard-summary-item">
                <p className="seller-wizard-summary-label">Category</p>
                <p className="seller-wizard-summary-value">{category}</p>
              </div>
              <div className="seller-wizard-summary-item">
                <p className="seller-wizard-summary-label">Starting price</p>
                <p className="seller-wizard-summary-value">{startingPrice ? formatCurrency(Number(startingPrice.replace(/,/g, ""))) : "Not set"}</p>
              </div>
              <div className="seller-wizard-summary-item">
                <p className="seller-wizard-summary-label">Ends</p>
                <p className="seller-wizard-summary-value">{endTime ? toDateTimeLocal(endTime) : "Not scheduled"}</p>
              </div>
            </div>
            <div className="seller-wizard-payment-note">
              <p className="seller-wizard-step-note">
                Your listing incurs an 8% platform commission once sold. Selecting <strong>Submit for review</strong> queues the auction for approval and confirms the fee terms.
              </p>
            </div>
          </div>
        );
      default:
        return null;
    }
  }

  return (
    <div className="seller-shell">
      <aside className="seller-sidebar">
        <div className="seller-sidebar-brand">
          <div className="seller-sidebar-mark">KA</div>
          <div>
            <p className="seller-sidebar-label">Seller control</p>
            <p className="seller-sidebar-title">{sidebarDisplayName}</p>
          </div>
        </div>
        <nav aria-label="Seller navigation" className="seller-sidebar-nav">
          {SELLER_SIDEBAR_LINKS.map((link) => (
            <a key={link.id} href={`#${link.id}`} className="seller-nav-link">
              <span className="seller-nav-link-label">{link.label}</span>
              <span className="seller-nav-link-meta">{link.meta}</span>
            </a>
          ))}
        </nav>
      </aside>
      <main className="seller-main">
        <div id="overview" className="space-y-5 rounded-lg border" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
        <div className="border-b px-5 py-4" style={{ borderColor: "var(--app-border)" }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold" style={{ color: "var(--app-text)" }}>
                Seller Dashboard
              </h1>
              <p className="text-sm" style={{ color: "var(--app-muted)" }}>
                Manage listings and publish new inventory.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/auctions">
                <Button variant="outline" size="sm">
                  Browse Market
                </Button>
              </Link>
            </div>
          </div>
        </div>

        <div id="finance" className="seller-finance-section">
          <div className="seller-finance-header">
            <div>
              <p className="seller-finance-label">Finance health</p>
              <p className="seller-finance-title">Transactions & escrow records</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => void loadFinance()} disabled={financeLoading}>
              {financeLoading ? "Refreshing…" : "Refresh data"}
            </Button>
          </div>
          {financeError ? <p className="seller-finance-error">{financeError}</p> : null}
        <div className="seller-finance-grid">
          <div className="seller-finance-panel">
            <div className="seller-finance-panel-title">Recent transactions</div>
            <div className="seller-finance-table-wrapper">
                {financeLoading && !finance ? (
                  <div className="seller-finance-loading">Loading finance history…</div>
                ) : (
                  <table className="seller-finance-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Auction</th>
                      <th className="text-right">Gross</th>
                      <th className="text-right">Fees</th>
                      <th>Commission</th>
                      <th className="text-right">Net</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {financeTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="seller-finance-empty">
                          No transactions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      financeTransactions.map((txn) => {
                        const statusMeta = getTransactionStatusMeta(txn.status);
                        const commissionRateLabel = formatCommissionRate(txn.commissionRate);
                        const commissionAmountLabel = txn.commission_amount !== null ? formatCurrency(txn.commission_amount) : "-";
                        const feeAmount = calculateTotalFees(txn.grossAmount, txn.netAmount);
                        return (
                          <tr key={txn.id}>
                            <td title={txn.id}>{formatShortId(txn.id)}</td>
                            <td>{formatTransactionTypeLabel(txn.type)}</td>
                            <td>
                              <span className={`seller-badge seller-badge-${statusMeta.tone}`}>
                                {statusMeta.label}
                              </span>
                            </td>
                            <td title={txn.auctionId ?? ""}>{formatShortId(txn.auctionId)}</td>
                            <td className="text-right">{formatCurrency(txn.grossAmount)}</td>
                            <td className="text-right">{formatCurrency(feeAmount)}</td>
                            <td>
                              <div className="seller-finance-commission-rate">{commissionRateLabel}</div>
                              <div className="seller-finance-commission-amount">{commissionAmountLabel}</div>
                            </td>
                            <td className="text-right">{formatCurrency(txn.netAmount)}</td>
                            <td>{formatDate(txn.createdAt)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
            <div id="escrow-records" className="seller-finance-panel">
              <div className="seller-finance-panel-title">Escrow records</div>
              <div className="seller-finance-table-wrapper">
                {financeLoading && escrowRecords.length === 0 ? (
                  <div className="seller-finance-loading">Loading escrow records…</div>
                ) : (
                  <table className="seller-finance-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Auction</th>
                        <th>Status</th>
                        <th className="text-right">Held</th>
                        <th>Updated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {escrowRecords.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="seller-finance-empty">
                            No escrow activity recorded yet.
                          </td>
                        </tr>
                      ) : (
                        escrowRecords.map((record) => {
                          const statusMeta = getEscrowStatusMeta(record.status);
                          const updatedAt = record.released_at ?? record.created_at;
                          return (
                            <tr key={record.id}>
                              <td title={record.id}>{formatShortId(record.id)}</td>
                              <td title={record.auction_id}>{formatShortId(record.auction_id)}</td>
                              <td>
                                <span className={`seller-badge seller-badge-${statusMeta.tone}`}>
                                  {statusMeta.label}
                                </span>
                              </td>
                              <td className="text-right">{formatCurrency(record.held_amount)}</td>
                              <td>{formatDate(updatedAt)}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                )}
          </div>
        </div>
        <div className="seller-finance-request-section">
          <div className="seller-finance-request-summary">
            <div className="seller-finance-summary-card">
              <p className="seller-finance-summary-label">Available balance</p>
              <p className="seller-finance-summary-value">{formatCurrency(availableBalance)}</p>
              <p className="seller-finance-summary-note">{payoutRequests.length} payout requests logged</p>
            </div>
            <div className="seller-finance-summary-card">
              <p className="seller-finance-summary-label">Escrow held</p>
              <p className="seller-finance-summary-value">{formatCurrency(pendingEscrowHeldAmount)}</p>
              <p className="seller-finance-summary-note">{escrowRecords.length} escrow records</p>
            </div>
          </div>
          <div className="seller-finance-request-grid">
            <div className="seller-finance-request-panel">
              <div className="seller-finance-panel-title">Request payout</div>
              <p className="seller-finance-request-subtitle">
                Withdraw your available balance. Leave amount empty to request the full available balance.
              </p>
              {payoutError ? <p className="seller-wizard-message seller-wizard-message--error">{payoutError}</p> : null}
              {payoutSuccess ? <p className="seller-wizard-message seller-wizard-message--success">{payoutSuccess}</p> : null}
              <form className="seller-finance-request-form" onSubmit={handleRequestPayout}>
                <label className="seller-finance-input-label" htmlFor="payout-amount">
                  Amount (optional)
                </label>
                <Input
                  id="payout-amount"
                  inputMode="numeric"
                  placeholder="e.g. 1,200,000"
                  value={payoutAmount}
                  onChange={(event) => setPayoutAmount(event.target.value)}
                />
                <label className="seller-finance-input-label" htmlFor="payout-method">
                  Withdrawal method
                </label>
                <select
                  id="payout-method"
                  value={payoutMethod}
                  onChange={(event) => setPayoutMethod(event.target.value as "mobile_money" | "bank")}
                  className="seller-finance-select"
                >
                  {Object.entries(PAYOUT_METHOD_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
                <label className="seller-finance-input-label" htmlFor="payout-destination">
                  Destination (e.g. wallet or bank account)
                </label>
                <Input
                  id="payout-destination"
                  placeholder="Enter mobile money number or bank details"
                  value={payoutDestination}
                  onChange={(event) => setPayoutDestination(event.target.value)}
                />
                <Button type="submit" size="sm" disabled={payoutLoading} className="w-full">
                  {payoutLoading ? "Requesting…" : "Request payout"}
                </Button>
              </form>
            </div>
            <div className="seller-finance-panel seller-finance-history-panel">
              <div className="seller-finance-panel-title">Payout history</div>
              <div className="seller-finance-table-wrapper">
                <table className="seller-finance-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th className="text-right">Amount</th>
                      <th>Method</th>
                      <th>Status</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payoutRequests.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="seller-finance-empty">
                          No payout requests yet.
                        </td>
                      </tr>
                    ) : (
                      payoutRequests.map((request) => {
                        const statusMeta = getTransactionStatusMeta(request.status);
                        const methodLabel = PAYOUT_METHOD_LABELS[request.method as "mobile_money" | "bank"] ?? request.method;
                        return (
                          <tr key={request.id}>
                            <td title={request.id}>{formatShortId(request.id)}</td>
                            <td className="text-right">{formatCurrency(request.amount)}</td>
                            <td>{methodLabel}</td>
                            <td>
                              <span className={`seller-badge seller-badge-${statusMeta.tone}`}>
                                {statusMeta.label}
                              </span>
                            </td>
                            <td>{formatDate(request.created_at)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
        </div>

        <div id="post-purchase" className="seller-overview">
          <div className="seller-overview-header">
            <div>
              <p className="seller-overview-label">Seller performance</p>
              <p className="seller-overview-title">Live listings & payouts</p>
            </div>
            <Link href="/sell" className="seller-cta">
              Quick create listing
            </Link>
          </div>
          <div className="seller-metrics-grid">
            <div className="seller-metric">
              <p className="seller-metric-label">Active listings</p>
              <p className="seller-metric-value">{overview?.activeListings ?? stats.active}</p>
              <p className="seller-metric-note">
                {overview ? `${overview.pendingApprovals} awaiting approval` : `${stats.pending} pending review`}
              </p>
            </div>
            <div className="seller-metric">
              <p className="seller-metric-label">Earnings this month</p>
              <p className="seller-metric-value">{overview ? formatCurrency(overview.earningsThisMonth) : "Loading…"}</p>
              <p className="seller-metric-note">{overview ? `${overview.totalListings} listings live` : `${stats.total} total listings`}</p>
            </div>
            <div className="seller-metric">
              <p className="seller-metric-label">Pending payouts</p>
              <p className="seller-metric-value">
                {overview ? `${overview.pendingEscrowCount} records` : `${stats.pending} pending`}
              </p>
              <p className="seller-metric-note">{overview ? formatCurrency(overview.pendingEscrowAmount) : "—"}</p>
            </div>
          </div>
          <div className="seller-handover-panel">
            <div className="seller-handover-header">
              <p className="seller-handover-label">Post-purchase readiness</p>
              <p className="seller-handover-count">
                {arrangingHandoverCount} auction{arrangingHandoverCount === 1 ? "" : "s"} arranging handover
              </p>
            </div>
            <p className="seller-handover-note">
              {escrowHeldCount} auction{escrowHeldCount === 1 ? "" : "s"} still have escrow held. PayChangu webhook releases escrow automatically so you can coordinate handover once the funds clear.
            </p>
            <div className="seller-handover-actions">
              <a href="#escrow-records" className="seller-handover-link">
                Review escrow activity
              </a>
              <Link href="/dashboard/seller/handovers" className="seller-handover-link">
                Open handover workspace
              </Link>
            </div>
          </div>
          <div className="seller-chart-panel">
            <div className="seller-chart-header">
              <p className="seller-chart-title">Monthly earnings</p>
              <p className="seller-chart-meta">{overviewLoading ? "Refreshing…" : "Net payouts by day"}</p>
            </div>
            {earningsTimeline.length === 0 ? (
              <div className="seller-chart-empty">
                {overviewLoading ? "Loading chart…" : overviewError ?? "No earnings recorded yet."}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={160}>
                <LineChart data={earningsTimeline} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(148, 163, 184, 0.3)" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={{ fill: "var(--app-muted)", fontSize: 11 }} axisLine={{ stroke: "var(--app-border)" }} />
                  <YAxis tick={{ fill: "var(--app-muted)", fontSize: 11 }} axisLine={{ stroke: "var(--app-border)" }} allowDecimals={false} />
                  <Tooltip
                    cursor={{ stroke: "var(--app-border)" }}
                    contentStyle={{ background: "var(--app-surface)", border: "1px solid var(--app-border)", borderRadius: 10 }}
                    formatter={(value) => formatCurrency(Number(value ?? 0))}
                  />
                  <Line type="monotone" dataKey="value" stroke="var(--chart-purple)" strokeWidth={2} dot={{ r: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {user?.id && canManageListings ? (
          <div className="px-5">
            <div className="seller-wizard">
              <div className="seller-wizard-header">
                <div>
                  <p className="seller-wizard-label">Listing wizard</p>
                  <p className="seller-wizard-title">{editingDraftId ? "Editing draft" : "Create a new listing"}</p>
                </div>
                <Link href="/sell" className="seller-cta">
                  Quick create listing
                </Link>
              </div>
              <div className="seller-wizard-stepper" role="tablist" aria-label="Listing steps">
                {WIZARD_STEPS.map((label, index) => {
                  const isActive = wizardStep === index;
                  return (
                    <button
                      key={label}
                      type="button"
                      className={`seller-wizard-step${isActive ? " seller-wizard-step--active" : ""}`}
                      onClick={() => setWizardStep(index)}
                      aria-current={isActive ? "step" : undefined}
                    >
                      <span className="seller-wizard-step-index">{index + 1}</span>
                      <span className="seller-wizard-step-label">{label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="seller-wizard-content">{renderWizardStep()}</div>
              {wizardError ? <p className="seller-wizard-message seller-wizard-message--error">{wizardError}</p> : null}
              {wizardSuccess ? <p className="seller-wizard-message seller-wizard-message--success">{wizardSuccess}</p> : null}
              <div className="seller-wizard-footer">
                <div className="seller-wizard-controls">
                  <Button variant="ghost" size="sm" onClick={() => setWizardStep((prev) => Math.max(prev - 1, 0))} disabled={wizardStep === 0}>
                    Back
                  </Button>
                  {wizardStep < WIZARD_STEPS.length - 1 ? (
                    <Button size="sm" onClick={() => setWizardStep((prev) => Math.min(prev + 1, WIZARD_STEPS.length - 1))}>
                      Continue
                    </Button>
                  ) : null}
                </div>
                {wizardStep === WIZARD_STEPS.length - 1 ? (
                  <div className="seller-wizard-final-actions">
                    <Button variant="outline" size="sm" onClick={() => void persistWizardListing("draft")} disabled={wizardActionLoading !== null || uploading}>
                      {wizardActionLoading === "draft" ? "Saving draft…" : editingDraftId ? "Update draft" : "Save draft"}
                    </Button>
                    <Button size="sm" onClick={() => void persistWizardListing("review")} disabled={wizardActionLoading !== null || uploading}>
                      {wizardActionLoading === "review" ? "Submitting…" : editingDraftId ? "Submit update" : "Submit for review"}
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        <section id="listings">
          <div className="grid grid-cols-2 gap-3 border-b px-5 py-4 md:grid-cols-4" style={{ borderColor: "var(--app-border)" }}>
            <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
              <p className="text-xs" style={{ color: "var(--app-muted)" }}>
                Total
              </p>
            <p className="text-lg font-semibold" style={{ color: "var(--app-text)" }}>
              {stats.total}
            </p>
          </div>
          <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
            <p className="text-xs" style={{ color: "var(--app-muted)" }}>
              Active
            </p>
            <p className="text-lg font-semibold" style={{ color: "var(--app-text)" }}>
              {stats.active}
            </p>
          </div>
          <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
            <p className="text-xs" style={{ color: "var(--app-muted)" }}>
              Pending
            </p>
            <p className="text-lg font-semibold" style={{ color: "var(--app-text)" }}>
              {stats.pending}
            </p>
          </div>
          <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
            <p className="text-xs" style={{ color: "var(--app-muted)" }}>
              Ended
            </p>
            <p className="text-lg font-semibold" style={{ color: "var(--app-text)" }}>
              {stats.ended}
            </p>
            </div>
          </div>

          <div className="seller-status-chips" aria-label="Listing status filters">
            {STATUS_CHIP_ORDER.map((option) => {
              const count = option === "all" ? listings.length : statusCounts[option as AuctionStatus] ?? 0;
              const isActive = statusFilter === option;
              return (
                <button
                  key={option}
                  type="button"
                  className={`seller-status-chip${isActive ? " seller-status-chip--active" : ""}`}
                  aria-pressed={isActive}
                  onClick={() => setStatusFilter(option)}
                >
                  <span>{getStatusLabel(option)}</span>
                  <span className="seller-status-chip-count">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2 border-b px-5 py-4" style={{ borderColor: "var(--app-border)" }}>
            <div className="min-w-64 flex-1">
              <Input placeholder="Search your listings..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ListingStatusFilter)}
              className="h-8 rounded-md border px-3 text-sm outline-none"
              style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
            >
              {STATUS_SELECT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {hasMounted && !user?.id ? (
            <p className="seller-message seller-message--muted px-5 py-4 text-sm">
              <Link href="/auth?next=/dashboard/seller" className="underline">
                Sign in
              </Link>{" "}
              to open seller dashboard.
            </p>
          ) : null}

          {hasMounted && user?.id && !canManageListings ? (
            <p className="seller-message seller-message--warning px-5 py-4 text-sm">
              Your current account is not a seller/admin. Register or sign in with a seller/admin account to manage listings.
            </p>
          ) : null}

          {error ? (
            <p className="seller-message seller-message--danger px-5 py-4 text-sm">{error}</p>
          ) : null}

          {loading ? (
            <p className="seller-message seller-message--muted px-5 py-4 text-sm">Loading listings...</p>
          ) : null}

          {!loading && user?.id && canManageListings ? (
            filtered.length === 0 ? (
              <p className="seller-message seller-message--muted px-5 py-4 text-sm">No listings found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead style={{ background: "var(--app-subtle)" }}>
                    {listingsTable.getHeaderGroups().map((headerGroup) => (
                      <tr key={headerGroup.id}>
                        {headerGroup.headers.map((header) => {
                          const canSort = header.column.getCanSort();
                          const sortState = header.column.getIsSorted();
                          return (
                            <th
                              key={header.id}
                              className="px-5 py-3 text-left font-medium"
                              style={{ color: "var(--app-text)", cursor: canSort ? "pointer" : "default" }}
                              onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                            >
                              <span className="inline-flex items-center gap-2">
                                {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                                {sortState ? <span>{sortState === "asc" ? "↑" : "↓"}</span> : null}
                              </span>
                            </th>
                          );
                        })}
                      </tr>
                    ))}
                  </thead>
                  <tbody>
                    {listingsTable.getRowModel().rows.map((row) => (
                      <tr key={row.id} className="border-t" style={{ borderColor: "var(--app-border)" }}>
                        {row.getVisibleCells().map((cell) => (
                          <td key={cell.id} className="px-5 py-3" style={{ color: "var(--app-text)" }}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}
        </section>

        <section id="subscription" className="seller-subscription-section">
          <div className="seller-subscription-header">
            <div>
              <p className="seller-profile-label">Subscription & billing</p>
              <h2 className="seller-profile-title">Plan details</h2>
              <p className="seller-profile-description">
                Keep your plan in sync with your volume so the correct fees, limits, and support tiers apply.
              </p>
            </div>
            <div className="seller-subscription-meta">
              <span className="seller-subscription-current-plan">Current plan: {activeSubscriptionPlan.name}</span>
              <span className="seller-subscription-status">{formatSubscriptionStatus(subscription?.status)}</span>
              <span className="seller-subscription-next-bill">
                {subscription?.current_period_end ? `Renews ${formatDate(subscription.current_period_end)}` : "Billing cycle TBD"}
              </span>
            </div>
          </div>
          {subscriptionError ? <p className="seller-profile-message seller-profile-message--error">{subscriptionError}</p> : null}
          {planCatalogError ? <p className="seller-profile-message seller-profile-message--error">{planCatalogError}</p> : null}
          {planCatalogLoading ? (
            <div className="seller-subscription-loading">Loading subscription tiers…</div>
          ) : (
            <div className="seller-subscription-grid">
              {planCatalog.map((plan) => {
                const isActive = plan.code === activeSubscriptionPlan?.code;
                const planPrice = plan.price_per_cycle === 0 ? "Free" : formatCurrency(plan.price_per_cycle);
                return (
                  <article
                    key={plan.id}
                    className={`seller-subscription-card${isActive ? " seller-subscription-card--active" : ""}`}
                  >
                    <div className="seller-subscription-card-header">
                      <span className="seller-subscription-card-title">{plan.name}</span>
                      {isActive ? <span className="seller-subscription-card-pill">Live</span> : null}
                    </div>
                    <p className="seller-subscription-card-price">{planPrice}</p>
                    <p className="seller-subscription-card-fee">{plan.listing_fee_percent}% listing fee</p>
                    <p className="seller-subscription-card-description">{plan.description ?? "No description provided."}</p>
                    <ul className="seller-subscription-card-perks">
                      {plan.perks.map((perk) => (
                        <li key={`${plan.code}-${perk}`}>{perk}</li>
                      ))}
                    </ul>
                    <div className="seller-subscription-card-actions">
                      <Button size="sm" variant={isActive ? "outline" : "default"} disabled={isActive}>
                        {isActive ? "Current plan" : `Upgrade to ${plan.name}`}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {subscriptionLoading ? (
            <p className="seller-profile-message">Loading subscription details…</p>
          ) : null}
        </section>

        <section id="profile" className="seller-profile-section">
          <div className="seller-profile-header">
            <div>
              <p className="seller-profile-label">Profile & settings</p>
              <h2 className="seller-profile-title">Seller identity</h2>
              <p className="seller-profile-description">
                Keep your contact, verification, and payout preferences up to date so the admin team can respond quickly.
              </p>
            </div>
            <div className="seller-profile-plan">
              <span>Standard seller</span>
              <span className="seller-profile-plan-fee">8% listing fee</span>
            </div>
          </div>
          {profileError ? <p className="seller-profile-message seller-profile-message--error">{profileError}</p> : null}
          {profileLoading ? (
            <p className="seller-profile-message">Loading profile data…</p>
          ) : (
            <div className="seller-profile-forms">
              <form className="seller-profile-form" onSubmit={handleSaveProfile}>
              <div className="seller-profile-grid">
                <label className="seller-profile-field">
                  <span>Full name</span>
                  <Input value={profileForm.name} onChange={(e) => setProfileForm((prev) => ({ ...prev, name: e.target.value }))} />
                </label>
                <label className="seller-profile-field">
                  <span>Phone number</span>
                  <Input value={profileForm.phone} onChange={(e) => setProfileForm((prev) => ({ ...prev, phone: e.target.value }))} />
                </label>
                <label className="seller-profile-field">
                  <span>Location</span>
                  <Input value={profileForm.location} onChange={(e) => setProfileForm((prev) => ({ ...prev, location: e.target.value }))} />
                </label>
                <label className="seller-profile-field">
                  <span>Bank name</span>
                  <Input value={profileForm.bankName} onChange={(e) => setProfileForm((prev) => ({ ...prev, bankName: e.target.value }))} />
                </label>
                <label className="seller-profile-field">
                  <span>Bank account</span>
                  <Input value={profileForm.bankAccount} onChange={(e) => setProfileForm((prev) => ({ ...prev, bankAccount: e.target.value }))} />
                </label>
                <label className="seller-profile-field">
                  <span>Mobile money</span>
                  <Input value={profileForm.mobileMoney} onChange={(e) => setProfileForm((prev) => ({ ...prev, mobileMoney: e.target.value }))} />
                </label>
              </div>
              <div className="seller-profile-notifications">
                <p className="seller-profile-label">Notifications</p>
                <div className="seller-profile-notification-grid">
                  {(["email", "sms", "push", "inApp"] as Array<keyof NotificationPrefs>).map((pref) => (
                    <label key={pref} className="seller-profile-toggle">
                      <input
                        type="checkbox"
                        checked={Boolean(notificationPrefs[pref])}
                        onChange={(event) => setNotificationPrefs((prev) => ({ ...prev, [pref]: event.target.checked }))}
                      />
                      <span>{pref === "inApp" ? "In-app alerts" : `${pref.toUpperCase()} alerts`}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="seller-profile-id">
                <div className="seller-profile-id-preview">
                  {profileForm.idDocumentUrl ? <img src={profileForm.idDocumentUrl} alt="Verification" /> : <p>No verification document uploaded yet.</p>}
                </div>
                <label className="seller-profile-upload">
                  <span>{idUploadLoading ? "Uploading…" : "Upload ID or license"}</span>
                  <input type="file" accept="image/*,application/pdf" onChange={handleIdDocumentUpload} disabled={idUploadLoading} />
                </label>
                {idUploadError ? <p className="seller-profile-message seller-profile-message--error">{idUploadError}</p> : null}
              </div>
              {profileSaveError ? <p className="seller-profile-message seller-profile-message--error">{profileSaveError}</p> : null}
              {profileSaveSuccess ? <p className="seller-profile-message seller-profile-message--success">{profileSaveSuccess}</p> : null}
              <div className="seller-profile-actions">
                <Button type="submit" size="sm" disabled={profileSaving}>
                  {profileSaving ? "Saving…" : "Save profile"}
                </Button>
                <p className="seller-profile-help">Changes to your profile are logged for the admin team.</p>
              </div>
            </form>
            <form className="seller-password-form" onSubmit={handleChangePassword}>
              <div className="seller-password-header">
                <h3 className="seller-password-title">Change password</h3>
                <p className="seller-profile-description seller-password-subtitle">
                  Rotate your password and keep your seller account secure.
                </p>
              </div>
              <div className="seller-password-grid">
                <label className="seller-profile-field">
                  <span>Current password</span>
                  <Input
                    type="password"
                    value={passwordForm.currentPassword}
                    onChange={(event) =>
                      setPasswordForm((prev) => ({ ...prev, currentPassword: event.target.value }))
                    }
                    placeholder="••••••••"
                  />
                </label>
                <label className="seller-profile-field">
                  <span>New password</span>
                  <Input
                    type="password"
                    value={passwordForm.newPassword}
                    onChange={(event) => setPasswordForm((prev) => ({ ...prev, newPassword: event.target.value }))}
                    placeholder="New password"
                  />
                </label>
                <label className="seller-profile-field">
                  <span>Confirm new password</span>
                  <Input
                    type="password"
                    value={passwordForm.confirmPassword}
                    onChange={(event) =>
                      setPasswordForm((prev) => ({ ...prev, confirmPassword: event.target.value }))
                    }
                    placeholder="Repeat password"
                  />
                </label>
              </div>
              {passwordSuccess ? <p className="seller-profile-message seller-profile-message--success">{passwordSuccess}</p> : null}
              {passwordError ? <p className="seller-profile-message seller-profile-message--error">{passwordError}</p> : null}
              <div className="seller-profile-actions">
                <Button type="submit" size="sm" variant="outline" disabled={passwordSaving}>
                  {passwordSaving ? "Updating…" : "Update password"}
                </Button>
              </div>
            </form>
          </div>
          )}
        </section>
        </div>
      </main>
    </div>
  );
}
