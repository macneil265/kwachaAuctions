"use client";

import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Activity, BarChart3, PieChart, Users } from "lucide-react";
import { getAdminAnalyticsOverview } from "@/lib/api";
import { AdminSkeletonRow } from "@/components/ui/skeleton";

export default function AdminAnalyticsPage() {
  const {
    data,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["admin-analytics-overview"],
    queryFn: () => getAdminAnalyticsOverview({ accessToken: "" }),
  });

  const summary = data?.summary;

  return (
    <div className="admin-section">
      <div className="admin-card">
        <div className="admin-header-left" style={{ gap: 4 }}>
          <div className="admin-page-kicker">Analytics</div>
          <div className="admin-page-title">Platform overview</div>
          {isError ? <div className="admin-feed-meta">Analytics not available yet.</div> : null}
          {isLoading ? (
            <div className="admin-feed-meta flex flex-col gap-1">
              <AdminSkeletonRow />
              <AdminSkeletonRow />
            </div>
          ) : null}
        </div>
      </div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-stats-grid">
          <Stat label="Total users" value={summary?.totalUsers ?? 0} icon={<Users size={14} />} />
          <Stat label="Total sellers" value={summary?.totalSellers ?? 0} icon={<Users size={14} />} />
          <Stat label="Total auctions" value={summary?.totalAuctions ?? 0} icon={<Activity size={14} />} />
          <Stat label="Active auctions" value={summary?.activeAuctions ?? 0} icon={<Activity size={14} />} />
          <Stat label="Ended auctions" value={summary?.endedAuctions ?? 0} icon={<Activity size={14} />} />
          <Stat label="Completed auctions" value={summary?.completedAuctions ?? 0} icon={<Activity size={14} />} />
          <Stat label="Total bids" value={summary?.totalBids ?? 0} icon={<BarChart3 size={14} />} />
          <Stat label="Avg bids/auction" value={summary?.avgBidsPerAuction ?? 0} icon={<PieChart size={14} />} />
        </div>
      </motion.div>
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="admin-stat-card">
      <div className="admin-feed-meta" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span className="admin-feed-icon" style={{ width: 28, height: 28 }}>{icon}</span>
        <span className="admin-stat-label">{label}</span>
      </div>
      <div className="admin-stat-value">{value.toLocaleString()}</div>
    </div>
  );
}
