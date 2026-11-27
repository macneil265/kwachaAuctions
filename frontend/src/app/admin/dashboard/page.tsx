"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  Activity,
  AlertTriangle,
  BellRing,
  DollarSign,
  Gavel,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ApiRequestError,
  fetchAdminOverview,
  getAdminAnalyticsOverview,
  getAdminFinanceOverview,
  type AdminOverviewResponse,
  API_BASE_URL,
  fetchAdminErrors,
  fetchWithSession,
  type AdminErrorEvent,
} from "@/lib/api";
import {
  closeDispute,
  escalateDispute,
  fetchAdminDispute,
  fetchAdminDisputes,
  ruleAdminDispute,
  type AdminDispute,
  type AdminDisputeListItem,
} from "@/lib/api-admin-disputes";
import { formatCurrency, formatCurrencyWhole, formatDate, formatRelativeTime } from "@/lib/format";
import { useAdminActivityFeed } from "@/hooks/use-admin-activity-feed";

type HealthItem = {
  status: string;
  detail?: string;
  latencyMs?: number;
};

type HealthSnapshot = {
  api: HealthItem;
  socket: HealthItem;
  services: Record<string, HealthItem>;
  servicesLatencyMs?: number;
};

type HealthHistoryPoint = {
  label: string;
  apiLatency: number;
  socketLatency: number;
};

const FALLBACK_OVERVIEW: AdminOverviewResponse = {
  metrics: {
    liveAuctions: 0,
    bidsToday: 0,
    revenueToday: 0,
    revenueYesterday: 0,
    newUsers: 0,
    pendingApprovals: 0,
    openDisputes: 0,
  },
};

const statVariants = {
  hidden: { opacity: 0, y: 8 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: 0.05 * i, duration: 0.2 },
  }),
};

function formatShortDate(value: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-MW", { month: "short", day: "numeric" });
}

async function fetchHealthItem(url: string): Promise<HealthItem> {
  const start = performance.now();
  const response = await fetch(url);
  const latencyMs = Math.round(performance.now() - start);
  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  return {
    status: payload?.status ?? (response.ok ? "ok" : "error"),
    detail: payload?.message,
    latencyMs,
  };
}

async function fetchHealthSnapshot(): Promise<HealthSnapshot> {
  const healthBase = API_BASE_URL.replace(/\/api\/v1$/, "");
  const [api, socket, services] = await Promise.all([
    fetchHealthItem(`${healthBase}/health`),
    fetchHealthItem(`${healthBase}/health/socket`),
    (async () => {
      const start = performance.now();
      const response = await fetchWithSession(`${API_BASE_URL}/admin/health/services`, { method: "GET" });
      const latencyMs = Math.round(performance.now() - start);
      if (!response.ok) {
        return { services: {}, latencyMs };
      }
      const payload = (await response.json()) as { status: string; data?: Record<string, HealthItem> };
      return { services: payload.data ?? {}, latencyMs };
    })(),
  ]);

  return {
    api,
    socket,
    services: services.services,
    servicesLatencyMs: services.latencyMs,
  };
}

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<AdminOverviewResponse>(FALLBACK_OVERVIEW);
  const [analytics, setAnalytics] = useState<Awaited<ReturnType<typeof getAdminAnalyticsOverview>> | null>(null);
  const [finance, setFinance] = useState<Awaited<ReturnType<typeof getAdminFinanceOverview>> | null>(null);
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [recentErrors, setRecentErrors] = useState<AdminErrorEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { events, connected: activityConnected, error: activityError } = useAdminActivityFeed(40);
  const [healthHistory, setHealthHistory] = useState<HealthHistoryPoint[]>([]);
  const [cases, setCases] = useState<AdminDisputeListItem[]>([]);
  const [casesLoading, setCasesLoading] = useState(true);
  const [casesError, setCasesError] = useState<string | null>(null);
  const [activeCase, setActiveCase] = useState<AdminDispute | null>(null);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [activeCaseLoading, setActiveCaseLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const currentTimeLabel = useMemo(
    () => currentTime.toLocaleTimeString("en-MW", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    [currentTime],
  );
  const currentDayLabel = useMemo(
    () => currentTime.toLocaleDateString("en-MW", { weekday: "long", month: "short", day: "numeric" }),
    [currentTime],
  );

  const recordHealthSnapshot = useCallback((snapshot: HealthSnapshot) => {
    setHealth(snapshot);
    const label = new Date().toLocaleTimeString("en-MW", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setHealthHistory((current) => {
      const next = [...current, { label, apiLatency: snapshot.api.latencyMs ?? 0, socketLatency: snapshot.socket.latencyMs ?? 0 }];
      return next.slice(-12);
    });
  }, []);

  const loadCaseList = useCallback(async () => {
    setCasesLoading(true);
    setCasesError(null);
    try {
      const disputeResult = await fetchAdminDisputes({ status: "open", page: 1, limit: 4 });
      setCases(disputeResult.items ?? []);
    } catch (err) {
      console.error("Failed to load admin cases", err);
      setCasesError("Unable to load open cases right now.");
    } finally {
      setCasesLoading(false);
    }
  }, []);

  const loadActiveCase = useCallback(async (id: string) => {
    setActiveCaseLoading(true);
    try {
      const data = await fetchAdminDispute(id);
      setActiveCase(data);
      return data;
    } catch (err) {
      toast.error("Unable to load case details.");
      setActiveCase(null);
      return null;
    } finally {
      setActiveCaseLoading(false);
    }
  }, []);

  const handleSelectCase = useCallback(
    (id: string) => {
      setActiveCase(null);
      setActiveCaseId(id);
      void loadActiveCase(id);
    },
    [loadActiveCase],
  );

  const handleRuleCase = useCallback(
    async (outcome: "buyer" | "seller" | "partial") => {
      if (!activeCaseId) {
        toast.error("Select a case first.");
        return;
      }
      await toast.promise(ruleAdminDispute(activeCaseId, outcome, "Resolved from dashboard"), {
        loading: "Updating case…",
        success: "Case updated",
        error: "Failed to update case",
      });
      await loadCaseList();
      await loadActiveCase(activeCaseId);
    },
    [activeCaseId, loadActiveCase, loadCaseList],
  );

  const handleEscalateCase = useCallback(async () => {
    if (!activeCaseId) {
      toast.error("Select a case first.");
      return;
    }
    await toast.promise(escalateDispute(activeCaseId), {
      loading: "Escalating case…",
      success: "Case escalated",
      error: "Failed to escalate",
    });
    await loadCaseList();
    await loadActiveCase(activeCaseId);
  }, [activeCaseId, loadActiveCase, loadCaseList]);

  const handleCloseCase = useCallback(async () => {
    if (!activeCaseId) {
      toast.error("Select a case first.");
      return;
    }
    await toast.promise(closeDispute(activeCaseId, "Closed from dashboard control"), {
      loading: "Closing case…",
      success: "Case closed",
      error: "Failed to close case",
    });
    await loadCaseList();
    setActiveCase(null);
    setActiveCaseId(null);
  }, [activeCaseId, loadCaseList]);

  useEffect(() => {
    void loadCaseList();
  }, [loadCaseList]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      const [overviewResult, analyticsResult, financeResult, disputesResult, errorsResult] = await Promise.allSettled([
        fetchAdminOverview(),
        getAdminAnalyticsOverview({ accessToken: "" }),
        getAdminFinanceOverview({ accessToken: "" }),
        fetchAdminDisputes({ status: "open", page: 1, limit: 1 }),
        fetchAdminErrors(8),
      ]);

      if (cancelled) return;

      const failed: string[] = [];

      if (overviewResult.status === "fulfilled") {
        setOverview(overviewResult.value);
      } else {
        failed.push("overview");
      }

      if (analyticsResult.status === "fulfilled") {
        setAnalytics(analyticsResult.value);
      } else {
        failed.push("analytics");
      }

      if (financeResult.status === "fulfilled") {
        setFinance(financeResult.value);
      } else {
        failed.push("finance");
      }

      if (disputesResult.status === "fulfilled") {
        setOverview((prev) => ({
          metrics: {
            ...prev.metrics,
            openDisputes: disputesResult.value.pagination?.total ?? prev.metrics.openDisputes,
          },
        }));
      } else {
        failed.push("disputes");
      }


      if (errorsResult.status === "fulfilled") {
        setRecentErrors(errorsResult.value);
      }

      if (failed.length > 0) {
        setError("Some live metrics are unavailable. Showing available data.");
      }
      setLoading(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        const snapshot = await fetchHealthSnapshot();
        if (cancelled) return;
        recordHealthSnapshot(snapshot);
      } catch {
        if (cancelled) return;
      }
    }
    void refresh();
    const interval = setInterval(() => {
      void refresh();
    }, 15000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [recordHealthSnapshot]);

  const revenueSeries = useMemo(() => {
    const rows = finance?.recentTransactions ?? [];
    return rows
      .filter((row) => row.createdAt)
      .map((row) => ({
        label: formatShortDate(row.createdAt),
        gross: row.grossAmount ?? 0,
        net: row.netAmount ?? 0,
      }))
      .reverse();
  }, [finance]);

  const auctionStatusSeries = useMemo(() => {
    if (!analytics) return [];
    const summary = analytics.summary;
    return [
      { name: "Active", value: summary.activeAuctions },
      { name: "Ended", value: summary.endedAuctions },
      { name: "Completed", value: summary.completedAuctions },
    ];
  }, [analytics]);

  const overviewSeries = useMemo(() => {
    const metrics = overview.metrics;
    return [
      { name: "Live auctions", value: metrics.liveAuctions },
      { name: "Pending approvals", value: metrics.pendingApprovals },
      { name: "Open disputes", value: metrics.openDisputes },
      { name: "New users", value: metrics.newUsers },
    ];
  }, [overview]);

  const overviewColors = ["var(--chart-blue)", "var(--chart-orange)", "var(--chart-green)", "var(--chart-red)"];
  const statusColors = ["var(--chart-blue)", "var(--chart-orange)", "var(--chart-green)"];

  const revenueDelta = overview.metrics.revenueToday - overview.metrics.revenueYesterday;
  const revenueTrendLabel = revenueDelta === 0
    ? "Flat vs yesterday"
    : `${revenueDelta > 0 ? "+" : "-"}${formatCurrency(Math.abs(revenueDelta))} vs yesterday`;
  const stats = [
    {
      label: "Live auctions",
      value: overview.metrics.liveAuctions,
      detail: `${overview.metrics.pendingApprovals} awaiting review`,
      icon: <Activity size={14} />,
    },
    { label: "Bids today", value: overview.metrics.bidsToday, detail: "Realtime feed", icon: <Gavel size={14} /> },
    {
      label: "Revenue today",
      value: formatCurrency(overview.metrics.revenueToday),
      detail: `Yesterday ${formatCurrency(overview.metrics.revenueYesterday)}`,
      trend: revenueTrendLabel,
      trendTone: revenueDelta >= 0 ? "positive" : "negative",
      icon: <DollarSign size={14} />,
    },
    { label: "New users", value: overview.metrics.newUsers, detail: "Fresh registrations", icon: <Users size={14} /> },
    {
      label: "Pending approvals",
      value: overview.metrics.pendingApprovals,
      detail: "Awaiting review",
      icon: <ShieldCheck size={14} />,
    },
    {
      label: "Open disputes",
      value: overview.metrics.openDisputes,
      detail: "Priority queue",
      icon: <AlertTriangle size={14} />,
    },
    {
      label: "Completed txns",
      value: finance?.summary.completedTransactions ?? 0,
      detail: "Today",
      icon: <BellRing size={14} />,
    },
  ];

  return (
    <div className="admin-section">
      <div className="admin-dashboard-hero">
        <div>
          <p className="admin-dashboard-hero-kicker">Welcome back, Admin</p>
          <h1 className="admin-dashboard-hero-title">Operations control room</h1>
          <p className="admin-dashboard-hero-subtitle">Monitor auctions, reviews, and platform health in one place.</p>
        </div>
        <div className="admin-dashboard-clock">
          <span className="admin-dashboard-clock-day">{currentDayLabel}</span>
          <span className="admin-dashboard-clock-time">{currentTimeLabel}</span>
        </div>
      </div>
      <div className="admin-card">
        <motion.div className="admin-stats-grid" initial="hidden" animate="visible" variants={{}}>
          {stats.map((stat, idx) => (
            <motion.div
              key={stat.label}
              className="admin-stat-card"
              custom={idx}
              initial="hidden"
              animate="visible"
              variants={statVariants}
            >
              <div className="admin-stat-head">
                <div className="admin-stat-icon">{stat.icon}</div>
                <div className="admin-stat-label">{stat.label}</div>
              </div>
              <div className="admin-stat-value">
                {typeof stat.value === "number" ? stat.value.toLocaleString() : stat.value}
              </div>
              {stat.trend ? (
                <div className={`admin-stat-trend ${stat.trendTone ?? ""}`}>{stat.trend}</div>
              ) : null}
              {stat.detail ? <div className="admin-stat-detail">{stat.detail}</div> : null}
            </motion.div>
          ))}
        </motion.div>
      </div>

      <div className="admin-card-grid">
        <motion.div
          className="admin-card"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
        >
          <div className="admin-header-left" style={{ gap: 4 }}>
            <div className="admin-page-kicker">Health snapshot</div>
            <div className="admin-feed-meta">{health ? "Live health graph" : "Gathering health data…"}</div>
          </div>
          <div className="admin-health-grid">
            <div className="admin-health-chart-panel">
              {healthHistory.length === 0 ? (
                <div className="admin-chart-empty">Waiting for health data…</div>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={healthHistory} margin={{ left: 0, right: 0, top: 16, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(148, 163, 184, 0.25)" strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fill: "var(--admin-muted)", fontSize: 11 }} axisLine={{ stroke: "var(--admin-border)" }} />
                    <YAxis tick={{ fill: "var(--admin-muted)", fontSize: 11 }} axisLine={{ stroke: "var(--admin-border)" }} allowDecimals={false} />
                    <Tooltip
                      cursor={{ fill: "rgba(78, 161, 211, 0.08)" }}
                      contentStyle={{ background: "var(--admin-surface)", border: "1px solid var(--admin-border)", borderRadius: 10 }}
                      labelStyle={{ color: "var(--admin-muted)" }}
                    />
                    <Line type="monotone" dataKey="apiLatency" stroke="var(--chart-purple)" strokeWidth={2} dot={{ r: 2 }} name="API latency" />
                    <Line type="monotone" dataKey="socketLatency" stroke="var(--chart-green)" strokeWidth={2} dot={{ r: 2 }} name="Socket latency" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="admin-health-status">
              <div className="admin-health-status-header">Service statuses</div>
              <div className="admin-health-status-core">
                <div className="admin-health-status-row">
                  <span>API</span>
                  <span className="admin-health-pill">{health?.api.status ?? "unknown"}</span>
                  <span className="admin-health-latency">{health?.api.latencyMs ?? "—"} ms</span>
                </div>
                <div className="admin-health-status-row">
                  <span>Socket</span>
                  <span className="admin-health-pill">{health?.socket.status ?? "unknown"}</span>
                  <span className="admin-health-latency">{health?.socket.latencyMs ?? "—"} ms</span>
                </div>
              </div>
              <div className="admin-health-services">
                {(health ? Object.entries(health.services) : []).map(([name, service]) => (
                  <div key={name} className="admin-health-status-row">
                    <span className="capitalize">{name}</span>
                    <span className="admin-health-pill">{service.status}</span>
                    <span className="admin-health-latency">{service.latencyMs ?? "—"} ms</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div
          className="admin-card"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
        >
          <div className="admin-header-left" style={{ gap: 4 }}>
            <div className="admin-page-kicker">Recent errors</div>
            <div className="admin-feed-meta">{recentErrors.length} latest</div>
          </div>
          <div className="admin-feed" style={{ marginTop: 10, maxHeight: 280, overflowY: "auto" }}>
            {recentErrors.length === 0 ? (
              <div className="admin-feed-meta">No errors recorded yet.</div>
            ) : (
              recentErrors.map((err) => {
                const context = err.context as Record<string, unknown> | undefined;
                const route = typeof context?.route === "string" ? context.route : null;
                return (
                  <div key={err.id} className="admin-feed-item">
                    <div className="admin-feed-icon">
                      <AlertTriangle size={14} />
                    </div>
                    <div className="admin-feed-body">
                      <div className="admin-feed-title">{err.message}</div>
                      <div className="admin-feed-meta">
                        {route ? `Route: ${route} · ` : ""}
                        {formatRelativeTime(err.timestamp)}
                      </div>
                    </div>
                    <div className="admin-pill">error</div>
                  </div>
                );
              })
            )}
          </div>
        </motion.div>
      </div>

      <motion.div
        className="admin-card"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
      >
        <div className="admin-header-left">
          <div className="admin-page-kicker">Escrow follow-up</div>
          <div className="admin-feed-meta">PayChangu release events</div>
        </div>
        <p>
          Track held, released, and disputed escrow records and surface follow-up actions for the handover squad when
          PayChangu confirms payment.
        </p>
        <div className="admin-escrow-summary">
          <div className="admin-escrow-item">
            <span className="admin-escrow-label">Held</span>
            <strong>{finance?.summary?.escrowHeld ?? 0}</strong>
          </div>
          <div className="admin-escrow-item">
            <span className="admin-escrow-label">Released</span>
            <strong>{finance?.summary?.escrowReleased ?? 0}</strong>
          </div>
          <div className="admin-escrow-item">
            <span className="admin-escrow-label">Disputed</span>
            <strong>{finance?.summary?.escrowDisputed ?? 0}</strong>
          </div>
        </div>
        <div className="admin-escrow-actions">
          <Link href="/admin/dashboard/escrow-payments" className="admin-escrow-link">
            Review escrow ledger
          </Link>
          <Link href="/admin/dashboard/escrow-payments#transactions" className="admin-escrow-link">
            Inspect related transactions
          </Link>
        </div>
      </motion.div>

      <motion.div
        className="admin-card"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
      >
        <div className="admin-section" style={{ gap: 8 }}>
          <div className="admin-header-left">
            <div className="admin-page-kicker">Live charts</div>
            <div className="admin-stat-subtle">From analytics + finance APIs</div>
          </div>
          <div className="admin-chart-grid">
            <div className="admin-chart-panel">
              <div className="admin-chart-header">
                <div className="admin-chart-title">Revenue trend</div>
                <div className="admin-chart-meta">{finance?.recentTransactions?.length ?? 0} recent txns</div>
              </div>
              <div className="admin-chart">
                {revenueSeries.length === 0 ? (
                  <div className="admin-chart-empty">{loading ? "Loading chart…" : "No transactions yet."}</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={revenueSeries} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="var(--admin-border)" strokeDasharray="3 3" />
                      <XAxis dataKey="label" tick={{ fill: "var(--admin-muted)", fontSize: 12 }} axisLine={{ stroke: "var(--admin-border)" }} />
                      <YAxis
                        tick={{ fill: "var(--admin-muted)", fontSize: 12 }}
                        axisLine={{ stroke: "var(--admin-border)" }}
                        tickFormatter={(value) => formatCurrencyWhole(Number(value))}
                      />
                      <Tooltip
                        cursor={{ stroke: "var(--admin-border)" }}
                        contentStyle={{ background: "var(--admin-surface)", border: "1px solid var(--admin-border)", borderRadius: 10 }}
                        labelStyle={{ color: "var(--admin-muted)" }}
                        formatter={(value) => formatCurrency(Number(value ?? 0))}
                      />
                      <Line type="monotone" dataKey="gross" stroke="var(--chart-blue)" strokeWidth={2} dot={false} name="Gross" />
                      <Line type="monotone" dataKey="net" stroke="var(--chart-green)" strokeWidth={2} dot={false} name="Net" />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="admin-chart-panel">
              <div className="admin-chart-header">
                <div className="admin-chart-title">Auctions by status</div>
                <div className="admin-chart-meta">Active, ended, completed</div>
              </div>
              <div className="admin-chart">
                {auctionStatusSeries.length === 0 ? (
                  <div className="admin-chart-empty">{loading ? "Loading chart…" : "No auction data yet."}</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={auctionStatusSeries} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="var(--admin-border)" strokeDasharray="3 3" />
                      <XAxis dataKey="name" tick={{ fill: "var(--admin-muted)", fontSize: 12 }} axisLine={{ stroke: "var(--admin-border)" }} />
                      <YAxis tick={{ fill: "var(--admin-muted)", fontSize: 12 }} axisLine={{ stroke: "var(--admin-border)" }} allowDecimals={false} />
                      <Tooltip
                        cursor={{ fill: "rgba(78, 161, 211, 0.08)" }}
                        contentStyle={{ background: "var(--admin-surface)", border: "1px solid var(--admin-border)", borderRadius: 10 }}
                        labelStyle={{ color: "var(--admin-muted)" }}
                      />
                      <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                        {auctionStatusSeries.map((entry, index) => (
                          <Cell key={`${entry.name}-${index}`} fill={statusColors[index % statusColors.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
            <div className="admin-chart-panel">
              <div className="admin-chart-header">
                <div className="admin-chart-title">Operational snapshot</div>
                <div className="admin-chart-meta">Live overview metrics</div>
              </div>
              <div className="admin-chart">
                {overviewSeries.every((point) => point.value === 0) ? (
                  <div className="admin-chart-empty">{loading ? "Loading overview…" : "No overview data yet."}</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overviewSeries} layout="vertical" margin={{ top: 8, right: 10, left: 0, bottom: 2 }}>
                      <CartesianGrid stroke="var(--admin-border)" strokeDasharray="3 3" />
                      <XAxis type="number" tick={{ fill: "var(--admin-muted)", fontSize: 12 }} axisLine={{ stroke: "var(--admin-border)" }} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        tick={{ fill: "var(--admin-muted)", fontSize: 12 }}
                        axisLine={{ stroke: "var(--admin-border)" }}
                        width={130}
                      />
                      <Tooltip
                        cursor={{ fill: "rgba(78, 161, 211, 0.08)" }}
                        contentStyle={{ background: "var(--admin-surface)", border: "1px solid var(--admin-border)", borderRadius: 10 }}
                        labelStyle={{ color: "var(--admin-muted)" }}
                      />
                      <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                        {overviewSeries.map((entry, index) => (
                          <Cell key={`${entry.name}-${index}`} fill={overviewColors[index % overviewColors.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div
        className="admin-card"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
      >
        <div className="admin-section" style={{ gap: 8 }}>
          <div className="admin-header-left">
            <div className="admin-page-kicker">Live activity</div>
            <div className="admin-stat-subtle">{activityConnected ? "Real time" : "Reconnecting…"}</div>
          </div>
          <div className="admin-feed">
            {events.length === 0 && (
              <div className="admin-feed-item">
                <div className="admin-feed-icon">
                  <Activity size={15} />
                </div>
                <div className="admin-feed-body">
                  <div className="admin-feed-title">Waiting for events</div>
                  <div className="admin-feed-meta">{activityError ?? (loading ? "Loading latest activity…" : "No events yet.")}</div>
                </div>
                <div className="admin-pill">Live</div>
              </div>
            )}
            {events.map((event) => (
              <div key={`${event.id}-${event.timestamp ?? ""}`} className="admin-feed-item">
                <div className="admin-feed-icon">
                  {event.type === "bid" ? <Gavel size={15} /> : event.type === "payment" ? <DollarSign size={15} /> : <Activity size={15} />}
                </div>
                <div className="admin-feed-body">
                  <div className="admin-feed-title">{event.message}</div>
                  <div className="admin-feed-meta">
                    {event.actor ? `${event.actor} · ` : ""}
                    {event.amount ? `${formatCurrency(event.amount)} · ` : ""}
                    {formatRelativeTime(event.timestamp)}
                  </div>
                </div>
                <div className="admin-pill">{event.type}</div>
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      <motion.div
        className="admin-card"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
      >
        <div className="admin-section" style={{ gap: 8 }}>
          <div className="admin-header-left">
            <div className="admin-page-kicker">Recent transactions</div>
            <div className="admin-stat-subtle">Latest finance activity</div>
          </div>
          <div className="admin-feed">
            {finance?.recentTransactions?.length ? (
              finance.recentTransactions.map((txn) => (
                <div key={txn.id} className="admin-feed-item">
                  <div className="admin-feed-icon">
                    <DollarSign size={15} />
                  </div>
                  <div className="admin-feed-body">
                    <div className="admin-feed-title">
                      {txn.type} · {formatCurrency(txn.grossAmount ?? 0)}
                    </div>
                    <div className="admin-feed-meta">
                      {txn.status ?? "unknown"} · {formatRelativeTime(txn.createdAt)}
                    </div>
                  </div>
                  <div className="admin-pill">{txn.status ?? "unknown"}</div>
                </div>
              ))
            ) : (
              <div className="admin-feed-item">
                <div className="admin-feed-icon">
                  <DollarSign size={15} />
                </div>
                <div className="admin-feed-body">
                  <div className="admin-feed-title">No transactions yet</div>
                  <div className="admin-feed-meta">{loading ? "Loading finance data…" : error ?? "—"}</div>
                </div>
                <div className="admin-pill">Finance</div>
              </div>
            )}
          </div>
        </div>
      </motion.div>

      <motion.div
        className="admin-card"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
      >
        <div className="admin-section" style={{ gap: 10 }}>
          <div className="admin-header-left">
            <div className="admin-page-kicker">Case control stack</div>
            <div className="admin-feed-meta">Open disputes + command actions</div>
          </div>

          <div className="admin-case-section">
            <p className="admin-case-title">Open dispute queue</p>
            {casesLoading ? (
              <div className="admin-feed-meta">Loading cases…</div>
            ) : casesError ? (
              <div className="admin-feed-meta">{casesError}</div>
            ) : cases.length === 0 ? (
              <div className="admin-feed-meta">No active cases right now.</div>
            ) : (
              <div className="admin-case-grid">
                {cases.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`admin-case-card ${activeCaseId === item.id ? "admin-case-card--active" : ""}`}
                    onClick={() => handleSelectCase(item.id)}
                  >
                    <span className="admin-case-card-title">{item.reason}</span>
                    <span className="admin-case-card-meta">
                      {item.auctionId} · {item.status ?? "pending"} · {item.raisedByRole ?? "user"}
                    </span>
                    <span className="admin-case-card-meta admin-case-card-meta--sub">{formatDate(item.createdAt)}</span>
                  </button>
                ))}
              </div>
            )}
            <Link href="/admin/dashboard/disputes?status=open" className="admin-case-link">
              View full queue
            </Link>
          </div>

          <div className="admin-case-section" style={{ gap: 8 }}>
            <p className="admin-case-title">Case detail</p>
            {activeCaseLoading ? (
              <div className="admin-feed-meta">Loading case detail…</div>
            ) : activeCase ? (
              <>
                <div className="admin-case-detail-grid">
                  <div className="admin-case-detail-row">
                    <span className="admin-case-detail-label">Status</span>
                    <span className="admin-case-detail-value">
                      <span className="admin-pill">{activeCase.status ?? "unknown"}</span>
                    </span>
                  </div>
                  <div className="admin-case-detail-row">
                    <span className="admin-case-detail-label">Transaction</span>
                    <span className="admin-case-detail-value">{activeCase.transaction?.id ?? "—"}</span>
                  </div>
                  <div className="admin-case-detail-row">
                    <span className="admin-case-detail-label">Auction</span>
                    <span className="admin-case-detail-value">{activeCase.auction?.title ?? activeCase.auctionId}</span>
                  </div>
                </div>
                {activeCase.timeline?.length ? (
                  <div className="admin-timeline admin-timeline--case">
                    {activeCase.timeline.slice(-3).map((entry) => (
                      <div key={entry.id} className="admin-timeline-item">
                        <div className="admin-timeline-meta">
                          <span className="admin-timeline-label">{entry.label}</span>
                          <span className="admin-timeline-time">{formatDate(entry.time)}</span>
                        </div>
                        <p className="admin-timeline-detail">{entry.detail}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="admin-feed-meta">Timeline not yet available.</p>
                )}
                <div className="admin-case-actions">
                  <button type="button" className="admin-case-action" onClick={() => handleRuleCase("buyer")}>
                    Rule buyer
                  </button>
                  <button type="button" className="admin-case-action" onClick={() => handleRuleCase("seller")}>
                    Rule seller
                  </button>
                  <button type="button" className="admin-case-action" onClick={() => handleRuleCase("partial")}>
                    Partial resolution
                  </button>
                  <button type="button" className="admin-case-action" onClick={handleEscalateCase}>
                    Escalate
                  </button>
                  <button type="button" className="admin-case-action admin-case-action--primary" onClick={handleCloseCase}>
                    Close
                  </button>
                </div>
              </>
            ) : (
              <p className="admin-feed-meta">Select a case to inspect timeline and apply actions.</p>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
