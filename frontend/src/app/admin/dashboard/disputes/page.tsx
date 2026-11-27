"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Eye, Filter, Gavel, Search as SearchIcon, Shield, Timer, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  type AdminDispute,
  type AdminDisputeListItem,
  closeDispute,
  escalateDispute,
  fetchAdminDispute,
  fetchAdminDisputes,
  requestInfoForDispute,
  ruleAdminDispute,
} from "@/lib/api-admin-disputes";
import { AdminTable } from "@/components/admin/admin-table";

type StatusFilter = "all" | "open" | "under_review" | "resolved" | "escalated";

export default function AdminDisputesPage() {
  const [items, setItems] = useState<AdminDisputeListItem[]>([]);
  const [pagination, setPagination] = useState<{ page: number; limit: number; total: number; totalPages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AdminDispute | null>(null);
  const [selectedLoading, setSelectedLoading] = useState(false);
  const [notes, setNotes] = useState("");
  const [filtersInitialized, setFiltersInitialized] = useState(false);
  const searchParams = useSearchParams();

  const params = useMemo(
    () => ({ page, limit: 15, status: status === "all" ? undefined : status, search: query.trim() || undefined }),
    [page, status, query],
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchAdminDisputes(params);
        if (!cancelled) {
          setItems(data.items);
          setPagination(data.pagination);
        }
      } catch (err) {
        if (!cancelled) setError("Unable to load disputes right now.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [params]);

  useEffect(() => {
    if (filtersInitialized) return;
    const nextStatus = searchParams.get("status") as StatusFilter | null;
    if (nextStatus && ["open", "under_review", "resolved", "escalated", "all"].includes(nextStatus)) {
      setStatus(nextStatus);
      setPage(1);
    }
    setFiltersInitialized(true);
  }, [filtersInitialized, searchParams]);

  async function openDispute(id: string) {
    setSelectedLoading(true);
    try {
      const data = await fetchAdminDispute(id);
      setSelected(data);
      setNotes("");
    } catch (err) {
      toast.error("Failed to load dispute");
    } finally {
      setSelectedLoading(false);
    }
  }

  const actionWrapper = (promise: Promise<any>, message: string) =>
    toast.promise(promise, {
      loading: `${message}...`,
      success: `${message} complete`,
      error: (err) => err?.message ?? `${message} failed`,
    });

  const columns: ColumnDef<AdminDisputeListItem>[] = [
    {
      header: "Reason",
      accessorKey: "reason",
      cell: ({ row }) => (
        <div className="flex flex-col gap-1">
          <span className="text-[var(--admin-text)] font-semibold text-sm leading-tight">{row.original.reason}</span>
          <span className="text-xs text-[var(--admin-muted)]">ID: {row.original.id}</span>
        </div>
      ),
    },
    {
      header: "Status",
      accessorKey: "status",
      cell: ({ row }) => <span className="admin-pill">{row.original.status ?? "unknown"}</span>,
    },
    {
      header: "Role",
      accessorKey: "raisedByRole",
      cell: ({ row }) => row.original.raisedByRole,
    },
    {
      header: "Auction",
      accessorKey: "auctionId",
      cell: ({ row }) => row.original.auctionId,
    },
    {
      header: "Created",
      accessorKey: "createdAt",
      cell: ({ row }) => formatDate(row.original.createdAt),
    },
    {
      header: "Actions",
      id: "actions",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <button className="admin-icon-button" title="View" aria-label="View" onClick={() => openDispute(row.original.id)}>
            <Eye size={14} />
          </button>
          <button
            className="admin-icon-button"
            title="Resolve"
            aria-label="Resolve"
            onClick={() => actionWrapper(ruleAdminDispute(row.original.id, "buyer"), "Resolve (buyer)")}
          >
            <CheckCircle2 size={14} />
          </button>
          <button
            className="admin-icon-button"
            title="Escalate"
            aria-label="Escalate"
            onClick={() => actionWrapper(escalateDispute(row.original.id), "Escalate")}
          >
            <Shield size={14} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="admin-section">
      <div className="admin-card" style={{ gap: 12 }}>
        <div className="flex items-center justify-between gap-3">
          <div className="admin-header-left" style={{ gap: 2 }}>
            <div className="admin-page-kicker">Disputes</div>
            <div className="admin-page-title">Queue & resolution</div>
          </div>
          <div className="flex items-center gap-2">
            <div className="admin-icon-button" aria-hidden>
              <Filter size={14} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-8">
          <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
            <SearchIcon size={14} />
            <input
              className="admin-input"
              style={{ width: 260 }}
              placeholder="Search reason, ID, auction"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
            Status
            <select
              className="admin-input"
              style={{ width: 180 }}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as StatusFilter);
                setPage(1);
              }}
            >
              <option value="all">All</option>
              <option value="open">Open</option>
              <option value="under_review">Under review</option>
              <option value="escalated">Escalated</option>
              <option value="resolved">Resolved</option>
            </select>
          </label>
        </div>
      </div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        {error ? (
          <div className="admin-feed-meta flex items-center gap-2" style={{ paddingBottom: 12 }}>
            <AlertTriangle size={14} /> {error}
          </div>
        ) : null}
        <AdminTable
          data={items}
          columns={columns}
          emptyMessage={loading ? "Loading disputes..." : error ? "Unable to load disputes." : "No disputes found."}
        />

        {pagination && (
          <div className="flex items-center justify-between mt-3 text-sm text-[var(--admin-muted)]">
            <span>
              Page {pagination.page} of {pagination.totalPages} - {pagination.total} disputes
            </span>
            <div className="flex items-center gap-2">
              <button className="admin-icon-button" disabled={pagination.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Prev
              </button>
              <button className="admin-icon-button" disabled={pagination.page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}>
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
          <motion.div className="admin-drawer-panel" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }}>
            <div className="admin-drawer-header">
              <div>
                <div className="admin-drawer-title">{selected.reason}</div>
                <div className="admin-drawer-meta">ID: {selected.id}</div>
              </div>
              <button className="admin-icon-button" aria-label="Close" onClick={() => setSelected(null)}>
                <XCircle size={14} />
              </button>
            </div>

            <div className="admin-drawer-body">
              <div className="admin-feed-meta">
                Status: <span className="admin-pill">{selected.status ?? "unknown"}</span>
              </div>
              <div className="admin-feed-meta">Role: {selected.raisedByRole}</div>
              <div className="admin-feed-meta">Auction: {selected.auction?.title || selected.auctionId}</div>
              <div className="admin-feed-meta">Transaction: {selected.transactionId}</div>
              <div className="admin-feed-meta">
                Raised by: {selected.raisedBy?.email || selected.raisedBy?.name || selected.raisedBy?.id || "-"}
              </div>
              <div className="admin-feed-meta">Created: {formatDate(selected.createdAt)}</div>
              <div className="admin-feed-meta">Description: {selected.description || "-"}</div>
              {selected.evidence?.length ? (
                <div className="admin-feed-meta">Evidence: {selected.evidence.join(", ")}</div>
              ) : null}
              {selected.transaction ? (
                <div className="admin-feed-meta">
                  Transaction: {formatCurrency(selected.transaction.grossAmount)} - Status {selected.transaction.status ?? "unknown"}
                </div>
              ) : null}
              {selected.escrowRecords?.length ? (
                <div className="admin-feed-meta">
                  Escrow records: {selected.escrowRecords.length}, latest status{" "}
                  {selected.escrowRecords[selected.escrowRecords.length - 1].status ?? "unknown"}.
                </div>
              ) : null}
              <label className="flex flex-col gap-2 text-sm text-[var(--admin-muted)] mt-2">
                Notes
                <textarea
                  className="admin-input"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Decision notes / next steps"
                />
              </label>
              <div className="admin-case-section">
                <p className="admin-case-title">Case timeline</p>
                {selected.timeline?.length ? (
                  <div className="admin-timeline">
                    {selected.timeline.map((entry) => (
                      <div key={entry.id} className="admin-timeline-item">
                        <div className="admin-timeline-meta">
                          <span className="admin-timeline-time">{formatDate(entry.time)}</span>
                          <span className="admin-timeline-label">{entry.label}</span>
                        </div>
                        <p className="admin-timeline-detail">{entry.detail}</p>
                        {entry.actor ? <p className="admin-timeline-actor">By {entry.actor}</p> : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="admin-feed-meta">No timeline events yet.</p>
                )}
              </div>
              <div className="admin-case-section">
                <p className="admin-case-title">Conversation</p>
                {selected.messages?.length ? (
                  <div className="admin-message-thread">
                    {selected.messages.map((message) => (
                      <div key={message.id} className={`admin-message ${message.isSystem ? "admin-message--system" : ""}`}>
                        <div className="admin-message-header">
                          <span className="admin-message-author">
                            {message.sender?.name ?? message.sender?.email ?? "System"}
                          </span>
                          <span className="admin-message-time">{formatDate(message.createdAt)}</span>
                        </div>
                        <p className="admin-message-content">{message.content ?? "Attachment sent"}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="admin-feed-meta">No messages for this dispute yet.</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                className="admin-icon-button"
                aria-label="Request info"
                title="Request info"
                onClick={() => actionWrapper(requestInfoForDispute(selected.id, notes || "More detail required"), "Request info")}
              >
                <Timer size={14} />
              </button>
              <button
                className="admin-icon-button"
                aria-label="Rule buyer"
                title="Rule buyer"
                onClick={() => actionWrapper(ruleAdminDispute(selected.id, "buyer", notes), "Rule buyer")}
              >
                <CheckCircle2 size={14} />
              </button>
              <button
                className="admin-icon-button"
                aria-label="Rule seller"
                title="Rule seller"
                onClick={() => actionWrapper(ruleAdminDispute(selected.id, "seller", notes), "Rule seller")}
              >
                <Gavel size={14} />
              </button>
              <button
                className="admin-icon-button"
                aria-label="Escalate"
                title="Escalate"
                onClick={() => actionWrapper(escalateDispute(selected.id), "Escalate")}
              >
                <Shield size={14} />
              </button>
              <button
                className="admin-icon-button"
                aria-label="Close"
                title="Close"
                onClick={() => actionWrapper(closeDispute(selected.id, notes), "Close")}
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
