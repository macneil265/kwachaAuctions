"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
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
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  fetchAdminOverview,
  getAdminAnalyticsOverview,
  getAdminFinanceOverview,
  type AdminOverviewResponse,
  API_BASE_URL,
  fetchAdminErrors,
  fetchWithSession,
  type AdminErrorEvent,
} from "@/lib/api";
import { fetchAdminDisputes } from "@/lib/api-admin-disputes";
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

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      const [overviewResult, analyticsResult, financeResult, disputesResult, healthResult, errorsResult] = await Promise.allSettled([
        fetchAdminOverview(),
        getAdminAnalyticsOverview({ accessToken: "" }),
        getAdminFinanceOverview({ accessToken: "" }),
        fetchAdminDisputes({ status: "open", page: 1, limit: 1 }),
        fetchHealthSnapshot(),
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

      if (healthResult.status === "fulfilled") {
        setHealth(healthResult.value);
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

  const stats = [
    { label: "Live auctions", value: overview.metrics.liveAuctions, icon: <Activity size={14} /> },
    { label: "Bids today", value: overview.metrics.bidsToday, icon: <Gavel size={14} /> },
    { label: "Revenue today", value: formatCurrency(overview.metrics.revenueToday), icon: <DollarSign size={14} /> },
    { label: "New users", value: overview.metrics.newUsers, icon: <Users size={14} /> },
    { label: "Pending approvals", value: overview.metrics.pendingApprovals, icon: <ShieldCheck size={14} /> },
    { label: "Open disputes", value: overview.metrics.openDisputes, icon: <AlertTriangle size={14} /> },
    { label: "Completed txns", value: finance?.summary.completedTransactions ?? 0, icon: <BellRing size={14} /> },
  ];

  return (
    <div className="admin-section">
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
              <div className="admin-stat-label">{stat.label}</div>
              <div className="admin-stat-value">
                {typeof stat.value === "number" ? stat.value.toLocaleString() : stat.value}
              </div>
              <div className="admin-stat-subtle">
                {loading ? "Loading…" : error ? "Partial data" : "Live snapshot"}
              </div>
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
            <div className="admin-feed-meta">
              {health ? `Services check ${health.servicesLatencyMs ?? 0}ms` : "Loading health checks…"}
            </div>
          </div>
            <div className="admin-feed" style={{ marginTop: 10 }}>
              <div className="admin-feed-item">
                <div className="admin-feed-icon">
                  <Activity size={14} />
                </div>
                <div className="admin-feed-body">
                  <div className="admin-feed-title">API</div>
                  <div className="admin-feed-meta">{health?.api.detail ?? "Health endpoint"}</div>
                </div>
                <div className="admin-pill">{health?.api.status ?? "unknown"}</div>
              <div className="admin-feed-meta">{health?.api.latencyMs ?? "—"} ms</div>
              </div>
              <div className="admin-feed-item">
                <div className="admin-feed-icon">
                  <Activity size={14} />
                </div>
                <div className="admin-feed-body">
                  <div className="admin-feed-title">Socket</div>
                  <div className="admin-feed-meta">{health?.socket.detail ?? "Socket status"}</div>
                </div>
                <div className="admin-pill">{health?.socket.status ?? "unknown"}</div>
              <div className="admin-feed-meta">{health?.socket.latencyMs ?? "—"} ms</div>
              </div>
              <div className="admin-feed-item">
                <div className="admin-feed-icon">
                  <Activity size={14} />
                </div>
                <div className="admin-feed-body">
                  <div className="admin-feed-title">Postgres</div>
                  <div className="admin-feed-meta">{health?.services.postgres?.detail ?? "Database status"}</div>
                </div>
                <div className="admin-pill">{health?.services.postgres?.status ?? "unknown"}</div>
              <div className="admin-feed-meta">{health?.servicesLatencyMs ?? "—"} ms</div>
              </div>
              <div className="admin-feed-item">
                <div className="admin-feed-icon">
                  <Activity size={14} />
                </div>
                <div className="admin-feed-body">
                  <div className="admin-feed-title">Redis</div>
                  <div className="admin-feed-meta">{health?.services.redis?.detail ?? "Cache status"}</div>
                </div>
                <div className="admin-pill">{health?.services.redis?.status ?? "unknown"}</div>
              <div className="admin-feed-meta">{health?.servicesLatencyMs ?? "—"} ms</div>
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
                      <Line type="monotone" dataKey="gross" stroke="var(--admin-accent)" strokeWidth={2} dot={false} name="Gross" />
                      <Line type="monotone" dataKey="net" stroke="var(--admin-accent-strong)" strokeWidth={2} dot={false} name="Net" />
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
                      <Bar dataKey="value" fill="var(--admin-accent)" radius={[4, 4, 0, 0]} />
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
              <div key={event.id} className="admin-feed-item">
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
    </div>
  );
}
