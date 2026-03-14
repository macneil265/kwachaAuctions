"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Coins, Download, ShieldCheck, Wallet } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { formatCurrency, formatCurrencyWhole, formatDate } from "@/lib/format";
import {
  exportAdminTransactionsCsv,
  fetchAdminEscrowRecords,
  fetchAdminPayouts,
  fetchAdminTransactions,
  getAdminFinanceOverview,
  getAdminRevenueOverview,
  refundAdminTransaction,
  releaseAdminEscrow,
  triggerAdminPayout,
  type AdminRevenueOverview,
} from "@/lib/api";
import { AdminTable } from "@/components/admin/admin-table";

type FinanceSummary = {
  pendingTransactions: number;
  completedTransactions: number;
  totalGrossAmount: number;
  escrowHeld: number;
  escrowReleased: number;
  escrowDisputed: number;
};

type AdminTransactionItem = {
  id: string;
  type: string;
  status: string | null;
  auctionId: string | null;
  payer: { id: string; email?: string | null; name?: string | null } | null;
  payee: { id: string; email?: string | null; name?: string | null } | null;
  grossAmount: number;
  netAmount: number;
  createdAt: string | null;
};

type AdminEscrowItem = {
  id: string;
  auctionId: string;
  transactionId: string;
  buyer: { id: string; email?: string | null; name?: string | null } | null;
  seller: { id: string; email?: string | null; name?: string | null } | null;
  heldAmount: number;
  status: string | null;
  notes: string | null;
  createdAt: string | null;
  releasedAt: string | null;
};

type AdminPayoutItem = {
  id: string;
  status: string | null;
  auctionId: string | null;
  payee: { id: string; email?: string | null; name?: string | null } | null;
  grossAmount: number;
  netAmount: number;
  createdAt: string | null;
};

function toDateInput(value: Date) {
  return value.toISOString().slice(0, 10);
}

export default function AdminFinancePage() {
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const today = useMemo(() => new Date(), []);
  const defaultFrom = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return d;
  }, []);

  const [rangeFrom, setRangeFrom] = useState(toDateInput(defaultFrom));
  const [rangeTo, setRangeTo] = useState(toDateInput(today));
  const [revenue, setRevenue] = useState<AdminRevenueOverview | null>(null);
  const [revenueLoading, setRevenueLoading] = useState(false);

  const [txnItems, setTxnItems] = useState<AdminTransactionItem[]>([]);
  const [txnPagination, setTxnPagination] = useState<{ page: number; limit: number; total: number; totalPages: number } | null>(null);
  const [txnPage, setTxnPage] = useState(1);
  const [txnStatus, setTxnStatus] = useState("all");
  const [txnType, setTxnType] = useState("all");
  const [txnQuery, setTxnQuery] = useState("");
  const [txnLoading, setTxnLoading] = useState(false);

  const [escrowItems, setEscrowItems] = useState<AdminEscrowItem[]>([]);
  const [escrowPagination, setEscrowPagination] = useState<{ page: number; limit: number; total: number; totalPages: number } | null>(null);
  const [escrowPage, setEscrowPage] = useState(1);
  const [escrowStatus, setEscrowStatus] = useState("all");
  const [escrowLoading, setEscrowLoading] = useState(false);

  const [payoutItems, setPayoutItems] = useState<AdminPayoutItem[]>([]);
  const [payoutPagination, setPayoutPagination] = useState<{ page: number; limit: number; total: number; totalPages: number } | null>(null);
  const [payoutPage, setPayoutPage] = useState(1);
  const [payoutStatus, setPayoutStatus] = useState("all");
  const [payoutQuery, setPayoutQuery] = useState("");
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await getAdminFinanceOverview({ accessToken: "" });
        if (!cancelled) {
          setSummary(data.summary);
        }
      } catch (err) {
        if (!cancelled) setError("Unable to load finance overview.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadRevenue() {
      setRevenueLoading(true);
      try {
        const data = await getAdminRevenueOverview({ from: rangeFrom, to: rangeTo });
        if (!cancelled) setRevenue(data);
      } catch (err) {
        if (!cancelled) setRevenue(null);
      } finally {
        if (!cancelled) setRevenueLoading(false);
      }
    }
    void loadRevenue();
    return () => {
      cancelled = true;
    };
  }, [rangeFrom, rangeTo]);

  useEffect(() => {
    let cancelled = false;
    async function loadTransactions() {
      setTxnLoading(true);
      try {
        const data = await fetchAdminTransactions({
          page: txnPage,
          limit: 15,
          status: txnStatus !== "all" ? txnStatus : undefined,
          type: txnType !== "all" ? txnType : undefined,
          q: txnQuery.trim() || undefined,
          from: rangeFrom,
          to: rangeTo,
        });
        if (!cancelled) {
          setTxnItems(data.items as AdminTransactionItem[]);
          setTxnPagination(data.pagination);
        }
      } catch {
        if (!cancelled) {
          setTxnItems([]);
          setTxnPagination(null);
        }
      } finally {
        if (!cancelled) setTxnLoading(false);
      }
    }
    void loadTransactions();
    return () => {
      cancelled = true;
    };
  }, [txnPage, txnStatus, txnType, txnQuery, rangeFrom, rangeTo]);

  useEffect(() => {
    let cancelled = false;
    async function loadEscrow() {
      setEscrowLoading(true);
      try {
        const data = await fetchAdminEscrowRecords({
          page: escrowPage,
          limit: 12,
          status: escrowStatus !== "all" ? escrowStatus : undefined,
        });
        if (!cancelled) {
          setEscrowItems(data.items as AdminEscrowItem[]);
          setEscrowPagination(data.pagination);
        }
      } catch {
        if (!cancelled) {
          setEscrowItems([]);
          setEscrowPagination(null);
        }
      } finally {
        if (!cancelled) setEscrowLoading(false);
      }
    }
    void loadEscrow();
    return () => {
      cancelled = true;
    };
  }, [escrowPage, escrowStatus]);

  useEffect(() => {
    let cancelled = false;
    async function loadPayouts() {
      setPayoutLoading(true);
      try {
        const data = await fetchAdminPayouts({
          page: payoutPage,
          limit: 12,
          status: payoutStatus !== "all" ? payoutStatus : undefined,
          q: payoutQuery.trim() || undefined,
          from: rangeFrom,
          to: rangeTo,
        });
        if (!cancelled) {
          setPayoutItems(data.items as AdminPayoutItem[]);
          setPayoutPagination(data.pagination);
        }
      } catch {
        if (!cancelled) {
          setPayoutItems([]);
          setPayoutPagination(null);
        }
      } finally {
        if (!cancelled) setPayoutLoading(false);
      }
    }
    void loadPayouts();
    return () => {
      cancelled = true;
    };
  }, [payoutPage, payoutStatus, payoutQuery, rangeFrom, rangeTo]);

  async function handleRefund(item: AdminTransactionItem) {
    const reason = window.prompt("Refund reason", "Refund approved");
    if (!reason) return;
    const amountRaw = window.prompt("Refund amount (optional)", String(item.grossAmount));
    const amount = amountRaw && amountRaw.trim() ? Number(amountRaw) : undefined;
    await toast.promise(refundAdminTransaction(item.id, reason.trim(), amount), {
      loading: "Refunding…",
      success: "Refund recorded",
      error: (err) => err?.message ?? "Refund failed",
    });
  }

  async function handleReleaseEscrow(item: AdminEscrowItem) {
    const reason = window.prompt("Release reason", "Manual release by admin");
    await toast.promise(releaseAdminEscrow(item.id, reason || undefined), {
      loading: "Releasing escrow…",
      success: "Escrow released",
      error: (err) => err?.message ?? "Release failed",
    });
  }

  async function handleTriggerPayout(item: AdminPayoutItem) {
    await toast.promise(triggerAdminPayout(item.id), {
      loading: "Triggering payout…",
      success: "Payout triggered",
      error: (err) => err?.message ?? "Payout failed",
    });
  }

  async function handleExportTransactions() {
    setExporting(true);
    try {
      const blob = await exportAdminTransactionsCsv({
        status: txnStatus !== "all" ? txnStatus : undefined,
        type: txnType !== "all" ? txnType : undefined,
        q: txnQuery.trim() || undefined,
        from: rangeFrom,
        to: rangeTo,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`;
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

  const revenueByType = useMemo(() => {
    return (revenue?.byType ?? []).map((row) => ({
      name: row.type.replace(/_/g, " "),
      gross: row.gross,
      net: row.net,
    }));
  }, [revenue]);

  const revenueByCategory = useMemo(() => {
    return (revenue?.byCategory ?? []).map((row) => ({
      name: row.category.replace(/_/g, " "),
      gross: row.gross,
    }));
  }, [revenue]);

  const revenueDaily = useMemo(() => revenue?.daily ?? [], [revenue]);

  const transactionColumns: ColumnDef<AdminTransactionItem>[] = [
    {
      header: "ID",
      accessorKey: "id",
    },
    {
      header: "Type",
      accessorKey: "type",
    },
    {
      header: "Status",
      accessorKey: "status",
      cell: ({ row }) => <span className="admin-pill">{row.original.status ?? "unknown"}</span>,
    },
    {
      header: "Gross",
      accessorKey: "grossAmount",
      cell: ({ row }) => formatCurrencyWhole(row.original.grossAmount ?? 0),
    },
    {
      header: "Net",
      accessorKey: "netAmount",
      cell: ({ row }) => formatCurrencyWhole(row.original.netAmount ?? 0),
    },
    {
      header: "Auction",
      accessorKey: "auctionId",
      cell: ({ row }) => row.original.auctionId ?? "—",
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
        <button className="admin-icon-button" onClick={() => handleRefund(row.original)} title="Refund">
          <ArrowDownRight size={14} />
        </button>
      ),
    },
  ];

  const escrowColumns: ColumnDef<AdminEscrowItem>[] = [
    {
      header: "ID",
      accessorKey: "id",
    },
    {
      header: "Status",
      accessorKey: "status",
      cell: ({ row }) => <span className="admin-pill">{row.original.status ?? "unknown"}</span>,
    },
    {
      header: "Held",
      accessorKey: "heldAmount",
      cell: ({ row }) => formatCurrencyWhole(row.original.heldAmount ?? 0),
    },
    {
      header: "Buyer",
      accessorKey: "buyer",
      cell: ({ row }) => row.original.buyer?.email || row.original.buyer?.name || row.original.buyer?.id || "—",
    },
    {
      header: "Seller",
      accessorKey: "seller",
      cell: ({ row }) => row.original.seller?.email || row.original.seller?.name || row.original.seller?.id || "—",
    },
    {
      header: "Auction",
      accessorKey: "auctionId",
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
        <button className="admin-icon-button" onClick={() => handleReleaseEscrow(row.original)} title="Release escrow">
          <ShieldCheck size={14} />
        </button>
      ),
    },
  ];

  const payoutColumns: ColumnDef<AdminPayoutItem>[] = [
    {
      header: "ID",
      accessorKey: "id",
    },
    {
      header: "Status",
      accessorKey: "status",
      cell: ({ row }) => <span className="admin-pill">{row.original.status ?? "unknown"}</span>,
    },
    {
      header: "Payee",
      accessorKey: "payee",
      cell: ({ row }) => row.original.payee?.email || row.original.payee?.name || row.original.payee?.id || "—",
    },
    {
      header: "Gross",
      accessorKey: "grossAmount",
      cell: ({ row }) => formatCurrencyWhole(row.original.grossAmount ?? 0),
    },
    {
      header: "Net",
      accessorKey: "netAmount",
      cell: ({ row }) => formatCurrencyWhole(row.original.netAmount ?? 0),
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
        <button className="admin-icon-button" onClick={() => handleTriggerPayout(row.original)} title="Trigger payout">
          <Wallet size={14} />
        </button>
      ),
    },
  ];

  return (
    <div className="admin-section">
      <div className="admin-card" style={{ gap: 10 }}>
        <div className="admin-header-left" style={{ gap: 2 }}>
          <div className="admin-page-kicker">Finance</div>
          <div className="admin-page-title">Revenue & escrow health</div>
        </div>
        {error ? <div className="admin-feed-meta text-[var(--admin-muted)]">{error}</div> : null}
      </div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-stats-grid">
          <StatCard icon={<ArrowUpRight size={14} />} label="Total gross" value={formatCurrency(summary?.totalGrossAmount ?? 0)} />
          <StatCard icon={<Coins size={14} />} label="Completed txns" value={summary?.completedTransactions ?? 0} />
          <StatCard icon={<ArrowDownRight size={14} />} label="Pending txns" value={summary?.pendingTransactions ?? 0} />
          <StatCard icon={<ShieldCheck size={14} />} label="Escrow held" value={summary?.escrowHeld ?? 0} />
          <StatCard icon={<ShieldCheck size={14} />} label="Escrow released" value={summary?.escrowReleased ?? 0} />
          <StatCard icon={<ShieldCheck size={14} />} label="Escrow disputed" value={summary?.escrowDisputed ?? 0} />
        </div>
      </motion.div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-section" style={{ gap: 12 }}>
          <div className="admin-header-left" style={{ gap: 2 }}>
            <div className="admin-page-kicker">Revenue breakdown</div>
            <div className="admin-feed-meta">Date range</div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
              From
              <input
                type="date"
                className="admin-input"
                value={rangeFrom}
                onChange={(e) => setRangeFrom(e.target.value)}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
              To
              <input
                type="date"
                className="admin-input"
                value={rangeTo}
                onChange={(e) => setRangeTo(e.target.value)}
              />
            </label>
          </div>
          <div className="admin-stats-grid">
            <StatCard icon={<Coins size={14} />} label="GMV" value={formatCurrency(revenue?.totals.gmv ?? 0)} />
            <StatCard icon={<ArrowUpRight size={14} />} label="Gross" value={formatCurrency(revenue?.totals.gross ?? 0)} />
            <StatCard icon={<ArrowDownRight size={14} />} label="Net" value={formatCurrency(revenue?.totals.net ?? 0)} />
          </div>
          <div className="admin-chart-grid">
            <div className="admin-chart-panel">
              <div className="admin-chart-header">
                <div className="admin-chart-title">By stream</div>
                <div className="admin-chart-meta">{revenueByType.length} streams</div>
              </div>
              <div className="admin-chart">
                {revenueByType.length === 0 ? (
                  <div className="admin-chart-empty">
                    {revenueLoading ? <div className="admin-skeleton-bar" /> : "No data"}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={revenueByType} margin={{ left: 10, right: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.25)" />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                      <YAxis stroke="#94a3b8" fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="gross" fill="var(--chart-purple)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
            <div className="admin-chart-panel">
              <div className="admin-chart-header">
                <div className="admin-chart-title">By category</div>
                <div className="admin-chart-meta">{revenueByCategory.length} categories</div>
              </div>
              <div className="admin-chart">
                {revenueByCategory.length === 0 ? (
                  <div className="admin-chart-empty">
                    {revenueLoading ? <div className="admin-skeleton-bar" /> : "No data"}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={revenueByCategory} margin={{ left: 10, right: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.25)" />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                      <YAxis stroke="#94a3b8" fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="gross" fill="var(--chart-blue)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
          <div className="admin-chart-panel">
            <div className="admin-chart-header">
              <div className="admin-chart-title">Daily revenue</div>
              <div className="admin-chart-meta">{revenueDaily.length} points</div>
            </div>
            <div className="admin-chart">
              {revenueDaily.length === 0 ? (
                <div className="admin-chart-empty">
                  {revenueLoading ? <div className="admin-skeleton-bar" /> : "No data"}
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={revenueDaily} margin={{ left: 10, right: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.25)" />
                      <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                      <YAxis stroke="#94a3b8" fontSize={11} />
                      <Tooltip />
                      <Line type="monotone" dataKey="gross" stroke="var(--chart-green)" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div className="admin-card" id="transactions" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-section" style={{ gap: 10 }}>
          <div className="flex items-center justify-between gap-4">
            <div className="admin-header-left" style={{ gap: 2 }}>
              <div className="admin-page-kicker">Transactions</div>
              <div className="admin-feed-meta">All payment activity</div>
            </div>
            <button className="admin-icon-button" onClick={handleExportTransactions} disabled={exporting} title="Export CSV">
              <Download size={14} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <input
              className="admin-input"
              placeholder="Search ID or auction"
              value={txnQuery}
              onChange={(e) => {
                setTxnQuery(e.target.value);
                setTxnPage(1);
              }}
            />
            <select
              className="admin-input"
              value={txnStatus}
              onChange={(e) => {
                setTxnStatus(e.target.value);
                setTxnPage(1);
              }}
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
            <select
              className="admin-input"
              value={txnType}
              onChange={(e) => {
                setTxnType(e.target.value);
                setTxnPage(1);
              }}
            >
              <option value="all">All types</option>
              <option value="listing_fee">Listing fee</option>
              <option value="winning_bid_payment">Winning bid</option>
              <option value="commission">Commission</option>
              <option value="seller_payout">Seller payout</option>
              <option value="subscription">Subscription</option>
              <option value="refund">Refund</option>
            </select>
          </div>
        </div>
        <AdminTable
          data={txnItems}
          columns={transactionColumns}
          emptyMessage={txnLoading ? "" : "No transactions found."}
        />
        {txnPagination && (
          <div className="flex items-center justify-between mt-3 text-sm text-[var(--admin-muted)]">
            <span>
              Page {txnPagination.page} of {txnPagination.totalPages} · {txnPagination.total} transactions
            </span>
            <div className="flex items-center gap-2">
              <button className="admin-icon-button" disabled={txnPagination.page <= 1} onClick={() => setTxnPage((p) => Math.max(1, p - 1))}>
                Prev
              </button>
              <button
                className="admin-icon-button"
                disabled={txnPagination.page >= txnPagination.totalPages}
                onClick={() => setTxnPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </motion.div>

      <motion.div className="admin-card" id="escrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-section" style={{ gap: 10 }}>
          <div className="admin-header-left" style={{ gap: 2 }}>
            <div className="admin-page-kicker">Escrow records</div>
            <div className="admin-feed-meta">Held, released, disputed</div>
          </div>
          <select
            className="admin-input"
            value={escrowStatus}
            onChange={(e) => {
              setEscrowStatus(e.target.value);
              setEscrowPage(1);
            }}
          >
            <option value="all">All statuses</option>
            <option value="held">Held</option>
            <option value="released">Released</option>
            <option value="disputed">Disputed</option>
          </select>
        </div>
        <AdminTable
          data={escrowItems}
          columns={escrowColumns}
          emptyMessage={escrowLoading ? "" : "No escrow records found."}
        />
        {escrowPagination && (
          <div className="flex items-center justify-between mt-3 text-sm text-[var(--admin-muted)]">
            <span>
              Page {escrowPagination.page} of {escrowPagination.totalPages} · {escrowPagination.total} records
            </span>
            <div className="flex items-center gap-2">
              <button className="admin-icon-button" disabled={escrowPagination.page <= 1} onClick={() => setEscrowPage((p) => Math.max(1, p - 1))}>
                Prev
              </button>
              <button
                className="admin-icon-button"
                disabled={escrowPagination.page >= escrowPagination.totalPages}
                onClick={() => setEscrowPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </motion.div>

      <motion.div className="admin-card" id="payouts" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-section" style={{ gap: 10 }}>
          <div className="admin-header-left" style={{ gap: 2 }}>
            <div className="admin-page-kicker">Payouts</div>
            <div className="admin-feed-meta">Pending, completed, failed</div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              className="admin-input"
              placeholder="Search payout ID"
              value={payoutQuery}
              onChange={(e) => {
                setPayoutQuery(e.target.value);
                setPayoutPage(1);
              }}
            />
            <select
              className="admin-input"
              value={payoutStatus}
              onChange={(e) => {
                setPayoutStatus(e.target.value);
                setPayoutPage(1);
              }}
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>
        <AdminTable
          data={payoutItems}
          columns={payoutColumns}
          emptyMessage={payoutLoading ? "" : "No payouts found."}
        />
        {payoutPagination && (
          <div className="flex items-center justify-between mt-3 text-sm text-[var(--admin-muted)]">
            <span>
              Page {payoutPagination.page} of {payoutPagination.totalPages} · {payoutPagination.total} payouts
            </span>
            <div className="flex items-center gap-2">
              <button className="admin-icon-button" disabled={payoutPagination.page <= 1} onClick={() => setPayoutPage((p) => Math.max(1, p - 1))}>
                Prev
              </button>
              <button
                className="admin-icon-button"
                disabled={payoutPagination.page >= payoutPagination.totalPages}
                onClick={() => setPayoutPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) {
  return (
    <div className="admin-stat-card">
      <div className="admin-feed-meta" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span className="admin-feed-icon" style={{ width: 28, height: 28 }}>{icon}</span>
        <span className="admin-stat-label">{label}</span>
      </div>
      <div className="admin-stat-value">{value}</div>
    </div>
  );
}
