"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDate, formatRelativeTime } from "@/lib/format";
import { fetchBuyerDashboard, type BuyerDashboardResponse } from "@/lib/api-buyer";
import "./buyer-dashboard.css";

function describeStatus(isWinning: boolean) {
  return isWinning ? "Winning" : "Outbid";
}

export default function BuyerDashboardPage() {
  const [dashboard, setDashboard] = useState<BuyerDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const payload = await fetchBuyerDashboard();
        if (!cancelled) {
          setDashboard(payload);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load dashboard");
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

  const stats = useMemo(() => {
    return [
      { label: "Active bids", value: dashboard?.activeBids.length ?? 0 },
      { label: "Watchlist", value: dashboard?.watchlist.length ?? 0 },
      { label: "Won (awaiting payment)", value: dashboard?.wonAuctions.length ?? 0 },
      { label: "Recent purchases", value: dashboard?.recentPurchases.length ?? 0 },
    ];
  }, [dashboard]);

  const watchlist = dashboard?.watchlist.slice(0, 4) ?? [];
  const recentBids = dashboard?.activeBids ?? [];
  const wonAuctions = dashboard?.wonAuctions ?? [];
  const purchases = dashboard?.recentPurchases ?? [];

  return (
    <div className="buyer-dashboard">
      <div className="buyer-dashboard-header">
        <div>
          <p className="buyer-dashboard-kicker">Buyer control room</p>
          <h1>Winning bids, watchlist, and purchases</h1>
        </div>
        <Link href="/auctions">
          <Button size="sm">Browse auctions</Button>
        </Link>
      </div>

      <div className="buyer-stats-grid">
        {stats.map((stat) => (
          <div key={stat.label} className="buyer-stat-card">
            <p className="buyer-stat-label">{stat.label}</p>
            <p className="buyer-stat-value">{stat.value}</p>
          </div>
        ))}
      </div>

      {error ? <div className="buyer-alert">{error}</div> : null}

      <section className="buyer-section">
        <div className="buyer-section-header">
          <div>
            <h2>Active bids</h2>
            <p>Only auctions that are still live display here.</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => window.location.reload()}>Refresh</Button>
        </div>
        {loading ? (
          <div className="buyer-section-empty">Loading bids…</div>
        ) : recentBids.length === 0 ? (
          <div className="buyer-section-empty">No live bids yet. Place a bid to start tracking.</div>
        ) : (
          <div className="buyer-table-wrap">
            <table className="buyer-table">
              <thead>
                <tr>
                  <th>Auction</th>
                  <th>Status</th>
                  <th>Current price</th>
                  <th>Your bid</th>
                  <th>Ends</th>
                </tr>
              </thead>
              <tbody>
                {recentBids.map((entry) => (
                  <tr key={entry.auction.id}>
                    <td>
                      <Link href={`/auctions/${entry.auction.id}`} className="buyer-link">
                        {entry.auction.title}
                      </Link>
                      <div className="buyer-table-meta">{entry.auction.category}</div>
                    </td>
                    <td>
                      <span className={`buyer-badge buyer-badge-${entry.isWinning ? "success" : "warning"}`}>
                        {describeStatus(entry.isWinning)}
                      </span>
                    </td>
                    <td>{formatCurrency(entry.auction.currentPrice)}</td>
                    <td>{formatCurrency(entry.amount)}</td>
                    <td>{entry.auction.endTime ? formatRelativeTime(entry.auction.endTime) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="buyer-section">
        <div className="buyer-section-header">
          <div>
            <h2>Watchlist ending soon</h2>
            <p>Auctions you’re keeping an eye on.</p>
          </div>
          <Link href="/auctions">
            <Button variant="ghost" size="sm">View marketplace</Button>
          </Link>
        </div>
        <div className="buyer-watchlist-grid">
          {watchlist.length === 0 ? (
            <div className="buyer-section-empty">Nothing on your watchlist yet.</div>
          ) : (
            watchlist.map((auction) => (
              <article key={auction.id} className="buyer-watch-card">
                <h3>{auction.title}</h3>
                <p className="buyer-hint">{auction.category}</p>
                <p className="buyer-watch-price">Current: {formatCurrency(auction.currentPrice)}</p>
                <p className="buyer-watch-meta">Ends {auction.endTime ? formatDate(auction.endTime) : "soon"}</p>
                <Link href={`/auctions/${auction.id}`} className="buyer-watch-link">
                  Jump to auction →
                </Link>
              </article>
            ))
          )}
        </div>
      </section>

      <section className="buyer-section">
        <div className="buyer-section-header">
          <div>
            <h2>Won auctions awaiting payment</h2>
            <p>As soon as you pay via PayChangu, the funds go into escrow.</p>
          </div>
        </div>
        {wonAuctions.length === 0 ? (
          <div className="buyer-section-empty">No auctions requiring payment right now.</div>
        ) : (
          <div className="buyer-table-wrap">
            <table className="buyer-table">
              <thead>
                <tr>
                  <th>Auction</th>
                  <th>Current price</th>
                  <th>Status</th>
                  <th>Ends</th>
                </tr>
              </thead>
              <tbody>
                {wonAuctions.map((auction) => (
                  <tr key={auction.id}>
                    <td>
                      <Link href={`/auctions/${auction.id}`} className="buyer-link">
                        {auction.title}
                      </Link>
                    </td>
                    <td>{formatCurrency(auction.currentPrice)}</td>
                    <td>
                      <span className="buyer-badge buyer-badge-success">Awaiting payment</span>
                    </td>
                    <td>{auction.endTime ? formatDate(auction.endTime) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="buyer-section">
        <div className="buyer-section-header">
          <div>
            <h2>Recent purchases</h2>
            <p>Latest transactions from your account.</p>
          </div>
        </div>
        {purchases.length === 0 ? (
          <div className="buyer-section-empty">No transactions yet.</div>
        ) : (
          <div className="buyer-table-wrap">
            <table className="buyer-table">
              <thead>
                <tr>
                  <th>Transaction</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((txn) => (
                  <tr key={txn.id}>
                    <td>
                      {txn.auction ? (
                        <Link href={`/auctions/${txn.auction.id}`} className="buyer-link">
                          {txn.auction.title}
                        </Link>
                      ) : (
                        txn.type
                      )}
                    </td>
                    <td>{formatCurrency(txn.amount)}</td>
                    <td>
                      <span className={`buyer-badge buyer-badge-${txn.status === "completed" ? "success" : "muted"}`}>
                        {txn.status ?? "pending"}
                      </span>
                    </td>
                    <td>{txn.createdAt ? formatRelativeTime(txn.createdAt) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
