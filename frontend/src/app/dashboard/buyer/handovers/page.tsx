"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { AppLoadingSpinner } from "@/components/ui/spinners";
import { formatCurrency, formatDate, formatRelativeTime } from "@/lib/format";
import {
  BuyerDashboardResponse,
  BuyerPurchaseRecord,
  confirmBuyerEscrowReceipt,
  fetchBuyerDashboard,
  fetchTransactionMessages,
  openBuyerDispute,
  sendTransactionMessage,
  TransactionMessage,
} from "@/lib/api-buyer";
import { getStoredUser } from "@/lib/auth-storage";
import "./handovers.css";

function formatEscrowLabel(status?: string | null) {
  if (!status) return "Awaiting payment";
  return status.replace(/_/g, " ");
}

const DISPUTE_WINDOW_MS = 48 * 60 * 60 * 1000;

function useMessageLink(txn: BuyerPurchaseRecord) {
  const title = txn.auction?.title ?? "your auction";
  const email = txn.auction?.seller?.email;
  const phone = txn.auction?.seller?.phone;
  if (email) {
    return `mailto:${email}?subject=${encodeURIComponent(`Handover for ${title}`)}`;
  }
  if (phone) {
    return `tel:${phone}`;
  }
  return txn.auction?.id ? `/auctions/${txn.auction.id}?handover=true` : "/dashboard";
}

export default function BuyerHandoverPage() {
  const [dashboard, setDashboard] = useState<BuyerDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmLoading, setConfirmLoading] = useState<Record<string, boolean>>({});
  const [confirmErrors, setConfirmErrors] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<Record<string, TransactionMessage[]>>({});
  const [loadingMessages, setLoadingMessages] = useState<Record<string, boolean>>({});
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const [messageErrors, setMessageErrors] = useState<Record<string, string>>({});
  const [sendingMessage, setSendingMessage] = useState<Record<string, boolean>>({});
  const [disputeDrafts, setDisputeDrafts] = useState<Record<string, string>>({});
  const [disputeLoading, setDisputeLoading] = useState<Record<string, boolean>>({});
  const [disputeErrors, setDisputeErrors] = useState<Record<string, string>>({});
  const [disputeSuccess, setDisputeSuccess] = useState<Record<string, string>>({});
  const user = useMemo(() => getStoredUser(), []);

  useEffect(() => {
    let cancelled = false;
    async function loadDashboard() {
      setLoading(true);
      setError(null);
      try {
        const payload = await fetchBuyerDashboard();
        if (!cancelled) setDashboard(payload);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load handover status");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadDashboard();
    return () => {
      cancelled = true;
    };
  }, []);

  const handovers = useMemo(() => {
    if (!dashboard) return [];
    return dashboard.recentPurchases.filter((txn) => Boolean(txn.escrow));
  }, [dashboard]);

  const loadMessagesFor = useCallback(async (transactionId: string) => {
    setLoadingMessages((prev) => ({ ...prev, [transactionId]: true }));
    setMessageErrors((prev) => ({ ...prev, [transactionId]: "" }));
    try {
      const data = await fetchTransactionMessages(transactionId);
      setMessages((prev) => ({ ...prev, [transactionId]: data }));
    } catch (err) {
      setMessageErrors((prev) => ({
        ...prev,
        [transactionId]: err instanceof Error ? err.message : "Unable to load conversation",
      }));
    } finally {
      setLoadingMessages((prev) => ({ ...prev, [transactionId]: false }));
    }
  }, []);

  const handleSendMessage = useCallback(
    async (transactionId: string) => {
      const draft = (messageDrafts[transactionId] ?? "").trim();
      if (!draft) {
        setMessageErrors((prev) => ({ ...prev, [transactionId]: "Type a message first." }));
        return;
      }
      setSendingMessage((prev) => ({ ...prev, [transactionId]: true }));
      setMessageErrors((prev) => ({ ...prev, [transactionId]: "" }));
      try {
        const created = await sendTransactionMessage(transactionId, draft);
        setMessages((prev) => ({
          ...prev,
          [transactionId]: [...(prev[transactionId] ?? []), created],
        }));
        setMessageDrafts((prev) => ({ ...prev, [transactionId]: "" }));
      } catch (err) {
        setMessageErrors((prev) => ({
          ...prev,
          [transactionId]: err instanceof Error ? err.message : "Unable to send message",
        }));
      } finally {
        setSendingMessage((prev) => ({ ...prev, [transactionId]: false }));
      }
    },
    [messageDrafts],
  );

  const handleOpenDispute = useCallback(
    async (txn: BuyerPurchaseRecord) => {
      const draft = (disputeDrafts[txn.id] ?? "").trim();
      if (!draft) {
        setDisputeErrors((prev) => ({ ...prev, [txn.id]: "Summarize the issue to open a dispute." }));
        return;
      }
      setDisputeLoading((prev) => ({ ...prev, [txn.id]: true }));
      setDisputeErrors((prev) => ({ ...prev, [txn.id]: "" }));
      try {
        await openBuyerDispute(txn.id, { reason: draft });
        setDisputeSuccess((prev) => ({ ...prev, [txn.id]: "Dispute submitted; admin will follow up." }));
        setDisputeDrafts((prev) => ({ ...prev, [txn.id]: "" }));
      } catch (err) {
        setDisputeErrors((prev) => ({
          ...prev,
          [txn.id]: err instanceof Error ? err.message : "Unable to open dispute",
        }));
      } finally {
        setDisputeLoading((prev) => ({ ...prev, [txn.id]: false }));
      }
    },
    [disputeDrafts],
  );

  useEffect(() => {
    handovers.forEach((txn) => {
      if (!messages[txn.id] && !loadingMessages[txn.id]) {
        void loadMessagesFor(txn.id);
      }
    });
  }, [handovers, loadMessagesFor, loadingMessages, messages]);

  async function handleConfirmReceipt(txn: BuyerPurchaseRecord) {
    const escrowId = txn.escrow?.id;
    if (!escrowId) return;
    setConfirmLoading((prev) => ({ ...prev, [escrowId]: true }));
    setConfirmErrors((prev) => ({ ...prev, [escrowId]: "" }));
    try {
      await confirmBuyerEscrowReceipt(escrowId);
      const now = new Date().toISOString();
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
                            confirmedAt: now,
                          }
                        : null,
                    }
                  : item,
              ),
            }
          : prev,
      );
    } catch (err) {
      setConfirmErrors((prev) => ({ ...prev, [escrowId]: err instanceof Error ? err.message : "Unable to confirm receipt" }));
    } finally {
      setConfirmLoading((prev) => ({ ...prev, [escrowId]: false }));
    }
  }

  function buildTimeline(txn: BuyerPurchaseRecord) {
    const escrow = txn.escrow;
    return [
      {
        label: "Payment recorded",
        meta: txn.createdAt ? formatRelativeTime(txn.createdAt) : "Pending",
        done: txn.status === "completed",
      },
      {
        label: "Escrow released",
        meta: escrow?.releasedAt ? formatRelativeTime(escrow.releasedAt) : "Waiting for confirmation",
        done: escrow?.status === "released",
      },
      {
        label: "Receipt confirmed",
        meta: escrow?.confirmedAt ? formatRelativeTime(escrow.confirmedAt) : "Confirm once goods arrive",
        done: Boolean(escrow?.confirmedAt),
      },
    ];
  }

  const disputeWindowOpen = (txn: BuyerPurchaseRecord) => {
    const confirmed = txn.escrow?.confirmedAt;
    if (!confirmed) return false;
    const elapsed = Date.now() - new Date(confirmed).getTime();
    return elapsed <= DISPUTE_WINDOW_MS;
  };

  return (
    <section className="buyer-handover-page">
      <div className="buyer-handover-hero">
        <p className="buyer-handover-kicker">Post-purchase</p>
        <h1>Coordinate delivery and close the loop</h1>
        <p>
          View every escrow record, chat cue, and receipt confirmation tied to completed auctions. Once PayChangu
          marks the payment as released, you can coordinate with the seller and confirm receipt to release funds.
        </p>
        <div className="buyer-handover-actions">
          <Link href="/dashboard">
            <Button size="sm" variant="ghost">
              Back to dashboard
            </Button>
          </Link>
          <Link href="/auctions">
            <Button size="sm" variant="ghost">
              Browse auctions
            </Button>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="buyer-handover-spinner">
          <AppLoadingSpinner label="Loading handovers" />
        </div>
      ) : error ? (
        <p className="buyer-handover-error">{error}</p>
      ) : handovers.length === 0 ? (
        <div className="buyer-handover-empty">
          <p>No escrow activity to display. Complete a payment to unlock the handover workspace.</p>
        </div>
      ) : (
        <div className="buyer-handover-grid">
          {handovers.map((txn) => (
            <article key={txn.id} className="buyer-handover-card">
              <header className="buyer-handover-card-header">
                <div>
                  <p className="buyer-handover-card-title">{txn.auction?.title ?? txn.type}</p>
                  <div className="buyer-handover-meta">
                    <span>{formatCurrency(txn.grossAmount)}</span>
                    <span>
                      Escrow · <strong>{formatEscrowLabel(txn.escrow?.status)}</strong>
                    </span>
                  </div>
                </div>
                <span
                  className={`buyer-handover-chip buyer-handover-chip--${txn.escrow?.status ?? "held"}`}>
                  {txn.escrow?.status === "released"
                    ? "Escrow released"
                    : txn.escrow?.status === "confirmed"
                    ? "Receipt confirmed"
                    : "Awaiting release"}
                </span>
              </header>

              <div className="buyer-handover-card-body">
                <div className="buyer-handover-timeline">
                  {buildTimeline(txn).map((step) => (
                    <div
                      key={step.label}
                      className="buyer-handover-step"
                    >
                      <span
                        className={`buyer-handover-step-bullet${step.done ? " buyer-handover-step-bullet--active" : ""}`}
                        aria-hidden="true"
                      />
                      <div className="buyer-handover-step-text">
                        <p className="buyer-handover-step-label">{step.label}</p>
                        <p className="buyer-handover-step-meta">{step.meta}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="buyer-handover-chat">
                  <p className="buyer-handover-chat-label">Buyer-seller chat</p>
                  <div className="buyer-handover-messages">
                    {loadingMessages[txn.id] ? (
                      <p className="buyer-handover-message-empty">Loading conversation…</p>
                    ) : messageErrors[txn.id] ? (
                      <p className="buyer-handover-error">{messageErrors[txn.id]}</p>
                    ) : messages[txn.id]?.length ? (
                      messages[txn.id].map((message) => {
                        const isSelf = message.senderId === user?.id;
                        return (
                          <div
                            key={message.id}
                            className={`buyer-handover-message${isSelf ? " buyer-handover-message--self" : ""}`}
                          >
                            <span className="buyer-handover-message-author">
                              {message.isSystemMessage ? "System" : isSelf ? "You" : "Seller"}
                            </span>
                            <p className="buyer-handover-message-content">{message.content ?? "Sent an attachment"}</p>
                            {message.createdAt ? (
                              <span className="buyer-handover-message-time">{formatRelativeTime(message.createdAt)}</span>
                            ) : null}
                          </div>
                        );
                      })
                    ) : (
                      <p className="buyer-handover-message-empty">No chat messages yet. Start the conversation.</p>
                    )}
                  </div>
                  <div className="buyer-handover-message-controls">
                    <textarea
                      className="buyer-handover-textarea"
                      placeholder="Update the seller on delivery or ask a question"
                      value={messageDrafts[txn.id] ?? ""}
                      onChange={(event) => setMessageDrafts((prev) => ({ ...prev, [txn.id]: event.target.value }))}
                    />
                    <div className="buyer-handover-message-actions">
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => void handleSendMessage(txn.id)}
                        disabled={Boolean(sendingMessage[txn.id])}
                      >
                        {sendingMessage[txn.id] ? "Sending…" : "Send message"}
                      </Button>
                    </div>
                  </div>
                </div>

                {disputeWindowOpen(txn) ? (
                  <div className="buyer-handover-dispute">
                    <p className="buyer-handover-dispute-title">Open a dispute (48-hour window)</p>
                    <textarea
                      className="buyer-handover-textarea"
                      placeholder="Describe the issue for the admin team"
                      value={disputeDrafts[txn.id] ?? ""}
                      onChange={(event) => setDisputeDrafts((prev) => ({ ...prev, [txn.id]: event.target.value }))}
                    />
                    <div className="buyer-handover-dispute-actions">
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => void handleOpenDispute(txn)}
                        disabled={Boolean(disputeLoading[txn.id])}
                      >
                        {disputeLoading[txn.id] ? "Submitting…" : "Open dispute"}
                      </Button>
                      {disputeSuccess[txn.id] ? <p className="buyer-handover-dispute-note">{disputeSuccess[txn.id]}</p> : null}
                    </div>
                    {disputeErrors[txn.id] ? <p className="buyer-handover-error">{disputeErrors[txn.id]}</p> : null}
                  </div>
                ) : txn.escrow?.confirmedAt ? (
                  <p className="buyer-handover-note">Dispute window closed {formatRelativeTime(txn.escrow.confirmedAt)}.</p>
                ) : null}

                <div className="buyer-handover-actions">
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      const href = useMessageLink(txn);
                      if (typeof window !== "undefined") {
                        window.location.assign(href);
                      }
                    }}
                  >
                    Contact seller
                  </Button>
                  {txn.auction?.id ? (
                    <Link href={`/auctions/${txn.auction.id}?handover=true`} className="buyer-handover-link">
                      View handover board
                    </Link>
                  ) : null}
                  {txn.escrow?.status === "released" && !txn.escrow.confirmedAt ? (
                    <Button
                      size="xs"
                      variant="default"
                      onClick={() => void handleConfirmReceipt(txn)}
                      disabled={Boolean(txn.escrow?.id && confirmLoading[txn.escrow.id])}
                    >
                      {txn.escrow?.id && confirmLoading[txn.escrow.id] ? "Confirming…" : "Confirm receipt"}
                    </Button>
                  ) : null}
                </div>

                <div className="buyer-handover-contact">
                  <span>
                    {txn.auction?.seller?.name ? (
                      <strong>{txn.auction.seller.name}</strong>
                    ) : (
                      <strong>Seller contact</strong>
                    )}
                    {txn.auction?.seller?.email ? ` · ${txn.auction.seller.email}` : ""}
                    {txn.auction?.seller?.phone ? ` · ${txn.auction.seller.phone}` : ""}
                  </span>
                  {txn.escrow?.handoverDeadline ? (
                    <span>Deadline: {formatDate(txn.escrow.handoverDeadline)}</span>
                  ) : null}
                  {txn.escrow?.notes ? <span>{txn.escrow.notes}</span> : null}
                </div>

                {txn.escrow?.confirmedAt ? (
                  <p className="buyer-handover-note">
                    Receipt confirmed {formatRelativeTime(txn.escrow.confirmedAt)} · Funds will be released to the seller.
                  </p>
                ) : (
                  <p className="buyer-handover-note">
                    You have {txn.escrow?.handoverDeadline ? formatRelativeTime(txn.escrow.handoverDeadline) : "a limited window"} to
                    confirm receipt, or open a dispute within 48 hours of delivery.
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
