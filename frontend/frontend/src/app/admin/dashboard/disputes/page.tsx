"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Eye, Filter, Gavel, Search as SearchIcon, Shield, Timer } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  AdminDispute,
  AdminDisputeListItem,
  closeDispute,
  escalateDispute,
  fetchAdminDispute,
  fetchAdminDisputes,
  requestInfoForDispute,
  ruleAdminDispute,
} from "@/lib/api-admin-disputes";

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

  const params = useMemo(() => ({ page, limit: 15, status: status === "all" ? undefined : status, search: query.trim() || undefined }), [page, status, query]);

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
      loading: `${message}…`,
      success: `${message} complete`,
      error: (err) => err?.message ?? `${message} failed`,
    });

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

      <motion.div
        className="admin-card"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
      >
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th style={{ width: "32%" }}>Reason</th>
                <th>Status</th>
                <th>Role</th>
                <th>Auction</th>
                <th>Created</th>
                <th style={{ width: 140 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={6} style={{ padding: "14px 8px", color: "var(--admin-muted)" }}>
                    Loading disputes…
                  </td>
                </tr>
              )}
              {!loading && error && (
                <tr>
                  <td colSpan={6} style={{ padding: "14px 8px", color: "var(--admin-muted)" }}>
                    <div className="flex items-center gap-2">
                      <AlertTriangle size={14} /> {error}
                    </div>
                  </td>
                </tr>
              )}
              {!loading && !error && items.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: "14px 8px", color: "var(--admin-muted)" }}>
                    No disputes found.
                  </td>
                </tr>
              )}
              {!loading &&
                !error &&
                items.map((d) => (
                  <tr key={d.id} className="data-table-row">
                    <td className="data-table-cell">
                      <div className="flex flex-col gap-1">
                        <span className="text-[var(--admin-text)] font-semibold text-sm leading-tight">{d.reason}</span>
                        <span className="text-xs text-[var(--admin-muted)]">ID: {d.id}</span>
                      </div>
                    </td>
                    <td className="data-table-cell">
                      <span className="admin-pill">{d.status ?? "unknown"}</span>
                    </td>
                    <td className="data-table-cell">{d.raisedByRole}</td>
                    <td className="data-table-cell">{d.auctionId}</td>
                    <td className="data-table-cell">{formatDate(d.createdAt)}</td>
                    <td className="data-table-cell">
                      <div className="flex items-center gap-2">
                        <button
                          className="admin-icon-button"
                          title="View"
                          aria-label="View"
                          onClick={() => openDispute(d.id)}
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          className="admin-icon-button"
                          title="Resolve"
                          aria-label="Resolve"
                          onClick={() => actionWrapper(ruleAdminDispute(d.id, "buyer"), "Resolve (buyer)")}
                        >
                          <CheckCircle2 size={14} />
                        </button>
                        <button
                          className="admin-icon-button"
                          title="Escalate"
                          aria-label="Escalate"
                          onClick={() => actionWrapper(escalateDispute(d.id), "Escalate")}
                        >
                          <Shield size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {pagination && (
          <div className="flex items-center justify-between mt-3 text-sm text-[var(--admin-muted)]">
            <span>
              Page {pagination.page} of {pagination.totalPages} · {pagination.total} disputes
            </span>
            <div className="flex items-center gap-2">
              <button className="admin-icon-button" disabled={pagination.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Prev
              </button>
              <button className="admin-icon-button" disabled={pagination.page >= pagination.totalPages} onClick={() => setPage((p) => p + 1))}>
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
                <div className="admin-drawer-title">{selected.reason}</div>
                <div className="admin-drawer-meta">ID: {selected.id}</div>
              </div>
              <button className="admin-icon-button" aria-label="Close" onClick={() => setSelected(null)}>
                <XCircle size={14} />
              </button>
            </div>

            <div className="admin-drawer-body">
              <div className="admin-feed-meta">Status: <span className="admin-pill">{selected.status ?? "unknown"}</span></div>
              <div className="admin-feed-meta">Role: {selected.raisedByRole}</div>
              <div className="admin-feed-meta">Auction: {selected.auction?.title || selected.auctionId}</div>
              <div className="admin-feed-meta">Transaction: {selected.transactionId}</div>
              <div className="admin-feed-meta">Raised by: {selected.raisedBy?.email || selected.raisedBy?.name || selected.raisedBy?.id || "—"}</div>
              <div className="admin-feed-meta">Created: {formatDate(selected.createdAt)}</div>
              <div className="admin-feed-meta">Description: {selected.description || "—"}</div>
              {selected.evidence?.length ? <div className="admin-feed-meta">Evidence: {selected.evidence.join(", ")}</div> : null}
              {selected.transaction ? (
                <div className="admin-feed-meta">
                  Transaction: {formatCurrency(selected.transaction.grossAmount)} · Status {selected.transaction.status ?? "unknown"}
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
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button className="admin-icon-button" aria-label="Request info" title="Request info" onClick={() => actionWrapper(requestInfoForDispute(selected.id, notes || "More detail required"), "Request info")}>
                <Timer size={14} />
              </button>
              <button className="admin-icon-button" aria-label="Rule buyer" title="Rule buyer" onClick={() => actionWrapper(ruleAdminDispute(selected.id, "buyer", notes), "Rule buyer")}>
                <CheckCircle2 size={14} />
              </button>
              <button className="admin-icon-button" aria-label="Rule seller" title="Rule seller" onClick={() => actionWrapper(ruleAdminDispute(selected.id, "seller", notes), "Rule seller")}>
                <Gavel size={14} />
              </button>
              <button className="admin-icon-button" aria-label="Escalate" title="Escalate" onClick={() => actionWrapper(escalateDispute(selected.id), "Escalate")}>
                <Shield size={14} />
              </button>
              <button className="admin-icon-button" aria-label="Close" title="Close" onClick={() => actionWrapper(closeDispute(selected.id, notes), "Close")}>
                <AlertTriangle size={14} />
              </button>
            </div>
          </motion.div>
        </div>
      ) : null}
    </div>
  );
}
