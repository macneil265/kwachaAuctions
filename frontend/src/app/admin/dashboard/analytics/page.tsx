"use client";

import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Activity, BarChart3, PieChart, Users } from "lucide-react";
import { getAdminAnalyticsOverview } from "@/lib/api";
import {
  getAdminAnalyticsAuctions,
  getAdminAnalyticsCategories,
  getAdminAnalyticsLeaderboards,
  getAdminAnalyticsReserveDecisions,
  getAdminAnalyticsUsers,
  ADMIN_ANALYTICS_CSV_BASE,
} from "@/lib/api-admin-analytics";
import { formatCurrency } from "@/lib/format";
import { AdminSkeletonRow } from "@/components/ui/skeleton";
import { AppLoadingSpinner } from "@/components/ui/spinners";

export default function AdminAnalyticsPage() {
  const overviewQuery = useQuery({
    queryKey: ["admin-analytics-overview"],
    queryFn: () => getAdminAnalyticsOverview({ accessToken: "" }),
  });

  const auctionPerformanceQuery = useQuery({
    queryKey: ["admin-analytics-auctions"],
    queryFn: () => getAdminAnalyticsAuctions(),
  });
  const categoryPerformanceQuery = useQuery({
    queryKey: ["admin-analytics-categories"],
    queryFn: () => getAdminAnalyticsCategories(),
  });
  const userGrowthQuery = useQuery({
    queryKey: ["admin-analytics-users"],
    queryFn: () => getAdminAnalyticsUsers(),
  });
  const leaderboardsQuery = useQuery({
    queryKey: ["admin-analytics-leaderboards"],
    queryFn: () => getAdminAnalyticsLeaderboards(),
  });
  const reserveDecisionQuery = useQuery({
    queryKey: ["admin-analytics-reserve-decisions"],
    queryFn: () => getAdminAnalyticsReserveDecisions(),
  });

  const summary = overviewQuery.data?.summary;

  return (
    <div className="admin-section">
      <div className="admin-card">
        <div className="admin-header-left" style={{ gap: 4 }}>
          <div className="admin-page-kicker">Analytics</div>
          <div className="admin-page-title">Platform overview</div>
          {overviewQuery.isError ? <div className="admin-feed-meta">Overview is down.</div> : null}
          {overviewQuery.isLoading ? (
            <div className="admin-feed-meta flex flex-col gap-1">
              <AdminSkeletonRow />
              <AdminSkeletonRow />
            </div>
          ) : null}
        </div>
      </div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-page-kicker">Auction intelligence</div>
        <div className="admin-page-title">Performance & funnel</div>
        <a
          className="admin-analytics-export"
          href={`${ADMIN_ANALYTICS_CSV_BASE}/auctions?format=csv`}
          target="_blank"
          rel="noreferrer"
        >
          Download CSV
        </a>
        {auctionPerformanceQuery.isLoading ? (
          <AppLoadingSpinner label="Loading auction data" />
        ) : auctionPerformanceQuery.data ? (
          <>
            <div className="admin-analytics-funnel">
              {auctionPerformanceQuery.data.funnel.map((entry) => (
                <div key={entry.label} className="admin-analytics-funnel-card">
                  <p className="admin-analytics-funnel-label">{entry.label}</p>
                  <p className="admin-analytics-funnel-count">{entry.count.toLocaleString()}</p>
                </div>
              ))}
            </div>
            <div className="admin-table-wrapper">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Auctions created</th>
                    <th>Completed</th>
                    <th>Bids</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {auctionPerformanceQuery.data.timeSeries.slice(-7).map((row) => (
                    <tr key={row.date}>
                      <td>{row.date}</td>
                      <td>{row.auctionsCreated.toLocaleString()}</td>
                      <td>{row.auctionsCompleted.toLocaleString()}</td>
                      <td>{row.bids.toLocaleString()}</td>
                      <td>{formatCurrency(row.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="admin-feed-meta">No auction data available.</div>
        )}
      </motion.div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-page-kicker">Category performance</div>
        <div className="admin-page-title">Revenue, bids, and disputes by category</div>
        <a
          className="admin-analytics-export"
          href={`${ADMIN_ANALYTICS_CSV_BASE}/categories?format=csv`}
          target="_blank"
          rel="noreferrer"
        >
          Download CSV
        </a>
        {categoryPerformanceQuery.isLoading ? (
          <AppLoadingSpinner label="Loading category metrics" />
        ) : categoryPerformanceQuery.data ? (
          <div className="admin-table-wrapper">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Auctions</th>
                  <th>Revenue</th>
                  <th>Bids</th>
                  <th>Disputes</th>
                </tr>
              </thead>
              <tbody>
                {categoryPerformanceQuery.data.categories.map((row) => (
                  <tr key={row.category}>
                    <td>{row.category ? row.category.replaceAll("_", " ") : "Uncategorized"}</td>
                    <td>{row.auctions.toLocaleString()}</td>
                    <td>{formatCurrency(row.revenue)}</td>
                    <td>{row.bids.toLocaleString()}</td>
                    <td>{row.disputes.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-feed-meta">No category data available.</div>
        )}
      </motion.div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-page-kicker">Reserve decisions</div>
        <div className="admin-page-title">Auto-accept / cancel summary</div>
        <a
          className="admin-analytics-export"
          href={`${ADMIN_ANALYTICS_CSV_BASE}/reserve-decisions?format=csv`}
          target="_blank"
          rel="noreferrer"
        >
          Download CSV
        </a>
        {reserveDecisionQuery.isLoading ? (
          <AppLoadingSpinner label="Loading reserve stats" />
        ) : reserveDecisionQuery.data ? (
          <div className="admin-reserve-grid">
            <div className="admin-reserve-stat">
              <p className="admin-reserve-label">Total automated decisions</p>
              <p className="admin-reserve-value">{reserveDecisionQuery.data.total.toLocaleString()}</p>
            </div>
            <div className="admin-reserve-stat">
              <p className="admin-reserve-label">Auto-accepted bids</p>
              <p className="admin-reserve-value">{reserveDecisionQuery.data.autoAccepted.toLocaleString()}</p>
            </div>
            <div className="admin-reserve-stat">
              <p className="admin-reserve-label">Auto-cancelled auctions</p>
              <p className="admin-reserve-value">{reserveDecisionQuery.data.autoCancelled.toLocaleString()}</p>
            </div>
          </div>
        ) : (
          <div className="admin-feed-meta">Reserve decision stats unavailable.</div>
        )}
      </motion.div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-page-kicker">User growth</div>
        <div className="admin-page-title">New buyers & sellers</div>
        <a
          className="admin-analytics-export"
          href={`${ADMIN_ANALYTICS_CSV_BASE}/users?format=csv`}
          target="_blank"
          rel="noreferrer"
        >
          Download CSV
        </a>
        {userGrowthQuery.isLoading ? (
          <AppLoadingSpinner label="Loading user growth" />
        ) : userGrowthQuery.data ? (
          <div className="admin-table-wrapper">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>New buyers</th>
                  <th>New sellers</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {userGrowthQuery.data.growth.slice(-10).map((row) => (
                  <tr key={row.date}>
                    <td>{row.date}</td>
                    <td>{row.buyers.toLocaleString()}</td>
                    <td>{row.sellers.toLocaleString()}</td>
                    <td>{(row.buyers + row.sellers).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-feed-meta">No user data found.</div>
        )}
      </motion.div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-page-kicker">Leaderboards</div>
        <div className="admin-page-title">Top sellers & most active buyers</div>
        <div className="admin-analytics-export-group">
          <a
            className="admin-analytics-export"
            href={`${ADMIN_ANALYTICS_CSV_BASE}/leaderboards?format=csv`}
            target="_blank"
            rel="noreferrer"
          >
            Top sellers CSV
          </a>
          <a
            className="admin-analytics-export"
            href={`${ADMIN_ANALYTICS_CSV_BASE}/leaderboards?format=csv&scope=buyers`}
            target="_blank"
            rel="noreferrer"
          >
            Top buyers CSV
          </a>
        </div>
        {leaderboardsQuery.isLoading ? (
          <AppLoadingSpinner label="Loading leaderboards" />
        ) : leaderboardsQuery.data ? (
          <div className="admin-analytics-leaderboard-grid">
            <div className="admin-analytics-leaderboard-card">
              <div className="admin-analytics-leaderboard-title">Top sellers</div>
              <ul className="admin-analytics-leaderboard-list">
                {leaderboardsQuery.data.topSellers.map((item, index) => (
                  <li key={item.userId} className="admin-analytics-leaderboard-item">
                    <span>{index + 1}. {item.name}</span>
                    <span>{formatCurrency(item.revenue)}</span>
                    <span className="admin-analytics-meta">Transactions: {item.transactions}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="admin-analytics-leaderboard-card">
              <div className="admin-analytics-leaderboard-title">Top buyers</div>
              <ul className="admin-analytics-leaderboard-list">
                {leaderboardsQuery.data.topBuyers.map((item, index) => (
                  <li key={item.userId} className="admin-analytics-leaderboard-item">
                    <span>{index + 1}. {item.name}</span>
                    <span className="admin-analytics-meta">Bids: {item.bids.toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div className="admin-feed-meta">Leaderboards not available.</div>
        )}
      </motion.div>
    </div>
  );
}
