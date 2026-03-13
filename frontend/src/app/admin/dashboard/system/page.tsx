"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Activity, AlertTriangle, Cloud, Database, ShieldCheck, Wifi } from "lucide-react";

type Health = { status: string; message?: string; detail?: string };

const envApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? process.env.NEXT_PUBLIC_API_URL;
const API_BASE = envApiBaseUrl ?? "http://localhost:4000/api/v1";
const HEALTH_API = API_BASE.replace(/\/api\/v1$/, "");

export default function AdminSystemPage() {
  const [apiHealth, setApiHealth] = useState<Health | null>(null);
  const [socketHealth, setSocketHealth] = useState<Health | null>(null);
  const [services, setServices] = useState<Record<string, Health>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [api, socket, svc] = await Promise.all([
          fetch(`${HEALTH_API}/health`),
          fetch(`${HEALTH_API}/health/socket`),
          fetch(`${API_BASE}/admin/health/services`),
        ]);
        const apiJson = (await api.json()) as Health;
        const socketJson = (await socket.json()) as Health;
        const svcJson = (await svc.json()) as { status: string; data: Record<string, Health> };
        if (!cancelled) {
          setApiHealth(apiJson);
          setSocketHealth(socketJson);
          setServices(svcJson?.data ?? {});
        }
      } catch (err) {
        if (!cancelled) {
          setError("Unable to load health endpoints.");
          setApiHealth({ status: "error", message: "Unavailable" });
          setSocketHealth({ status: "error", message: "Unavailable" });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="admin-section">
      <div className="admin-card" style={{ gap: 8 }}>
        <div className="admin-header-left" style={{ gap: 2 }}>
          <div className="admin-page-kicker">System</div>
          <div className="admin-page-title">Health & connectivity</div>
          {error ? (
            <div className="admin-feed-meta flex items-center gap-2">
              <AlertTriangle size={14} /> {error}
            </div>
          ) : null}
        </div>
      </div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-stats-grid">
          <HealthCard icon={<Activity size={14} />} label="API" status={apiHealth?.status ?? "unknown"} detail={apiHealth?.message} loading={loading} />
          <HealthCard icon={<Wifi size={14} />} label="Socket" status={socketHealth?.status ?? "unknown"} detail={socketHealth?.message} loading={loading} />
          <HealthCard icon={<Database size={14} />} label="Postgres" status={services.postgres?.status ?? "unknown"} detail={services.postgres?.detail} loading={loading} />
          <HealthCard icon={<Cloud size={14} />} label="Redis" status={services.redis?.status ?? "unknown"} detail={services.redis?.detail} loading={loading} />
          <HealthCard icon={<Cloud size={14} />} label="Cloudinary" status={services.cloudinary?.status ?? "unknown"} detail={services.cloudinary?.detail} loading={loading} />
          <HealthCard icon={<ShieldCheck size={14} />} label="Resend" status={services.resend?.status ?? "unknown"} detail={services.resend?.detail} loading={loading} />
        </div>
      </motion.div>
    </div>
  );
}

function HealthCard({
  icon,
  label,
  status,
  detail,
  loading,
}: {
  icon: React.ReactNode;
  label: string;
  status: string;
  detail?: string;
  loading: boolean;
}) {
  const color = status === "ok" ? "var(--admin-text)" : status === "unknown" ? "var(--admin-muted)" : "var(--admin-muted)";
  return (
    <div className="admin-stat-card">
      <div className="admin-feed-meta" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span className="admin-feed-icon" style={{ width: 28, height: 28 }}>{icon}</span>
        <span className="admin-stat-label">{label}</span>
      </div>
      <div className="admin-stat-value" style={{ color }}>
        {loading ? "…" : status}
      </div>
      <div className="admin-stat-subtle">{loading ? "Checking…" : detail || "—"}</div>
    </div>
  );
}
