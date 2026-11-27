"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { AppLoadingSpinner } from "@/components/ui/spinners";
import { formatCurrency, formatDate, formatRelativeTime } from "@/lib/format";
import {
  fetchSellerHandovers,
  markSellerHandoverReady,
  type SellerHandoverItem,
} from "@/lib/api-seller";
import {
  fetchTransactionMessages,
  sendTransactionMessage,
  type TransactionMessage,
} from "@/lib/api-buyer";
import { getStoredUser } from "@/lib/auth-storage";
import "./handovers.css";

const STAGE_LABELS = {
  payment: "Payment recorded",
  release: "Escrow released",
  ready: "Ready for collection",
  confirmation: "Buyer confirmed receipt",
} as const;

export default function SellerHandoverPage() {
  const [handovers, setHandovers] = useState<SellerHandoverItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, TransactionMessage[]>>({});
  const [loadingMessages, setLoadingMessages] = useState<Record<string, boolean>>({});
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const [messageErrors, setMessageErrors] = useState<Record<string, string>>({});
  const [sendingMessage, setSendingMessage] = useState<Record<string, boolean>>({});
  const [readyNotes, setReadyNotes] = useState<Record<string, string>>({});
  const [readyLoading, setReadyLoading] = useState<Record<string, boolean>>({});
  const [readyErrors, setReadyErrors] = useState<Record<string, string>>({});
  const [readySuccess, setReadySuccess] = useState<Record<string, string>>({});
  const user = useMemo(() => getStoredUser(), []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const payload = await fetchSellerHandovers();
        if (!cancelled) {
          setHandovers(payload);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load handovers");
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

  const loadMessages = useCallback(async (transactionId: string) => {
    setLoadingMessages((prev) => ({ ...prev, [transactionId]: true }));
    setMessageErrors((prev) => ({ ...prev, [transactionId]: "" }));
    try {
      const convo = await fetchTransactionMessages(transactionId);
      setMessages((prev) => ({ ...prev, [transactionId]: convo }));
    } catch (err) {
      setMessageErrors((prev) => ({
        ...prev,
        [transactionId]: err instanceof Error ? err.message : "Unable to load conversation",
      }));
    } finally {
      setLoadingMessages((prev) => ({ ...prev, [transactionId]: false }));
    }
  }, []);

  useEffect(() => {
    handovers.forEach((txn) => {
      if (!messages[txn.transactionId] && !loadingMessages[txn.transactionId]) {
        void loadMessages(txn.transactionId);
      }
    });
  }, [handovers, loadMessages, loadingMessages, messages]);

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
        setMessages((prev) => ({ ...prev, [transactionId]: [...(prev[transactionId] ?? []), created] }));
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

  const handleMarkReady = useCallback(
    async (txn: SellerHandoverItem) => {
      setReadyLoading((prev) => ({ ...prev, [txn.transactionId]: true }));
      setReadyErrors((prev) => ({ ...prev, [txn.transactionId]: "" }));
      setReadySuccess((prev) => ({ ...prev, [txn.transactionId]: "" }));
      const note = readyNotes[txn.transactionId]?.trim() ?? "";
      try {
        await markSellerHandoverReady(txn.transactionId, note || undefined);
        const message = note ? `Marked ready with note: ${note}` : "Marked ready for collection/delivery.";
        setReadySuccess((prev) => ({ ...prev, [txn.transactionId]: message }));
        setHandovers((prev) =>
          prev.map((item) =>
            item.transactionId === txn.transactionId
              ? {
                  ...item,
                  escrow: {
                    ...item.escrow,
                    notes: note
                      ? `Seller ready for collection/delivery: ${note}`
                      : "Seller marked the item ready for collection/delivery.",
                  },
                }
              : item,
          ),
        );
      } catch (err) {
        setReadyErrors((prev) => ({
          ...prev,
          [txn.transactionId]: err instanceof Error ? err.message : "Unable to mark ready",
        }));
      } finally {
        setReadyLoading((prev) => ({ ...prev, [txn.transactionId]: false }));
      }
    },
    [readyNotes],
  );

  const buildTimeline = (txn: SellerHandoverItem) => {
    const escrow = txn.escrow;
    const ready = escrow.notes?.toLowerCase().includes("ready") ?? false;
    return [
      {
        label: STAGE_LABELS.payment,
        meta: txn.createdAt ? formatRelativeTime(txn.createdAt) : "Pending",
        done: Boolean(txn.createdAt),
      },
      {
        label: STAGE_LABELS.release,
        meta: escrow.releasedAt ? formatRelativeTime(escrow.releasedAt) : "Waiting for PayChangu",
        done: escrow.status === "released",
      },
      {
        label: STAGE_LABELS.ready,
        meta: escrow.notes && ready ? escrow.notes : "Mark ready when goods are packed",
        done: ready,
      },
      {
        label: STAGE_LABELS.confirmation,
        meta: escrow.confirmedAt ? formatRelativeTime(escrow.confirmedAt) : "Awaiting buyer",
        done: Boolean(escrow.confirmedAt),
      },
    ];
  };

  const buildContactLink = (buyer: SellerHandoverItem["buyer"] | null) => {
    if (!buyer) return "/dashboard";
    if (buyer.email) {
      return `mailto:${buyer.email}?subject=Handover%20update`;
    }
    if (buyer.phone) {
      return `tel:${buyer.phone}`;
    }
    return "/dashboard";
  };

  return (
    <section className="seller-handover-page">
      <div className="seller-handover-hero">
        <div>
          <p className="seller-handover-kicker">Post-purchase</p>
          <h1>Coordinate handovers and chat with buyers</h1>
          <p>
            Track every escrow record, message thread, and readiness milestone from the seller console. Once PayChangu
            releases funds, mark the asset ready and keep buyers informed through the shared chat.
          </p>
        </div>
        <div className="seller-handover-hero-actions">
          <Link href="/dashboard">
            <Button size="sm" variant="ghost">
              Back to dashboard
            </Button>
          </Link>
          <Link href="/dashboard/buyer/handovers">
            <Button size="sm" variant="outline">
              View buyer hub
            </Button>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="seller-handover-spinner">
          <AppLoadingSpinner label="Loading handovers" />
        </div>
      ) : error ? (
        <p className="seller-handover-error">{error}</p>
      ) : handovers.length === 0 ? (
        <div className="seller-handover-empty">
          <p>No handovers require attention yet. Payment and escrow activity will appear here.</p>
        </div>
      ) : (
        <div className="seller-handover-grid">
          {handovers.map((txn) => (
            <article key={txn.transactionId} className="seller-handover-card">
              <header className="seller-handover-card-header">
                <div>
                  <p className="seller-handover-card-title">{txn.auctionTitle ?? txn.transactionId}</p>
                  <div className="seller-handover-meta">
                    <span>{formatCurrency(txn.escrow.heldAmount)}</span>
                    <span>
                      Escrow · <strong>{txn.escrow.status ?? "held"}</strong>
                    </span>
                  </div>
                </div>
                <span className={`seller-handover-chip seller-handover-chip--${txn.escrow.status ?? "held"}`}>
                  {txn.escrow.status === "released"
                    ? "Escrow released"
                    : txn.escrow.status === "disputed"
                    ? "Disputed"
                    : "Awaiting release"}
                </span>
              </header>

              <div className="seller-handover-card-body">
                <div className="seller-handover-timeline">
                  {buildTimeline(txn).map((step) => (
                    <div className="seller-handover-step" key={step.label}>
                      <span
                        className={`seller-handover-step-bullet${step.done ? " seller-handover-step-bullet--active" : ""}`}
                        aria-hidden="true"
                      />
                      <div className="seller-handover-step-text">
                        <p className="seller-handover-step-label">{step.label}</p>
                        <p className="seller-handover-step-meta">{step.meta}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="seller-handover-chat">
                  <p className="seller-handover-chat-label">Buyer chat</p>
                  <div className="seller-handover-messages">
                    {loadingMessages[txn.transactionId] ? (
                      <p className="seller-handover-message-empty">Loading conversation…</p>
                    ) : messageErrors[txn.transactionId] ? (
                      <p className="seller-handover-error">{messageErrors[txn.transactionId]}</p>
                    ) : messages[txn.transactionId]?.length ? (
                      messages[txn.transactionId].map((message) => {
                        const isSelf = message.senderId === user?.id;
                        return (
                          <div
                            key={message.id}
                            className={`seller-handover-message${isSelf ? " seller-handover-message--self" : ""}`}
                          >
                            <span className="seller-handover-message-author">
                              {message.isSystemMessage ? "System" : isSelf ? "You" : "Buyer"}
                            </span>
                            <p className="seller-handover-message-content">{message.content ?? "Sent an attachment"}</p>
                            {message.createdAt ? (
                              <span className="seller-handover-message-time">{formatRelativeTime(message.createdAt)}</span>
                            ) : null}
                          </div>
                        );
                      })
                    ) : (
                      <p className="seller-handover-message-empty">No messages yet. Start the conversation.</p>
                    )}
                  </div>
                  <div className="seller-handover-message-controls">
                    <textarea
                      className="seller-handover-textarea"
                      placeholder="Share a delivery note or coordinate handover"
                      value={messageDrafts[txn.transactionId] ?? ""}
                      onChange={(event) =>
                        setMessageDrafts((prev) => ({ ...prev, [txn.transactionId]: event.target.value }))
                      }
                    />
                    <div className="seller-handover-message-actions">
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => void handleSendMessage(txn.transactionId)}
                        disabled={Boolean(sendingMessage[txn.transactionId])}
                      >
                        {sendingMessage[txn.transactionId] ? "Sending…" : "Send message"}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="seller-handover-actions">
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      const href = buildContactLink(txn.buyer);
                      if (typeof window !== "undefined") {
                        window.location.assign(href);
                      }
                    }}
                  >
                    Contact buyer
                  </Button>
                  {txn.escrow.status === "released" && !txn.escrow.confirmedAt ? (
                    <div className="seller-handover-ready">
                      <textarea
                        className="seller-handover-note-input"
                        placeholder="Note (optional)"
                        value={readyNotes[txn.transactionId] ?? ""}
                        onChange={(event) =>
                          setReadyNotes((prev) => ({ ...prev, [txn.transactionId]: event.target.value }))
                        }
                      />
                      <Button
                        size="xs"
                        variant="default"
                        onClick={() => void handleMarkReady(txn)}
                        disabled={Boolean(readyLoading[txn.transactionId])}
                      >
                        {readyLoading[txn.transactionId] ? "Submitting…" : "Mark ready"}
                      </Button>
                    </div>
                  ) : null}
                  {txn.auctionId ? (
                    <Link href={`/auctions/${txn.auctionId}?handover=true`} className="seller-handover-link">
                      View auction handover board
                    </Link>
                  ) : null}
                </div>

                {readyErrors[txn.transactionId] ? (
                  <p className="seller-handover-error">{readyErrors[txn.transactionId]}</p>
                ) : readySuccess[txn.transactionId] ? (
                  <p className="seller-handover-note">{readySuccess[txn.transactionId]}</p>
                ) : null}

                {txn.escrow.notes ? <p className="seller-handover-note">{txn.escrow.notes}</p> : null}

                {txn.escrow.handoverDeadline ? (
                  <p className="seller-handover-note">Handover deadline: {formatDate(txn.escrow.handoverDeadline)}</p>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
