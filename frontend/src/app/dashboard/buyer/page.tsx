"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDate, formatRelativeTime } from "@/lib/format";
import {
  confirmBuyerEscrowReceipt,
  fetchBuyerDashboard,
  initiateBuyerPayment,
  type BuyerDashboardResponse,
  type BuyerPurchaseRecord,
} from "@/lib/api-buyer";
import "./buyer-dashboard.css";

function describeStatus(isWinning: boolean) {
  return isWinning ? "Winning" : "Outbid";
}

function getEscrowBadgeVariant(status?: string | null): "success" | "warning" | "muted" {
  switch (status) {
    case "held":
    case "disputed":
      return "warning";
    case "released":
      return "success";
    default:
      return "muted";
  }
}

function formatEscrowLabel(status?: string | null) {
  if (!status) return "Awaiting escrow";
  return status.replace(/_/g, " ");
}

function buildBuyerContactLink(txn: BuyerPurchaseRecord) {
  const auctionTitle = txn.auction?.title ?? "your auction";
  if (txn.auction?.seller?.email) {
    return `mailto:${txn.auction.seller.email}?subject=${encodeURIComponent(`Handover for ${auctionTitle}`)}`;
  }
  if (txn.auction?.seller?.phone) {
    return `tel:${txn.auction.seller.phone}`;
  }
  return "/dashboard/buyer/handovers";
}

function getBuyerContactLabel(txn: BuyerPurchaseRecord) {
  if (txn.auction?.seller?.email) return "Email seller";
  if (txn.auction?.seller?.phone) return "Call seller";
  return "Open handover hub";
}

export default function BuyerDashboardPage() {
  const [dashboard, setDashboard] = useState<BuyerDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paymentLoading, setPaymentLoading] = useState<Record<string, boolean>>({});
  const [paymentErrors, setPaymentErrors] = useState<Record<string, string>>({});
  const [confirmLoading, setConfirmLoading] = useState<Record<string, boolean>>({});
  const [confirmErrors, setConfirmErrors] = useState<Record<string, string>>({});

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

  async function handlePayNow(auctionId: string) {
    setPaymentLoading((prev) => ({ ...prev, [auctionId]: true }));
    setPaymentErrors((prev) => ({ ...prev, [auctionId]: "" }));
    try {
      const session = await initiateBuyerPayment(auctionId);
      window.location.assign(session.checkoutUrl);
    } catch (err) {
      setPaymentErrors((prev) => ({
        ...prev,
        [auctionId]: err instanceof Error ? err.message : "Unable to start payment",
      }));
    } finally {
      setPaymentLoading((prev) => ({ ...prev, [auctionId]: false }));
    }
  }

  async function handleConfirmReceipt(txn: BuyerPurchaseRecord) {
    if (!txn.escrow?.id) return;
    const escrowId = txn.escrow.id;
    setConfirmLoading((prev) => ({ ...prev, [escrowId]: true }));
    setConfirmErrors((prev) => ({ ...prev, [escrowId]: "" }));
    try {
      await confirmBuyerEscrowReceipt(escrowId);
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              recentPurchases: prev.recentPurchases.map((item) =>
                item.id === txn.id
                  ? {
                      ...item,
                      escrow: item.escrow
                        ? {
                            ...item.escrow,
                            confirmedAt: new Date().toISOString(),
                          }
                        : null,
                    }
                  : item,
              ),
            }
          : prev,
      );
    } catch (err) {
      setConfirmErrors((prev) => ({
        ...prev,
        [escrowId]: err instanceof Error ? err.message : "Unable to confirm receipt",
      }));
    } finally {
      setConfirmLoading((prev) => ({ ...prev, [escrowId]: false }));
    }
  }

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
  const postPurchaseItems = useMemo(() => purchases.filter((txn) => Boolean(txn.escrow?.status)), [purchases]);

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
                  <th>Action</th>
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
                    <td>
                      <div className="buyer-action-cell">
                        <Button size="xs" onClick={() => handlePayNow(auction.id)} disabled={Boolean(paymentLoading[auction.id])}>
                          {paymentLoading[auction.id] ? "Starting payment…" : "Pay via PayChangu"}
                        </Button>
                        {paymentErrors[auction.id] ? <div className="buyer-payment-error">{paymentErrors[auction.id]}</div> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="buyer-section buyer-post-purchase-section">
        <div className="buyer-section-header">
          <div>
            <h2>Post-purchase handover</h2>
            <p>Track escrow releases, chat links, and receipt confirmations.</p>
          </div>
          <Link href="/dashboard/buyer/handovers">
            <Button variant="ghost" size="sm">
              Open post-purchase hub
            </Button>
          </Link>
        </div>
        {loading ? (
          <div className="buyer-section-empty">Loading handover data…</div>
        ) : postPurchaseItems.length === 0 ? (
          <div className="buyer-section-empty">No current handovers. Complete a purchase to unlock the workspace.</div>
        ) : (
          <div className="buyer-post-purchase-grid">
            {postPurchaseItems.map((txn) => {
              const sellerContactHref = buildBuyerContactLink(txn);
              const contactLabel = getBuyerContactLabel(txn);
              const isExternalContact = sellerContactHref.startsWith("https://") || sellerContactHref.startsWith("http://");
              const contactTarget = isExternalContact ? "_blank" : undefined;
              const contactRel = isExternalContact ? "noreferrer" : undefined;
              return (
                <article key={txn.id} className="buyer-post-purchase-card">
                  <header className="buyer-post-purchase-card-header">
                    <div>
                      <p className="buyer-post-purchase-card-title">{txn.auction ? txn.auction.title : txn.type}</p>
                      <div className="buyer-post-purchase-card-meta">
                        <span className="buyer-post-purchase-amount">{formatCurrency(txn.grossAmount)}</span>
                        {txn.escrow?.handoverDeadline ? (
                          <span className="buyer-post-purchase-meta-text">
                            Deadline {formatRelativeTime(txn.escrow.handoverDeadline)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <span
                      className={`buyer-badge buyer-badge-${getEscrowBadgeVariant(txn.escrow?.status)} buyer-post-purchase-badge`}
                    >
                      {formatEscrowLabel(txn.escrow?.status)}
                    </span>
                  </header>

                  <div className="buyer-post-purchase-body">
                    <p className="buyer-post-purchase-note">
                      {txn.escrow?.notes ??
                        "Awaiting PayChangu payment confirmation. Once escrow releases you can chat with the seller and confirm receipt."}
                    </p>
                    {txn.escrow?.releasedAt ? (
                      <p className="buyer-post-purchase-hint">
                        Released {formatRelativeTime(txn.escrow.releasedAt)} · confirm receipt to release funds.
                      </p>
                    ) : txn.escrow?.status === "held" ? (
                      <p className="buyer-post-purchase-hint">
                        Paid amount held in escrow. Hang tight while we verify the handover.
                      </p>
                    ) : null}
                    <div className="buyer-post-purchase-actions">
                      <Link href="/dashboard/buyer/handovers" className="buyer-post-purchase-link">
                        View handover timeline
                      </Link>
                      <a href={sellerContactHref} className="buyer-post-purchase-link" target={contactTarget} rel={contactRel}>
                        {contactLabel}
                      </a>
                      {txn.escrow?.status === "released" && !txn.escrow.confirmedAt ? (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => void handleConfirmReceipt(txn)}
                          disabled={Boolean(txn.escrow?.id && confirmLoading[txn.escrow.id])}
                        >
                          {txn.escrow?.id && confirmLoading[txn.escrow.id] ? "Confirming…" : "Confirm receipt"}
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <footer className="buyer-post-purchase-contact">
                    {txn.auction?.seller?.name ? (
                      <span>
                        Seller · <strong>{txn.auction.seller.name}</strong>
                      </span>
                    ) : (
                      <span>Seller contact not available yet.</span>
                    )}
                    {txn.auction?.seller?.email ? <span>{txn.auction.seller.email}</span> : null}
                    {txn.auction?.seller?.phone ? <span>{txn.auction.seller.phone}</span> : null}
                  </footer>
                </article>
              );
            })}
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
                  <th>Escrow</th>
                  <th>Payment</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((txn) => {
                  const auctionHref = txn.auction ? `/auctions/${txn.auction.id}?handover=true` : null;
                  return (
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
                    <td>
                      {txn.escrow ? (
                        <>
                          <span className={`buyer-badge buyer-badge-${getEscrowBadgeVariant(txn.escrow.status)}`}>
                            {formatEscrowLabel(txn.escrow.status)}
                          </span>
                          {txn.escrow.handoverDeadline ? (
                            <div className="buyer-escrow-meta">Deadline {formatDate(txn.escrow.handoverDeadline)}</div>
                          ) : null}
                          {txn.escrow.confirmedAt ? (
                            <div className="buyer-escrow-meta">Receipt confirmed {formatRelativeTime(txn.escrow.confirmedAt)}</div>
                          ) : null}
                        </>
                      ) : (
                        <span className="buyer-badge buyer-badge-muted">Not tracked</span>
                      )}
                    </td>
                    <td>
                      <div className="buyer-purchase-breakdown">
                        <div className="buyer-purchase-line">
                          <span>Gross</span>
                          <strong>{formatCurrency(txn.grossAmount)}</strong>
                        </div>
                        <div className="buyer-purchase-line">
                          <span>Commission</span>
                          <strong>{formatCurrency(txn.commissionAmount ?? 0)}</strong>
                        </div>
                        <div className="buyer-purchase-line">
                          <span>Net</span>
                          <strong>{formatCurrency(txn.netAmount)}</strong>
                        </div>
                      </div>
                      {txn.escrow?.status === "released" ? (
                        <div className="buyer-handover-note">
                          <p>
                            Chat and handover coordination unlock once escrow is released. Coordinate delivery with the seller, then confirm receipt when you are satisfied.
                          </p>
                          <div className="buyer-handover-actions">
                            {auctionHref ? (
                              <Link href={auctionHref} className="buyer-handover-link">
                                View handover board
                              </Link>
                            ) : (
                              <span className="buyer-handover-link">Handover board will be visible here.</span>
                            )}
                            <Link href="/dashboard/buyer/handovers" className="buyer-handover-link">
                              Open post-purchase hub
                            </Link>
                          </div>
                        </div>
                      ) : null}
                      {txn.escrow?.status === "released" && !txn.escrow.confirmedAt ? (
                        <div className="buyer-action-cell">
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => handleConfirmReceipt(txn)}
                            disabled={Boolean(confirmLoading[txn.escrow.id])}
                          >
                            {confirmLoading[txn.escrow.id] ? "Confirming…" : "Confirm receipt"}
                          </Button>
                          <div className="buyer-confirm-note">Funds will be released to the seller.</div>
                          {confirmErrors[txn.escrow.id] ? (
                            <div className="buyer-confirm-error">{confirmErrors[txn.escrow.id]}</div>
                          ) : null}
                        </div>
                      ) : txn.escrow?.confirmedAt ? (
                        <div className="buyer-confirm-note">Receipt confirmed</div>
                      ) : null}
                    </td>
                    <td>{txn.createdAt ? formatRelativeTime(txn.createdAt) : "—"}</td>
                  </tr>
                );
              })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
