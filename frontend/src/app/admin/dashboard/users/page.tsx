"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Ban, CheckCircle2, Download, Eye, Filter, Pause, Play, RotateCcw, Search as SearchIcon, Shield, ShieldCheck, User, UserMinus, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import type { PaginatedResponse } from "@/types/auction";
import type { AdminUserItem } from "@/lib/api";
import {
  banAdminUser,
  exportAdminUsersCsv,
  fetchAdminUserProfile,
  fetchAdminUserSummary,
  fetchAdminUsers,
  impersonateAdminUser,
  resetAdminUserBidLimit,
  suspendAdminUser,
  unbanAdminUser,
  unsuspendAdminUser,
  updateAdminUserRoles,
  verifyAdminUser,
  warnAdminUser,
} from "@/lib/api-admin-users";
import { formatCurrency, formatDate } from "@/lib/format";
import { AdminTable } from "@/components/admin/admin-table";
import type { AdminUserProfile } from "@/lib/api-admin-users";

type RoleFilter = "all" | "buyer" | "seller" | "admin";
type StatusFilter = "all" | "verified" | "unverified" | "banned" | "suspended" | "active";

function truncateText(value: string | null, max = 80) {
  if (!value) return "—";
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export default function AdminUsersPage() {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<RoleFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AdminUserItem[]>([]);
  const [selected, setSelected] = useState<AdminUserItem | null>(null);
  const [summary, setSummary] = useState<{ auctions: number; bids: number; disputes: number } | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [profile, setProfile] = useState<AdminUserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const params = useMemo(() => {
    const p: any = { page, limit: 15 };
    if (role !== "all") p.role = role;
    if (status === "verified") p.verified = "true";
    if (status === "unverified") p.verified = "false";
    if (status === "banned") p.banned = "true";
    if (status === "suspended") p.suspended = "true";
    if (status === "active") {
      p.banned = "false";
      p.suspended = "false";
    }
    return p;
  }, [page, role, status]);
  const {
    data,
    isLoading,
    isError,
  } = useQuery<PaginatedResponse<AdminUserItem>>({
    queryKey: ["admin-users", params, query],
    queryFn: () => fetchAdminUsers({ ...params, search: query.trim() || undefined }),
    placeholderData: keepPreviousData,
  });

  const pagination = data?.pagination ?? null;

  useEffect(() => {
    setItems(data?.items ?? []);
  }, [data?.items]);

  async function loadSummary(id: string) {
    setSummaryLoading(true);
    try {
      const data = await fetchAdminUserSummary(id);
      setSummary(data);
    } catch {
      toast.error("Failed to load summary");
    } finally {
      setSummaryLoading(false);
    }
  }

  async function loadProfile(id: string) {
    setProfileLoading(true);
    setProfileError(null);
    try {
      const data = await fetchAdminUserProfile(id, 10);
      setProfile(data);
    } catch (err: any) {
      setProfileError(err?.message ?? "Failed to load profile");
    } finally {
      setProfileLoading(false);
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const blob = await exportAdminUsersCsv({
        role,
        search: query.trim() || undefined,
        verified: status === "verified" ? "true" : status === "unverified" ? "false" : undefined,
        banned: status === "banned" ? "true" : status === "active" ? "false" : undefined,
        suspended: status === "suspended" ? "true" : status === "active" ? "false" : undefined,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `users-${new Date().toISOString().slice(0, 10)}.csv`;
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

  async function handleImpersonate(user: AdminUserItem) {
    const reason = window.prompt("Reason for view-as (optional)", "");
    try {
      const data = await impersonateAdminUser(user.id, reason || undefined);
      localStorage.setItem("kwacha_impersonation_token", data.token);
      localStorage.setItem("kwacha_impersonation_user", JSON.stringify({ id: data.user.id, email: data.user.email, name: data.user.name }));
      window.open("/", "_blank");
      toast.success("View-as session started in new tab");
    } catch (err: any) {
      toast.error(err?.message ?? "Impersonation failed");
    }
  }

  async function handleVerify(id: string) {
    toast.promise(verifyAdminUser(id), {
      loading: "Verifying…",
      success: () => {
        setItems((prev) => prev.map((u) => (u.id === id ? { ...u, isVerified: true } : u)));
        return "User verified";
      },
      error: (err) => err?.message ?? "Verify failed",
    });
  }

  async function handleBan(id: string) {
    const reason = "Policy violation";
    toast.promise(banAdminUser(id, reason), {
      loading: "Banning…",
      success: () => {
        setItems((prev) => prev.map((u) => (u.id === id ? { ...u, isBanned: true } : u)));
        return "User banned";
      },
      error: (err) => err?.message ?? "Ban failed",
    });
  }

  async function handleUnban(id: string) {
    toast.promise(unbanAdminUser(id), {
      loading: "Unbanning…",
      success: () => {
        setItems((prev) => prev.map((u) => (u.id === id ? { ...u, isBanned: false } : u)));
        return "User unbanned";
      },
      error: (err) => err?.message ?? "Unban failed",
    });
  }

  async function handleWarn(id: string) {
    toast.promise(warnAdminUser(id, "Please review marketplace policies."), {
      loading: "Sending warning…",
      success: "Warning sent",
      error: (err) => err?.message ?? "Warning failed",
    });
  }

  async function handleResetBidLimit(id: string) {
    toast.promise(resetAdminUserBidLimit(id), {
      loading: "Resetting…",
      success: "Bid limit reset",
      error: (err) => err?.message ?? "Reset failed",
    });
  }

  async function handleToggleAdminRole(user: AdminUserItem) {
    const isAdmin = user.roles.includes("admin");
    const targetRoles = isAdmin ? user.roles.filter((role) => role !== "admin") : [...user.roles, "admin"];
    await toast.promise(updateAdminUserRoles(user.id, targetRoles), {
      loading: isAdmin ? "Removing admin…" : "Granting admin…",
      success: isAdmin ? "Admin role removed" : "Admin role granted",
      error: (err) => err?.message ?? "Update roles failed",
    });
    setItems((prev) =>
      prev.map((u) => (u.id === user.id ? { ...u, roles: targetRoles } : u)),
    );
    if (selected?.id === user.id) {
      setSelected((prev) => (prev ? { ...prev, roles: targetRoles } : prev));
    }
  }

  async function handleSuspend(id: string) {
    const hoursRaw = window.prompt("Suspend duration (hours)", "24");
    if (!hoursRaw) return;
    const durationHours = Number(hoursRaw);
    if (!Number.isFinite(durationHours) || durationHours <= 0) {
      toast.error("Enter a valid duration in hours.");
      return;
    }
    const reason = window.prompt("Reason for suspension", "Policy violation");
    if (!reason || !reason.trim()) {
      toast.error("Reason required.");
      return;
    }
    await toast.promise(suspendAdminUser(id, durationHours, reason.trim()), {
      loading: "Suspending…",
      success: () => {
        const until = new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString();
        setItems((prev) =>
          prev.map((u) =>
            u.id === id ? { ...u, isSuspended: true, suspendedUntil: until, suspensionReason: reason.trim() } : u,
          ),
        );
        if (selected?.id === id) {
          setSelected((prev) => (prev ? { ...prev, isSuspended: true, suspendedUntil: until, suspensionReason: reason.trim() } : prev));
        }
        return "User suspended";
      },
      error: (err) => err?.message ?? "Suspend failed",
    });
  }

  async function handleUnsuspend(id: string) {
    await toast.promise(unsuspendAdminUser(id), {
      loading: "Lifting suspension…",
      success: () => {
        setItems((prev) =>
          prev.map((u) => (u.id === id ? { ...u, isSuspended: false, suspendedUntil: null, suspensionReason: null } : u)),
        );
        if (selected?.id === id) {
          setSelected((prev) => (prev ? { ...prev, isSuspended: false, suspendedUntil: null, suspensionReason: null } : prev));
        }
        return "Suspension lifted";
      },
      error: (err) => err?.message ?? "Unsuspend failed",
    });
  }

  const columns = useMemo<ColumnDef<AdminUserItem>[]>(
    () => [
      {
        header: "User",
        accessorKey: "email",
        cell: ({ row }) => (
          <div className="flex flex-col gap-1">
            <span className="text-[var(--admin-text)] font-semibold text-sm leading-tight">{row.original.name || row.original.email}</span>
            <span className="text-xs text-[var(--admin-muted)]">{row.original.email}</span>
          </div>
        ),
      },
      {
        header: "Roles",
        accessorKey: "roles",
        cell: ({ row }) => row.original.roles.join(", "),
      },
      {
        header: "Verified",
        accessorKey: "isVerified",
        cell: ({ row }) =>
          row.original.isVerified ? (
            <span className="admin-badge is-success">Verified</span>
          ) : (
            <span className="admin-badge is-muted">Unverified</span>
          ),
      },
      {
        header: "Suspended",
        accessorKey: "isSuspended",
        cell: ({ row }) =>
          row.original.isSuspended ? (
            <span className="admin-badge is-warning">Suspended</span>
          ) : (
            <span className="admin-badge is-muted">Active</span>
          ),
      },
      {
        header: "Banned",
        accessorKey: "isBanned",
        cell: ({ row }) =>
          row.original.isBanned ? (
            <span className="admin-badge is-danger">Banned</span>
          ) : (
            <span className="admin-badge is-muted">Clear</span>
          ),
      },
      {
        header: "Joined",
        accessorKey: "createdAt",
        cell: ({ row }) => formatDate(row.original.createdAt ?? null),
      },
      {
        header: "Actions",
        id: "actions",
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <button
              className="admin-icon-button"
              title="View"
              aria-label="View"
              onClick={() => {
                setSelected(row.original);
                void loadSummary(row.original.id);
                void loadProfile(row.original.id);
              }}
            >
              <Eye size={14} />
            </button>
            <button
              className="admin-icon-button"
              title="View as user"
              aria-label="View as user"
              onClick={() => handleImpersonate(row.original)}
            >
              <User size={14} />
            </button>
            <button
              className="admin-icon-button"
              title={row.original.roles.includes("admin") ? "Revoke admin" : "Grant admin"}
              aria-label="Toggle admin"
              onClick={() => handleToggleAdminRole(row.original)}
            >
              <ShieldCheck size={14} />
            </button>
            {!row.original.isVerified ? (
              <button className="admin-icon-button" title="Verify" aria-label="Verify" onClick={() => handleVerify(row.original.id)}>
                <CheckCircle2 size={14} />
              </button>
            ) : null}
            {!row.original.isBanned ? (
              <button className="admin-icon-button" title="Ban" aria-label="Ban" onClick={() => handleBan(row.original.id)}>
                <Ban size={14} />
              </button>
            ) : (
              <button className="admin-icon-button" title="Unban" aria-label="Unban" onClick={() => handleUnban(row.original.id)}>
                <Shield size={14} />
              </button>
            )}
            {!row.original.isSuspended ? (
              <button className="admin-icon-button" title="Suspend" aria-label="Suspend" onClick={() => handleSuspend(row.original.id)}>
                <Pause size={14} />
              </button>
            ) : (
              <button className="admin-icon-button" title="Unsuspend" aria-label="Unsuspend" onClick={() => handleUnsuspend(row.original.id)}>
                <Play size={14} />
              </button>
            )}
            <button className="admin-icon-button" title="Warn" aria-label="Warn" onClick={() => handleWarn(row.original.id)}>
              <UserMinus size={14} />
            </button>
            <button
              className="admin-icon-button"
              title="Reset bid limit"
              aria-label="Reset bid limit"
              onClick={() => handleResetBidLimit(row.original.id)}
            >
              <RotateCcw size={14} />
            </button>
          </div>
        ),
      },
    ],
    [selected],
  );

  const auctionColumns = useMemo<ColumnDef<AdminUserProfile["auctions"][number]>[]>(
    () => [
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
        header: "Status",
        accessorKey: "status",
        cell: ({ row }) => <span className="admin-pill">{row.original.status ?? "unknown"}</span>,
      },
      {
        header: "Current",
        accessorKey: "currentPrice",
        cell: ({ row }) => formatCurrency(row.original.currentPrice ?? 0),
      },
      {
        header: "Bids",
        accessorKey: "bidCount",
        cell: ({ row }) => row.original.bidCount,
      },
      {
        header: "Ends",
        accessorKey: "endTime",
        cell: ({ row }) => formatDate(row.original.endTime),
      },
    ],
    [],
  );

  const bidColumns = useMemo<ColumnDef<AdminUserProfile["bids"][number]>[]>(
    () => [
      {
        header: "Auction",
        accessorKey: "auctionTitle",
        cell: ({ row }) => row.original.auctionTitle ?? row.original.auctionId,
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
    ],
    [],
  );

  const transactionColumns = useMemo<ColumnDef<AdminUserProfile["transactions"][number]>[]>(
    () => [
      {
        header: "ID",
        accessorKey: "id",
        cell: ({ row }) => row.original.id,
      },
      {
        header: "Type",
        accessorKey: "type",
        cell: ({ row }) => row.original.type,
      },
      {
        header: "Status",
        accessorKey: "status",
        cell: ({ row }) => <span className="admin-pill">{row.original.status ?? "unknown"}</span>,
      },
      {
        header: "Gross",
        accessorKey: "grossAmount",
        cell: ({ row }) => formatCurrency(row.original.grossAmount),
      },
      {
        header: "Net",
        accessorKey: "netAmount",
        cell: ({ row }) => formatCurrency(row.original.netAmount),
      },
      {
        header: "Created",
        accessorKey: "createdAt",
        cell: ({ row }) => formatDate(row.original.createdAt),
      },
    ],
    [],
  );

  const messageColumns = useMemo<ColumnDef<AdminUserProfile["messages"][number]>[]>(
    () => [
      {
        header: "Direction",
        accessorKey: "direction",
        cell: ({ row }) => row.original.direction,
      },
      {
        header: "Content",
        accessorKey: "content",
        cell: ({ row }) => truncateText(row.original.content, 60),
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
    ],
    [],
  );

  const disputeColumns = useMemo<ColumnDef<AdminUserProfile["disputes"][number]>[]>(
    () => [
      {
        header: "Reason",
        accessorKey: "reason",
        cell: ({ row }) => truncateText(row.original.reason, 60),
      },
      {
        header: "Status",
        accessorKey: "status",
        cell: ({ row }) => <span className="admin-pill">{row.original.status ?? "unknown"}</span>,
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
    ],
    [],
  );

  return (
    <div className="admin-section">
      <div className="admin-card" style={{ gap: 12 }}>
        <div className="flex items-center justify-between gap-3">
          <div className="admin-header-left" style={{ gap: 2 }}>
            <div className="admin-page-kicker">Users</div>
            <div className="admin-page-title">Manage accounts & roles</div>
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
          <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
            <SearchIcon size={14} />
            <input
              className="admin-input"
              style={{ width: 260 }}
              placeholder="Search email or name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
            Role
            <select className="admin-input" style={{ width: 160 }} value={role} onChange={(e) => setRole(e.target.value as RoleFilter)}>
              <option value="all">All</option>
              <option value="buyer">Buyer</option>
              <option value="seller">Seller</option>
              <option value="admin">Admin</option>
            </select>
          </label>

          <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
            Status
            <select
              className="admin-input"
              style={{ width: 180 }}
              value={status}
              onChange={(e) => setStatus(e.target.value as StatusFilter)}
            >
              <option value="all">All</option>
              <option value="verified">Verified</option>
              <option value="unverified">Unverified</option>
              <option value="banned">Banned</option>
              <option value="suspended">Suspended</option>
              <option value="active">Active</option>
            </select>
          </label>
        </div>

        <div className="admin-chip-row">
          <button
            type="button"
            className={status === "suspended" ? "admin-chip is-active" : "admin-chip"}
            onClick={() => setStatus(status === "suspended" ? "all" : "suspended")}
          >
            Suspended
          </button>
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
            <AlertTriangle size={14} /> Unable to load users right now.
          </div>
        ) : null}
        <AdminTable
          data={items}
          columns={columns}
          emptyMessage={isLoading ? "Loading users…" : isError ? "Unable to load users." : "No users found."}
        />

        {pagination && (
          <div className="flex items-center justify-between mt-3 text-sm text-[var(--admin-muted)]">
            <span>
              Page {pagination.page} of {pagination.totalPages} · {pagination.total} users
            </span>
            <div className="flex items-center gap-2">
              <button
                className="admin-icon-button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </button>
              <button
                className="admin-icon-button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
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
                <div className="admin-drawer-title">{selected.name || selected.email}</div>
                <div className="admin-drawer-meta">ID: {selected.id}</div>
              </div>
              <button className="admin-icon-button" aria-label="Close" onClick={() => setSelected(null)}>
                <XCircle size={14} />
              </button>
            </div>

            <div className="admin-drawer-body">
              <div className="admin-feed-meta">Email: {selected.email}</div>
              <div className="admin-feed-meta">Roles: {selected.roles.join(", ")}</div>
              <div className="admin-feed-meta">Verified: {selected.isVerified ? "Yes" : "No"}</div>
              <div className="admin-feed-meta">Banned: {selected.isBanned ? "Yes" : "No"}</div>
              {selected.banReason ? <div className="admin-feed-meta">Ban reason: {selected.banReason}</div> : null}
              <div className="admin-feed-meta">Suspended: {selected.isSuspended ? "Yes" : "No"}</div>
              {selected.suspendedUntil ? <div className="admin-feed-meta">Suspended until: {formatDate(selected.suspendedUntil)}</div> : null}
              {selected.suspensionReason ? <div className="admin-feed-meta">Suspension reason: {selected.suspensionReason}</div> : null}
              <div className="admin-feed-meta">Joined: {formatDate(selected.createdAt ?? null)}</div>
              <div className="admin-feed-meta mt-2">
                Activity:{" "}
                {summaryLoading
                  ? "Loading…"
                  : summary
                    ? `${summary.auctions} auctions · ${summary.bids} bids · ${summary.disputes} disputes`
                    : "—"}
              </div>
            </div>

            <div className="admin-section" style={{ gap: 12 }}>
              <div className="admin-header-left" style={{ gap: 2 }}>
                <div className="admin-page-kicker">Full profile</div>
                <div className="admin-feed-meta">Latest 10 per section</div>
                {profileError ? <div className="admin-feed-meta">{profileError}</div> : null}
              </div>

              <div className="admin-section" style={{ gap: 8 }}>
                <div className="admin-page-kicker">Auctions</div>
                <AdminTable
                  data={profile?.auctions ?? []}
                  columns={auctionColumns}
                  emptyMessage={profileLoading ? "Loading auctions…" : "No auctions found."}
                />
              </div>

              <div className="admin-section" style={{ gap: 8 }}>
                <div className="admin-page-kicker">Bids</div>
                <AdminTable
                  data={profile?.bids ?? []}
                  columns={bidColumns}
                  emptyMessage={profileLoading ? "Loading bids…" : "No bids found."}
                />
              </div>

              <div className="admin-section" style={{ gap: 8 }}>
                <div className="admin-page-kicker">Transactions</div>
                <AdminTable
                  data={profile?.transactions ?? []}
                  columns={transactionColumns}
                  emptyMessage={profileLoading ? "Loading transactions…" : "No transactions found."}
                />
              </div>

              <div className="admin-section" style={{ gap: 8 }}>
                <div className="admin-page-kicker">Messages</div>
                <AdminTable
                  data={profile?.messages ?? []}
                  columns={messageColumns}
                  emptyMessage={profileLoading ? "Loading messages…" : "No messages found."}
                />
              </div>

              <div className="admin-section" style={{ gap: 8 }}>
                <div className="admin-page-kicker">Disputes</div>
                <AdminTable
                  data={profile?.disputes ?? []}
                  columns={disputeColumns}
                  emptyMessage={profileLoading ? "Loading disputes…" : "No disputes found."}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button className="admin-icon-button" aria-label="View as user" title="View as user" onClick={() => handleImpersonate(selected)}>
                <User size={14} />
              </button>
              {!selected.isVerified ? (
                <button className="admin-icon-button" aria-label="Verify" title="Verify" onClick={() => handleVerify(selected.id)}>
                  <CheckCircle2 size={14} />
                </button>
              ) : null}
              {!selected.isBanned ? (
                <button className="admin-icon-button" aria-label="Ban" title="Ban" onClick={() => handleBan(selected.id)}>
                  <Ban size={14} />
                </button>
              ) : (
                <button className="admin-icon-button" aria-label="Unban" title="Unban" onClick={() => handleUnban(selected.id)}>
                  <Shield size={14} />
                </button>
              )}
              {!selected.isSuspended ? (
                <button className="admin-icon-button" aria-label="Suspend" title="Suspend" onClick={() => handleSuspend(selected.id)}>
                  <Pause size={14} />
                </button>
              ) : (
                <button className="admin-icon-button" aria-label="Unsuspend" title="Unsuspend" onClick={() => handleUnsuspend(selected.id)}>
                  <Play size={14} />
                </button>
              )}
              <button className="admin-icon-button" aria-label="Warn" title="Warn" onClick={() => handleWarn(selected.id)}>
                <UserMinus size={14} />
              </button>
              <button
                className="admin-icon-button"
                aria-label="Reset bid limit"
                title="Reset bid limit"
                onClick={() => handleResetBidLimit(selected.id)}
              >
                <RotateCcw size={14} />
              </button>
            </div>
          </motion.div>
        </div>
      ) : null}
    </div>
  );
}
