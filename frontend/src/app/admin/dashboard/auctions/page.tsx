"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Clock4, Download, Eye, Filter, Flag, List, Pencil, Pause, Plus, Search as SearchIcon, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import type { Auction, AuctionStatus, PaginatedResponse } from "@/types/auction";
import {
  AdminAuctionListParams,
  approveAdminAuction,
  cancelAdminAuction,
  editAdminAuction,
  exportAdminAuctionsCsv,
  extendAdminAuction,
  fetchAdminAuctionBids,
  fetchAdminAuctions,
  fetchAdminPendingAuctions,
  flagAdminAuction,
  overrideAdminReserveDecision,
  rejectAdminAuction,
} from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/format";
import { AdminTable } from "@/components/admin/admin-table";

const STATUS_OPTIONS: { value: "all" | AuctionStatus; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "pending_review", label: "Pending review" },
  { value: "active", label: "Active" },
  { value: "ended", label: "Ended" },
  { value: "awaiting_payment", label: "Awaiting payment" },
  { value: "escrow_held", label: "Escrow held" },
  { value: "completed", label: "Completed" },
  { value: "reserve_not_met", label: "Reserve not met" },
  { value: "cancelled", label: "Cancelled" },
];

type ViewMode = "all" | "pending";

export default function AdminAuctionsPage() {
  const [items, setItems] = useState<Auction[]>([]);
  const [pagination, setPagination] = useState<PaginatedResponse<Auction>["pagination"] | null>(null);
  const [params, setParams] = useState<AdminAuctionListParams>({ page: 1, limit: 15, status: "all" });
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Auction | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [extendMinutes, setExtendMinutes] = useState(30);
  const [overrideReason, setOverrideReason] = useState("");
  const [exporting, setExporting] = useState(false);
  const [editForm, setEditForm] = useState({
    title: "",
    description: "",
    reservePrice: "",
    buyItNowPrice: "",
    minBidIncrement: "",
    endTime: "",
    images: [] as string[],
  });
  const [flagged, setFlagged] = useState(false);
  const [flagReason, setFlagReason] = useState("");
  const [freezeBidding, setFreezeBidding] = useState(false);
  const [bids, setBids] = useState<
    Array<{ id: string; amount: number; isProxyBid: boolean; isWinningBid: boolean; placedAt: string | null; bidder: { id: string; email?: string | null; name?: string | null } }>
  >([]);
  const [bidsLoading, setBidsLoading] = useState(false);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("all");
  const [filtersInitialized, setFiltersInitialized] = useState(false);
  const searchParams = useSearchParams();
  const bidsRef = useRef<HTMLDivElement | null>(null);
  const reserveRef = useRef<HTMLDivElement | null>(null);
  const [scrollTarget, setScrollTarget] = useState<"bids" | "reserve" | null>(null);

  const statusLabel = useMemo(
    () => STATUS_OPTIONS.find((o) => o.value === params.status)?.label ?? "All statuses",
    [params.status],
  );

  function toLocalInput(value?: string | null) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }

  const {
    data,
    isLoading,
    isError,
  } = useQuery<PaginatedResponse<Auction>>({
    queryKey: ["admin-auctions", params, query, viewMode],
    queryFn: async () => {
      if (viewMode === "pending") {
        const pending = await fetchAdminPendingAuctions();
        const pagination: PaginatedResponse<Auction>["pagination"] = {
          page: 1,
          limit: pending.length || 1,
          total: pending.length,
          totalPages: 1,
        };
        return { items: pending, pagination };
      }
      return fetchAdminAuctions({ ...params, query: query.trim() || undefined });
    },
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (!selected) return;
    setEditForm({
      title: selected.title ?? "",
      description: selected.description ?? "",
      reservePrice: selected.reservePrice !== null && selected.reservePrice !== undefined ? String(selected.reservePrice) : "",
      buyItNowPrice: selected.buyItNowPrice !== null && selected.buyItNowPrice !== undefined ? String(selected.buyItNowPrice) : "",
      minBidIncrement: selected.minBidIncrement !== null && selected.minBidIncrement !== undefined ? String(selected.minBidIncrement) : "",
      endTime: toLocalInput(selected.endTime ?? null),
      images: selected.images && selected.images.length > 0 ? selected.images : [""],
    });
    setFlagged(Boolean(selected.adminFlagged));
    setFreezeBidding(Boolean(selected.freezeBidding));
    setFlagReason(selected.adminFlagReason ?? "");
    setOverrideReason("");
  }, [selected]);

  useEffect(() => {
    if (!selected || !scrollTarget) return;
    const target = scrollTarget === "bids" ? bidsRef.current : reserveRef.current;
    if (!target) return;
    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      setScrollTarget(null);
    });
  }, [selected, scrollTarget]);

  useEffect(() => {
    const response = data;
    if (!response) return;
    setItems(response.items);
    setPagination(response.pagination);
  }, [data]);

  useEffect(() => {
    if (filtersInitialized) return;
    const view = searchParams.get("view");
    const status = searchParams.get("status");
    if (view === "pending") {
      setViewMode("pending");
      setParams({ page: 1, limit: 50, status: "pending_review" });
    } else if (status) {
      setViewMode("all");
      setParams((prev) => ({
        ...prev,
        status: STATUS_OPTIONS.some((opt) => opt.value === status) ? (status as AdminAuctionListParams["status"]) : "all",
        page: 1,
      }));
    }
    setFiltersInitialized(true);
  }, [filtersInitialized, searchParams]);

  const normalizeImages = (images: string[]) => images.map((image) => image.trim()).filter(Boolean);

  const isValidImageUrl = (value: string) => {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:") return false;
      const path = url.pathname.toLowerCase();
      const hasImageExtension = [".jpg", ".jpeg", ".png", ".webp", ".gif"].some((ext) => path.endsWith(ext));
      if (hasImageExtension) return true;
      return url.search.length > 0;
    } catch {
      return false;
    }
  };

  const editState = useMemo(() => {
    const errors: Record<string, string> = {};
    const payload: Record<string, any> = {};
    const title = editForm.title.trim();
    const description = editForm.description.trim();
    const reserveRaw = editForm.reservePrice.trim();
    const buyNowRaw = editForm.buyItNowPrice.trim();
    const minIncrementRaw = editForm.minBidIncrement.trim();
    const normalizedImages = normalizeImages(editForm.images);

    if (!title) errors.title = "Title is required.";
    else if (title.length < 3) errors.title = "Title must be at least 3 characters.";
    else if (title.length > 140) errors.title = "Title is too long.";

    if (!description) errors.description = "Description is required.";
    else if (description.length < 10) errors.description = "Description must be at least 10 characters.";
    else if (description.length > 5000) errors.description = "Description is too long.";

    if (reserveRaw !== "") {
      const reserve = Number(reserveRaw);
      if (!Number.isFinite(reserve) || reserve < 0) errors.reservePrice = "Reserve price must be a valid number.";
    }

    if (buyNowRaw !== "") {
      const buyNow = Number(buyNowRaw);
      if (!Number.isFinite(buyNow) || buyNow < 0) errors.buyItNowPrice = "Buy now price must be a valid number.";
    }

    if (minIncrementRaw !== "") {
      const minIncrement = Number(minIncrementRaw);
      if (!Number.isFinite(minIncrement) || minIncrement < 0) errors.minBidIncrement = "Min bid increment must be a valid number.";
    }

    let endTimeIso: string | null = null;
    if (editForm.endTime) {
      const end = new Date(editForm.endTime);
      if (Number.isNaN(end.getTime())) {
        errors.endTime = "End time must be a valid date.";
      } else if (end.getTime() < Date.now()) {
        errors.endTime = "End time must be in the future.";
      } else {
        endTimeIso = end.toISOString();
      }
    }

    const invalidImage = normalizedImages.find((value) => !isValidImageUrl(value));
    if (invalidImage) errors.images = "Images must be https URLs ending with .jpg/.jpeg/.png/.webp/.gif or signed URLs with query strings.";

    if (selected) {
      if (title && title !== selected.title) payload.title = title;
      if (description && description !== (selected.description ?? "")) payload.description = description;

      if (reserveRaw === "") {
        if (selected.reservePrice !== null && selected.reservePrice !== undefined) payload.reservePrice = null;
      } else {
        const reserve = Number(reserveRaw);
        if (!Number.isNaN(reserve) && reserve !== selected.reservePrice) payload.reservePrice = reserve;
      }

      if (buyNowRaw === "") {
        if (selected.buyItNowPrice !== null && selected.buyItNowPrice !== undefined) payload.buyItNowPrice = null;
      } else {
        const buyNow = Number(buyNowRaw);
        if (!Number.isNaN(buyNow) && buyNow !== selected.buyItNowPrice) payload.buyItNowPrice = buyNow;
      }

      if (minIncrementRaw !== "") {
        const minIncrement = Number(minIncrementRaw);
        if (!Number.isNaN(minIncrement) && minIncrement !== selected.minBidIncrement) payload.minBidIncrement = minIncrement;
      }

      if (endTimeIso) {
        const existingEnd = selected.endTime ? new Date(selected.endTime).toISOString() : null;
        if (endTimeIso !== existingEnd) payload.endTime = endTimeIso;
      }

      const selectedImages = normalizeImages(selected.images ?? []);
      const imagesChanged =
        normalizedImages.length !== selectedImages.length ||
        normalizedImages.some((value, index) => value !== selectedImages[index]);
      if (imagesChanged) payload.images = normalizedImages;
    }

    return {
      errors,
      payload,
      hasErrors: Object.keys(errors).length > 0,
      hasChanges: Object.keys(payload).length > 0,
    };
  }, [editForm, selected]);

  const previewImages = useMemo(() => normalizeImages(editForm.images).filter((value) => isValidImageUrl(value)), [editForm.images]);

  async function handleApprove(id: string) {
    toast.promise(approveAdminAuction(id), {
      loading: "Approving…",
      success: () => {
        setItems((prev) => prev.filter((a) => a.id !== id));
        setSelected(null);
        return "Auction approved";
      },
      error: (err) => err?.message ?? "Approve failed",
    });
  }

  async function handleReject(id: string, reason: string) {
    toast.promise(rejectAdminAuction(id, reason), {
      loading: "Rejecting…",
      success: () => {
        setItems((prev) => prev.filter((a) => a.id !== id));
        setSelected(null);
        setRejectReason("");
        return "Auction rejected";
      },
      error: (err) => err?.message ?? "Reject failed",
    });
  }

  async function handleExtend(id: string, minutes: number) {
    toast.promise(extendAdminAuction(id, minutes), {
      loading: "Extending…",
      success: () => {
        setItems((prev) =>
          prev.map((a) => (a.id === id ? { ...a, endTime: new Date(new Date(a.endTime).getTime() + minutes * 60000).toISOString() } : a)),
        );
        return "Auction extended";
      },
      error: (err) => err?.message ?? "Extend failed",
    });
  }

  async function handleCancel(id: string, reason: string) {
    toast.promise(cancelAdminAuction(id, reason), {
      loading: "Cancelling…",
      success: () => {
        setItems((prev) => prev.filter((a) => a.id !== id));
        setSelected(null);
        return "Auction cancelled";
      },
      error: (err) => err?.message ?? "Cancel failed",
    });
  }

  async function handleEditSave() {
    if (!selected) return;
    if (editState.hasErrors) {
      toast.error("Fix validation errors before saving.");
      return;
    }

    if (!editState.hasChanges) {
      toast.info("No changes to save.");
      return;
    }

    await toast.promise(editAdminAuction(selected.id, editState.payload), {
      loading: "Saving changes…",
      success: (updated) => {
        setItems((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        setSelected(updated);
        return "Auction updated";
      },
      error: (err) => err?.message ?? "Update failed",
    });
  }

  async function handleFlagUpdate(next?: { flagged?: boolean; freezeBidding?: boolean }) {
    if (!selected) return;
    const nextFlagged = next?.flagged ?? flagged;
    const nextFreeze = next?.freezeBidding ?? freezeBidding;
    await toast.promise(flagAdminAuction(selected.id, { flagged: nextFlagged, reason: flagReason.trim() || undefined, freezeBidding: nextFreeze }), {
      loading: "Updating flags…",
      success: (updated) => {
        setItems((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        setSelected(updated);
        return "Flags updated";
      },
      error: (err) => err?.message ?? "Flag update failed",
    });
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const status = viewMode === "pending" ? "pending_review" : params.status ?? "all";
      const blob = await exportAdminAuctionsCsv({ status, q: query.trim() || undefined });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `auctions-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("CSV export ready");
    } catch (err: any) {
      toast.error(err?.message ?? "Export failed");
    } finally {
      setExporting(false);
    }
  }

  async function handleOverrideReserve() {
    if (!selected) return;
    await toast.promise(overrideAdminReserveDecision(selected.id, overrideReason.trim() || undefined), {
      loading: "Overriding reserve…",
      success: (updated) => {
        setItems((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        setSelected(updated);
        return "Reserve overridden";
      },
      error: (err) => err?.message ?? "Override failed",
    });
  }

  async function loadBids(id: string) {
    setBidsLoading(true);
    try {
      const data = await fetchAdminAuctionBids(id);
      setBids(data);
    } catch (err) {
      toast.error("Failed to load bids");
    } finally {
      setBidsLoading(false);
    }
  }

  const columns: ColumnDef<Auction>[] = [
    {
      header: "Title",
      accessorKey: "title",
      cell: ({ row }) => (
        <div className="flex flex-col gap-1">
          <span className="text-[var(--admin-text)] font-semibold text-sm leading-tight">{row.original.title}</span>
          <span className="text-xs text-[var(--admin-muted)]">ID: {row.original.id}</span>
        </div>
      ),
    },
    {
      header: "Seller",
      accessorFn: (row) => row.seller?.email || row.sellerId || "",
      cell: ({ row }) => row.original.seller?.email || row.original.sellerId || "—",
    },
    {
      header: "Status",
      accessorKey: "status",
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-2">
          <span className="admin-pill">{row.original.status ?? "unknown"}</span>
          {row.original.adminFlagged ? <span className="admin-pill is-danger">Flagged</span> : null}
          {row.original.freezeBidding ? <span className="admin-pill">Frozen</span> : null}
        </div>
      ),
    },
    {
      header: "Source",
      accessorKey: "systemAuction",
      cell: ({ row }) => (
        row.original.systemAuction ? (
          <span className="admin-pill is-ghost">System listing</span>
        ) : (
          <span className="admin-pill is-muted">User listing</span>
        )
      ),
    },
    {
      header: "Current",
      accessorKey: "currentPrice",
      cell: ({ row }) => formatCurrency(row.original.currentPrice ?? 0),
    },
    {
      header: "Bids",
      accessorKey: "bidCount",
      cell: ({ row }) => row.original.bidCount ?? 0,
    },
    {
      header: viewMode === "pending" ? "Created" : "Ends",
      accessorFn: (row) => (viewMode === "pending" ? row.createdAt ?? "" : row.endTime ?? ""),
      cell: ({ row }) =>
        viewMode === "pending" ? formatDate(row.original.createdAt ?? null) : formatDate(row.original.endTime),
    },
    {
      header: "Actions",
      id: "actions",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <button
            className="admin-icon-button"
            title="View details"
            aria-label="View details"
            onClick={() => {
              setSelected(row.original);
              void loadBids(row.original.id);
            }}
          >
            <Eye size={14} />
          </button>
          <button
            className="admin-icon-button"
            title="Bid history"
            aria-label="Bid history"
            onClick={() => {
              setSelected(row.original);
              setScrollTarget("bids");
              void loadBids(row.original.id);
            }}
            disabled={(row.original.bidCount ?? 0) === 0}
          >
            <List size={14} />
          </button>
          {row.original.status === "pending_review" ? (
            <>
              <button
                className="admin-icon-button"
                title="Approve"
                aria-label="Approve listing"
                onClick={() => handleApprove(row.original.id)}
              >
                <CheckCircle2 size={14} />
              </button>
              <button
                className="admin-icon-button"
                title="Reject"
                aria-label="Reject listing"
                onClick={() => {
                  setSelected(row.original);
                  setRejectReason("Not enough detail");
                }}
              >
                <XCircle size={14} />
              </button>
            </>
          ) : null}
          <button
            className="admin-icon-button"
            title="Extend auction"
            aria-label="Extend auction"
            onClick={() => {
              setSelected(row.original);
              setExtendMinutes(30);
            }}
          >
            <Clock4 size={14} />
          </button>
          {row.original.status === "reserve_not_met" ? (
            <button
              className="admin-icon-button"
              title="Override reserve decision"
              aria-label="Override reserve decision"
              onClick={() => {
                setSelected(row.original);
                setScrollTarget("reserve");
              }}
            >
              <CheckCircle2 size={14} />
            </button>
          ) : null}
          <button
            className="admin-icon-button"
            title="Cancel auction"
            aria-label="Cancel auction"
            onClick={() => {
              setSelected(row.original);
              setRejectReason("Cancelled by admin");
            }}
          >
            <AlertTriangle size={14} />
          </button>
        </div>
      ),
    },
  ];

  const bidColumns: ColumnDef<typeof bids[number]>[] = [
    {
      header: "Bidder",
      accessorKey: "bidder",
      cell: ({ row }) => row.original.bidder.email || row.original.bidder.name || row.original.bidder.id,
    },
    {
      header: "Amount",
      accessorKey: "amount",
      cell: ({ row }) => formatCurrency(row.original.amount),
    },
    {
      header: "Type",
      accessorKey: "isProxyBid",
      cell: ({ row }) => (row.original.isProxyBid ? "Proxy" : "Manual"),
    },
    {
      header: "Winning",
      accessorKey: "isWinningBid",
      cell: ({ row }) => (row.original.isWinningBid ? "Yes" : "No"),
    },
    {
      header: "Placed",
      accessorKey: "placedAt",
      cell: ({ row }) => formatDate(row.original.placedAt),
    },
  ];

  return (
    <div className="admin-section">
      <div className="admin-card" style={{ gap: 12 }}>
        <div className="flex items-center justify-between gap-3">
          <div className="admin-header-left" style={{ gap: 2 }}>
            <div className="admin-page-kicker">Auctions</div>
            <div className="admin-page-title">Full list & actions</div>
            {pendingCount !== null ? (
              <div className="admin-feed-meta">{pendingCount} pending approvals</div>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <div className="admin-icon-button" aria-hidden>
              <Filter size={14} />
            </div>
            <button
              className="admin-icon-button"
              aria-label="Export CSV"
              title="Export CSV"
              onClick={handleExportCsv}
              disabled={exporting}
            >
              <Download size={14} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-8">
          <div className="admin-segmented">
            <button
              className={viewMode === "all" ? "active" : ""}
              onClick={() => {
                setViewMode("all");
                setParams((p) => ({ ...p, page: 1 }));
              }}
            >
              All
            </button>
            <button
              className={viewMode === "pending" ? "active" : ""}
              onClick={() => {
                setViewMode("pending");
                setParams({ page: 1, limit: 50, status: "pending_review" });
              }}
            >
              Pending
            </button>
          </div>

          <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
            <SearchIcon size={14} />
            <input
              className="admin-input"
              style={{ width: 260 }}
              placeholder="Search titles or IDs"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          {viewMode === "all" ? (
            <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
              Status
              <select
                className="admin-input"
                style={{ width: 200 }}
                value={params.status ?? "all"}
                onChange={(e) => setParams((p) => ({ ...p, status: e.target.value as AdminAuctionListParams["status"], page: 1 }))}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      </div>

      <motion.div
        className="admin-card"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
      >
        {isError ? (
          <div className="admin-feed-meta flex items-center gap-2" style={{ paddingBottom: 12 }}>
            <AlertTriangle size={14} /> Unable to load auctions right now.
          </div>
        ) : null}
        <AdminTable
          data={items}
          columns={columns}
          emptyMessage={
            isLoading
              ? "Loading auctions…"
              : isError
                ? "Unable to load auctions."
                : viewMode === "pending"
                  ? "No pending auctions."
                  : `No auctions found for ${statusLabel.toLowerCase()}.`
          }
        />

        {pagination && (
          <div className="flex items-center justify-between mt-3 text-sm text-[var(--admin-muted)]">
            <span>
              Page {pagination.page} of {pagination.totalPages} · {pagination.total} auctions
            </span>
            <div className="flex items-center gap-2">
              <button
                className="admin-icon-button"
                disabled={pagination.page <= 1}
                onClick={() => setParams((p) => ({ ...p, page: Math.max(1, (p.page ?? 1) - 1) }))}
              >
                Prev
              </button>
              <button
                className="admin-icon-button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setParams((p) => ({ ...p, page: (p.page ?? 1) + 1 }))}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </motion.div>

      {selected ? (
        <div className="admin-drawer" role="dialog" aria-modal="true">
          <button className="sr-only" aria-label="Close drawer" onClick={() => setSelected(null)} />
          <div onClick={() => setSelected(null)} />
          <motion.div
            className="admin-drawer-panel"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
          >
            <div className="admin-drawer-header">
              <div>
                <div className="admin-drawer-title">{selected.title}</div>
                <div className="admin-drawer-meta">ID: {selected.id}</div>
              </div>
              <button className="admin-icon-button" aria-label="Close" onClick={() => setSelected(null)}>
                <XCircle size={14} />
              </button>
            </div>

            <div className="admin-drawer-body">
              <div className="admin-feed-meta">Seller: {selected.seller?.email || selected.sellerId || "—"}</div>
              <div className="admin-feed-meta">
                Status: <span className="admin-pill">{selected.status ?? "unknown"}</span>
              </div>
              <div className="admin-feed-meta">Current price: {formatCurrency(selected.currentPrice ?? 0)}</div>
              <div className="admin-feed-meta">
                Reserve: {selected.reservePrice ? formatCurrency(selected.reservePrice) : "—"}
              </div>
              <div className="admin-feed-meta">Ends: {formatDate(selected.endTime)}</div>
              <div className="admin-feed-meta">Flagged: {selected.adminFlagged ? "Yes" : "No"}</div>
              {selected.adminFlagReason ? <div className="admin-feed-meta">Flag reason: {selected.adminFlagReason}</div> : null}
              {selected.freezeBidding ? <div className="admin-feed-meta">Bidding frozen</div> : null}
              <div className="admin-feed-meta">Bids: {selected.bidCount ?? 0}</div>
              <div className="admin-feed-meta">Extend by (minutes)</div>
              <input
                type="number"
                min={1}
                max={1440}
                className="admin-input"
                value={extendMinutes}
                onChange={(e) => setExtendMinutes(Number(e.target.value))}
                style={{ width: 120, marginTop: 4 }}
              />
              <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)] mt-2">
                Cancel / Reject reason
                <textarea
                  className="admin-input"
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Reason for rejection or cancellation"
                />
              </label>

              <div className="admin-section" style={{ gap: 10, marginTop: 12 }}>
                <div className="admin-header-left" style={{ gap: 2 }}>
                  <div className="admin-page-kicker">Edit listing</div>
                  <div className="admin-feed-meta">Update key details</div>
                </div>
                <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)]">
                  Title
                  <input
                    className={editState.errors.title ? "admin-input is-invalid" : "admin-input"}
                    value={editForm.title}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, title: e.target.value }))}
                  />
                  {editState.errors.title ? <span className="admin-field-error">{editState.errors.title}</span> : null}
                </label>
                <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)]">
                  Description
                  <textarea
                    className={editState.errors.description ? "admin-input is-invalid" : "admin-input"}
                    rows={3}
                    value={editForm.description}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, description: e.target.value }))}
                  />
                  {editState.errors.description ? <span className="admin-field-error">{editState.errors.description}</span> : null}
                </label>
                <div className="flex flex-col gap-2 text-sm text-[var(--admin-muted)]">
                  <div className="flex items-center justify-between">
                    <span>Images</span>
                    <button
                      className="admin-icon-button"
                      type="button"
                      aria-label="Add image"
                      title="Add image"
                      onClick={() => setEditForm((prev) => ({ ...prev, images: [...prev.images, ""] }))}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <div className="flex flex-col gap-2">
                    {editForm.images.map((image, index) => (
                      <div key={`image-${index}`} className="flex items-center gap-2">
                        <input
                          className={editState.errors.images ? "admin-input is-invalid" : "admin-input"}
                          value={image}
                          placeholder="https://..."
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              images: prev.images.map((value, idx) => (idx === index ? e.target.value : value)),
                            }))
                          }
                        />
                        <button
                          className="admin-icon-button"
                          type="button"
                          aria-label="Remove image"
                          title="Remove image"
                          onClick={() =>
                            setEditForm((prev) => ({
                              ...prev,
                              images: prev.images.filter((_, idx) => idx !== index),
                            }))
                          }
                        >
                          <XCircle size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                  {previewImages.length > 0 ? (
                    <div className="admin-image-grid">
                      {previewImages.map((src) => (
                        <div key={src} className="admin-image-thumb">
                          <img src={src} alt="Listing image preview" loading="lazy" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className="admin-feed-meta">No valid preview images yet.</span>
                  )}
                  {editState.errors.images ? <span className="admin-field-error">{editState.errors.images}</span> : null}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)]">
                    Reserve price
                    <input
                      className={editState.errors.reservePrice ? "admin-input is-invalid" : "admin-input"}
                      value={editForm.reservePrice}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, reservePrice: e.target.value }))}
                    />
                    {editState.errors.reservePrice ? <span className="admin-field-error">{editState.errors.reservePrice}</span> : null}
                  </label>
                  <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)]">
                    Buy now price
                    <input
                      className={editState.errors.buyItNowPrice ? "admin-input is-invalid" : "admin-input"}
                      value={editForm.buyItNowPrice}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, buyItNowPrice: e.target.value }))}
                    />
                    {editState.errors.buyItNowPrice ? <span className="admin-field-error">{editState.errors.buyItNowPrice}</span> : null}
                  </label>
                  <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)]">
                    Min bid increment
                    <input
                      className={editState.errors.minBidIncrement ? "admin-input is-invalid" : "admin-input"}
                      value={editForm.minBidIncrement}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, minBidIncrement: e.target.value }))}
                    />
                    {editState.errors.minBidIncrement ? <span className="admin-field-error">{editState.errors.minBidIncrement}</span> : null}
                  </label>
                  <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)]">
                    End time
                    <input
                      type="datetime-local"
                      className={editState.errors.endTime ? "admin-input is-invalid" : "admin-input"}
                      value={editForm.endTime}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, endTime: e.target.value }))}
                    />
                    {editState.errors.endTime ? <span className="admin-field-error">{editState.errors.endTime}</span> : null}
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    className="admin-icon-button"
                    aria-label="Save edits"
                    title="Save edits"
                    onClick={handleEditSave}
                    disabled={editState.hasErrors || !editState.hasChanges}
                  >
                    <Pencil size={14} />
                  </button>
                  {editState.hasErrors ? <span className="admin-field-error">Fix validation errors to save.</span> : null}
                </div>
              </div>

              <div className="admin-section" style={{ gap: 10 }}>
                <div className="admin-header-left" style={{ gap: 2 }}>
                  <div className="admin-page-kicker">Flag & freeze</div>
                  <div className="admin-feed-meta">Investigations and bidding control</div>
                </div>
                <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
                  <input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} />
                  Flag this listing
                </label>
                <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
                  <input type="checkbox" checked={freezeBidding} onChange={(e) => setFreezeBidding(e.target.checked)} />
                  Freeze bidding
                </label>
                <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)]">
                  Reason
                  <input
                    className="admin-input"
                    value={flagReason}
                    onChange={(e) => setFlagReason(e.target.value)}
                    placeholder="Reason for flag or freeze"
                  />
                </label>
                <div className="flex items-center gap-2">
                  <button className="admin-icon-button" aria-label="Update flags" title="Update flags" onClick={() => handleFlagUpdate()}>
                    <Flag size={14} />
                  </button>
                  <button
                    className="admin-icon-button"
                    aria-label="Toggle freeze"
                    title="Toggle freeze"
                    onClick={() => {
                      const nextFreeze = !freezeBidding;
                      setFreezeBidding(nextFreeze);
                      void handleFlagUpdate({ freezeBidding: nextFreeze });
                    }}
                  >
                    <Pause size={14} />
                  </button>
                </div>
              </div>
              <div className="admin-section" style={{ gap: 10, marginTop: 12 }} ref={bidsRef}>
                <div className="admin-header-left" style={{ gap: 2 }}>
                  <div className="admin-page-kicker">Bid history</div>
                  <div className="admin-feed-meta">{bids.length} bids total</div>
                </div>
                <div className="flex items-center gap-2">
                  <button className="admin-icon-button" aria-label="Refresh bids" title="Refresh bids" onClick={() => loadBids(selected.id)}>
                    <Eye size={14} />
                  </button>
                  {bidsLoading ? <span className="admin-feed-meta">Loading bids…</span> : null}
                </div>
                <AdminTable
                  data={bids}
                  columns={bidColumns}
                  emptyMessage={bidsLoading ? "Loading bids…" : "No bids found."}
                />
              </div>

              {selected.status === "reserve_not_met" ? (
                <div className="admin-section" style={{ gap: 10 }} ref={reserveRef}>
                  <div className="admin-header-left" style={{ gap: 2 }}>
                    <div className="admin-page-kicker">Reserve override</div>
                    <div className="admin-feed-meta">Force proceed after the decision window</div>
                  </div>
                  <div className="admin-feed-meta">Decision window enforced by the backend (48h by default).</div>
                  <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)]">
                    Reason (optional)
                    <input
                      className="admin-input"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Reason for overriding reserve"
                    />
                  </label>
                  <div className="flex items-center gap-2">
                    <button className="admin-icon-button" aria-label="Override reserve" title="Override reserve" onClick={handleOverrideReserve}>
                      <CheckCircle2 size={14} />
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <button className="admin-icon-button" aria-label="Approve" title="Approve" onClick={() => handleApprove(selected.id)}>
                <CheckCircle2 size={14} />
              </button>
              <button
                className="admin-icon-button"
                aria-label="Reject"
                title="Reject"
                onClick={() => handleReject(selected.id, rejectReason || "Insufficient detail")}
              >
                <XCircle size={14} />
              </button>
              <button
                className="admin-icon-button"
                aria-label="Extend auction"
                title="Extend auction"
                onClick={() => handleExtend(selected.id, extendMinutes)}
              >
                <Clock4 size={14} />
              </button>
              <button
                className="admin-icon-button"
                aria-label="Cancel auction"
                title="Cancel auction"
                onClick={() => handleCancel(selected.id, rejectReason || "Cancelled by admin")}
              >
                <AlertTriangle size={14} />
              </button>
            </div>
          </motion.div>
        </div>
      ) : null}
    </div>
  );
}
