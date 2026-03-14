"use client";

import { useEffect, useState } from "react";
import { ApiRequestError, getAdminAnalyticsOverview, type AdminAnalyticsOverview } from "@/lib/api";
import { hasStoredSession } from "@/lib/auth-storage";
import { AdminSkeletonRow } from "@/components/ui/skeleton";

export default function AdminAnalyticsPage() {
  const [data, setData] = useState<AdminAnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      if (!hasStoredSession()) {
        setError("Sign in again to continue.");
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const overview = await getAdminAnalyticsOverview({ accessToken: "" });
        setData(overview);
      } catch (err) {
        if (err instanceof ApiRequestError) setError(err.message);
        else setError("Failed to load analytics overview.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="space-y-4">
      {error ? (
        <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-danger)", background: "var(--color-danger-muted)", color: "var(--color-danger)" }}>
          {error}
        </p>
      ) : null}

      {loading || !data ? (
        <div className="space-y-2">
          <AdminSkeletonRow />
          <AdminSkeletonRow />
          <AdminSkeletonRow />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total Users" value={String(data.summary.totalUsers)} />
          <StatCard label="Total Sellers" value={String(data.summary.totalSellers)} />
          <StatCard label="Total Auctions" value={String(data.summary.totalAuctions)} />
          <StatCard label="Active Auctions" value={String(data.summary.activeAuctions)} />
          <StatCard label="Ended Auctions" value={String(data.summary.endedAuctions)} />
          <StatCard label="Completed Auctions" value={String(data.summary.completedAuctions)} />
          <StatCard label="Total Bids" value={String(data.summary.totalBids)} />
          <StatCard label="Avg Bids/Auction" value={String(data.summary.avgBidsPerAuction)} />
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-lg border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
      <p className="font-ui text-xs" style={{ color: "var(--app-muted)" }}>
        {label}
      </p>
      <p className="font-display mt-1 text-lg font-semibold" style={{ color: "var(--app-text)" }}>
        {value}
      </p>
    </article>
  );
}
