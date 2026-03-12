"use client";

import { useAutoAnimate } from "@formkit/auto-animate/react";
import { Activity, Clock3, Loader2, Wifi, WifiOff } from "lucide-react";
import { io, Socket } from "socket.io-client";
import { toast } from "sonner";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BidTable } from "@/components/auctions/bid-table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiRequestError, ensureCsrfCookie, getCsrfCookieToken, placeBid, API_BASE_URL, type PlaceBidPlacedResponse } from "@/lib/api";
import { hasStoredSession } from "@/lib/auth-storage";
import { formatCurrency, formatCurrencyWhole, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Auction, Bid } from "@/types/auction";

type ConnectionState = "idle" | "connected" | "disconnected" | "error";

interface RealtimeAuctionPanelProps {
  auctionId: string;
  initialAuction: Auction;
  initialBids: Bid[];
  initialNowMs: number;
}

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

function getRemainingSeconds(endTime: string, nowMs: number): number {
  const ms = new Date(endTime).getTime() - nowMs;
  return Math.max(0, Math.floor(ms / 1000));
}

function formatCountdown(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

function getMinimumAllowedBid(auction: Auction): number {
  return auction.currentPrice + (auction.minBidIncrement ?? 0);
}

function parseBidInput(value: string): number | null {
  const normalized = value.replaceAll(",", "").trim();
  if (!normalized) return null;
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) return null;
  return Math.floor(amount);
}

function getEstimatedValue(auction: Auction): number {
  const candidates = [auction.buyItNowPrice, auction.reservePrice, auction.startingPrice * 1.5].filter(
    (value): value is number => typeof value === "number" && value > 0,
  );
  return candidates.length ? Math.max(...candidates) : auction.currentPrice || auction.startingPrice;
}

function ringColor(percentage: number): string {
  if (percentage < 0.5) return "var(--color-brand-primary)";
  if (percentage < 0.8) return "var(--color-warning)";
  return "var(--color-danger)";
}

type TimerState = "countdown" | "urgent" | "bid" | "bonus" | "ended";

function timerArcColor(state: TimerState, ratio: number): string {
  if (state === "bonus") return "var(--color-success)";
  if (state === "bid") return "var(--color-danger)";
  if (state === "urgent") return "var(--color-danger)";
  if (state === "ended") return "var(--app-border)";
  if (ratio > 0.5) return "var(--color-brand-primary)";
  if (ratio > 0.2) return "var(--color-warning)";
  return "var(--color-danger)";
}

function timerState(secondsLeft: number, flash: "none" | "bid" | "bonus"): TimerState {
  if (secondsLeft <= 0) return "ended";
  if (flash === "bonus") return "bonus";
  if (flash === "bid") return "bid";
  if (secondsLeft <= 10) return "urgent";
  return "countdown";
}

function BidProgressBar({ progress }: { progress: number }) {
  const clamped = Math.min(Math.max(progress, 0), 1);
  return (
    <div className="mt-2 w-full">
      <div className="h-2 w-full rounded-full bg-[var(--app-border)] overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{
            width: `${Math.round(clamped * 100)}%`,
            background: ringColor(clamped),
            transition: "width 0.3s ease, background 0.3s ease",
          }}
        />
      </div>
      <div className="mt-1 text-xs font-medium" style={{ color: "var(--app-muted)" }}>
        Bid vs est. {Math.round(clamped * 100)}%
      </div>
    </div>
  );
}

function formatRingAmount(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

function mergeIncomingBids(current: Bid[], entries: Bid[]): Bid[] {
  const next = [...entries, ...current].filter((entry): entry is Bid => Boolean(entry?.id));
  const seen = new Set<string>();
  return next.filter((entry) => {
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  });
}

function isPlacedBidResponse(payload: Awaited<ReturnType<typeof placeBid>>): payload is PlaceBidPlacedResponse {
  return "bid" in payload && Boolean(payload.bid?.id);
}

function getStatusStyles(status: Auction["status"]) {
  if (status === "active") {
    return {
      background: "var(--color-success-muted)",
      color: "var(--color-success)",
      borderColor: "var(--color-success)",
    };
  }
  if (status === "ended" || status === "cancelled" || status === "rejected") {
    return {
      background: "var(--color-danger-muted)",
      color: "var(--color-danger)",
      borderColor: "var(--color-danger)",
    };
  }

  return {
    background: "var(--color-surface-muted)",
    color: "var(--app-muted)",
    borderColor: "var(--app-border)",
  };
}

export function RealtimeAuctionPanel({ auctionId, initialAuction, initialBids, initialNowMs }: RealtimeAuctionPanelProps) {
  const [auction, setAuction] = useState<Auction>(initialAuction);
  const [bids, setBids] = useState<Bid[]>(initialBids);
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [connectionMessage, setConnectionMessage] = useState<string>("Connecting...");
  const [remainingSeconds, setRemainingSeconds] = useState<number>(getRemainingSeconds(initialAuction.endTime, initialNowMs));
  const [bidInput, setBidInput] = useState<string>(String(getMinimumAllowedBid(initialAuction)));
  const [formError, setFormError] = useState<string>("");
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [pendingAmount, setPendingAmount] = useState<number | null>(null);
  const [maxBidInput, setMaxBidInput] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [selectedImage, setSelectedImage] = useState<string>("/image.jpg");
  const [imageDialogOpen, setImageDialogOpen] = useState<boolean>(false);
  const [hasSession, setHasSession] = useState<boolean>(false);
  const [animatedParent] = useAutoAnimate();
  const [recentCount, setRecentCount] = useState<number>(20);
  const [flashState, setFlashState] = useState<"none" | "bid" | "bonus">("none");
  const [flashAmount, setFlashAmount] = useState<number | null>(null);
  const [totalSeconds, setTotalSeconds] = useState<number>(() => Math.max(1, getRemainingSeconds(initialAuction.endTime, initialNowMs)));
  const reconnectTimer = useRef<number | null>(null);

  const minimumAllowedBid = useMemo(() => getMinimumAllowedBid(auction), [auction]);
  const estimatedValue = useMemo(() => getEstimatedValue(auction), [auction]);
  const bidProgress = useMemo(() => auction.currentPrice / Math.max(estimatedValue || 1, 1), [auction.currentPrice, estimatedValue]);
  const isAuctionClosed = auction.status !== "active" || remainingSeconds === 0;
  const galleryImages = useMemo(() => (auction.images?.length ? auction.images : ["/image.jpg"]), [auction.images]);
  const statusStyles = useMemo(() => getStatusStyles(auction.status), [auction.status]);
  const participantCount = useMemo(() => new Set(bids.map((bid) => bid.bidderAlias)).size, [bids]);
  const timeRatio = useMemo(() => Math.max(0, Math.min(1, remainingSeconds / totalSeconds)), [remainingSeconds, totalSeconds]);

  useEffect(() => {
    setHasSession(hasStoredSession());
  }, []);

  useEffect(() => {
    setSelectedImage(galleryImages[0]);
  }, [galleryImages]);

  useEffect(() => {
    setRemainingSeconds(getRemainingSeconds(auction.endTime, Date.now()));
    setTotalSeconds(Math.max(1, getRemainingSeconds(auction.endTime, Date.now())));
  }, [auction.endTime, initialNowMs]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemainingSeconds((current) => Math.max(0, current - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!hasSession) {
      setConnectionState("disconnected");
      setConnectionMessage("Realtime unavailable. Sign in to enable live updates.");
      return;
    }

    let socket: Socket | null = null;
    let cancelled = false;
    let retriedCsrf = false;

    async function ensureSession() {
      await ensureCsrfCookie();
      await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrfCookieToken() ?? "" },
        body: JSON.stringify({}),
      }).catch(() => {});
    }

    function scheduleReconnect() {
      if (cancelled) return;
      if (reconnectTimer.current) window.clearTimeout(reconnectTimer.current);
      reconnectTimer.current = window.setTimeout(() => {
        connectSocket();
      }, 2000);
    }

    async function connectSocket() {
      const csrfToken = (await ensureCsrfCookie()) ?? getCsrfCookieToken();
      if (!csrfToken || cancelled) {
        setConnectionState("disconnected");
        setConnectionMessage("Realtime unavailable.");
        return;
      }

      socket = io(SOCKET_URL, {
        transports: ["websocket"],
        withCredentials: true,
        auth: {
          token: csrfToken,
        },
      });

      socket.on("connect", () => {
        setConnectionState("connected");
        setConnectionMessage("Live updates connected");
        socket?.emit("auction:join", { auctionId });
      });

      socket.on("auction:joined", () => {
        setConnectionState("connected");
        setConnectionMessage("Subscribed to auction room");
      });

      socket.on("bid:placed", (payload: { bid: Bid; auction: Auction; autoBid?: Bid; antiSniping?: { extendedBySeconds: number } }) => {
        setAuction(payload.auction);
        setBids((prev) => mergeIncomingBids(prev, [payload.bid, ...(payload.autoBid ? [payload.autoBid] : [])]));
        setFlashAmount(payload.bid.amount);
        setFlashState(payload.antiSniping ? "bonus" : "bid");
        window.setTimeout(() => setFlashState("none"), 4500);
        if (payload.antiSniping?.extendedBySeconds) {
          const added = payload.antiSniping.extendedBySeconds;
          setTotalSeconds((prev) => prev + added);
          setRemainingSeconds((prev) => prev + added);
        }
      });

      socket.on("disconnect", () => {
        setConnectionState("disconnected");
        setConnectionMessage("Live updates reconnecting…");
        scheduleReconnect();
      });

      socket.on("socket:error", (payload: { message?: string }) => {
        setConnectionState("error");
        setConnectionMessage(payload.message ?? "Live updates reconnecting…");
        scheduleReconnect();
      });

      socket.on("connect_error", async () => {
        if (!retriedCsrf && !cancelled) {
          retriedCsrf = true;
          await ensureSession();
          const newToken = getCsrfCookieToken();
          if (newToken) {
            socket!.auth = { token: newToken };
            socket!.connect();
            return;
          }
        }
        setConnectionState("error");
        setConnectionMessage("");
        scheduleReconnect();
      });
    }

    connectSocket();

    return () => {
      cancelled = true;
      socket?.emit("auction:leave", { auctionId });
      socket?.disconnect();
      if (reconnectTimer.current) window.clearTimeout(reconnectTimer.current);
    };
  }, [auctionId, hasSession]);

  const connectionUi = useMemo(() => {
    if (connectionState === "connected") {
      return { icon: <Wifi size={14} />, label: "Live", color: "var(--color-success)" };
    }
    if (connectionState === "error") {
      return { icon: <WifiOff size={14} />, label: "Live updates reconnecting…", color: "var(--app-muted)" };
    }
    return { icon: <WifiOff size={14} />, label: "Connecting…", color: "var(--app-muted)" };
  }, [connectionMessage, connectionState]);

function startSubmit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  openBidFromInput();
}

function openBidFromInput() {
  setFormError("");

  const amount = parseBidInput(bidInput);
  if (amount === null || amount <= 0) {
    setFormError("Enter a valid bid amount.");
    return;
  }

  const maxAmount = parseBidInput(maxBidInput);
  if (maxBidInput && maxAmount !== null && maxAmount < amount) {
    setFormError("Max auto-bid must be at least your bid amount.");
    return;
  }

  if (!hasSession) {
    setFormError("Please sign in to place a bid.");
    return;
  }

  if (amount < minimumAllowedBid) {
    setFormError(`Bid amount is too low. Minimum allowed is ${formatCurrency(minimumAllowedBid)}.`);
    return;
  }

  if (isAuctionClosed) {
    setFormError("This auction is not accepting bids.");
    return;
  }

  setPendingAmount(amount);
  setConfirmOpen(true);
}

async function confirmPlaceBid() {
  if (!pendingAmount) return;
  await placeBidAmount(pendingAmount, false);
}

async function placeBidAmount(amount: number, skipDialog: boolean) {
  await ensureCsrfCookie();

  if (!hasStoredSession()) {
    setFormError("Please sign in to place a bid.");
    setConfirmOpen(false);
    return;
  }

  if (isAuctionClosed) {
    toast.info("This auction is closed.");
    return;
  }

  setIsSubmitting(true);
  setFormError("");

  try {
    const payload = await placeBid({
      auctionId,
      amount,
      maxAmount: parseBidInput(maxBidInput) ?? undefined,
      accessToken: "",
    });

    setAuction(payload.auction);

    if (isPlacedBidResponse(payload)) {
      setBids((prev) => mergeIncomingBids(prev, [payload.bid, ...(payload.autoBid ? [payload.autoBid] : [])]));
      const nextMinimum = getMinimumAllowedBid(payload.auction);
      setBidInput(String(nextMinimum));
      if (payload.antiSniping?.extendedBySeconds) {
        toast.success(`Bid placed. Auction extended by ${payload.antiSniping.extendedBySeconds} seconds.`);
      } else {
        toast.success("Bid placed successfully.");
      }
    } else {
      const nextMinimum = getMinimumAllowedBid(payload.auction);
      setBidInput(String(Math.max(nextMinimum, payload.maxProxyAmount + (payload.auction.minBidIncrement ?? 0))));
      toast.success("Proxy maximum updated.");
    }
    if (!skipDialog) setConfirmOpen(false);
  } catch (error) {
      if (error instanceof ApiRequestError) {
        const maybeData = error.data as { minimumAllowedBid?: number } | undefined;
        if (typeof maybeData?.minimumAllowedBid === "number") {
          setBidInput(String(maybeData.minimumAllowedBid));
          const message = `${error.message}. Minimum allowed is ${formatCurrency(maybeData.minimumAllowedBid)}.`;
          setFormError(message);
          toast.error(message);
        } else if (error.statusCode === 409) {
          setFormError("");
          toast.info(error.message === "You’re already winning. Increase your max auto-bid if you want us to keep bidding higher for you."
            ? "You’re already winning. Increase your max auto-bid if you want us to keep bidding higher for you."
            : error.message);
        } else {
          setFormError("");
          toast.error(error.message);
        }
      } else {
      setFormError("");
      toast.error("Unable to place bid. Please try again.");
    }
    if (!skipDialog) setConfirmOpen(false);
  } finally {
    setPendingAmount(null);
    setIsSubmitting(false);
  }
}

  return (
    <>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.6fr_1fr]">
        <article className="rounded-2xl bg-[var(--app-surface)] p-6 shadow-sm">
          <div className="mb-4 flex gap-3">
            <div className="hidden w-20 shrink-0 space-y-2 sm:block">
              {galleryImages.map((image, idx) => (
                <button
                  key={`${image}-${idx}`}
                  type="button"
                  className={cn("w-full overflow-hidden rounded-md border")}
                  style={{
                    borderColor: "var(--app-border)",
                    boxShadow: selectedImage === image ? "0 0 0 2px var(--color-brand-primary)" : "none",
                  }}
                  onClick={() => setSelectedImage(image)}
                  aria-label={`Select image ${idx + 1}`}
                >
                  <img
                    src={image}
                    alt={`${auction.title} ${idx + 1}`}
                    className="h-14 w-full object-cover"
                    loading="lazy"
                    onError={(event) => {
                      event.currentTarget.src = "/image.jpg";
                    }}
                  />
                </button>
              ))}
            </div>
            <div className="overflow-hidden rounded-md border sm:flex-1" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
              <button
                type="button"
                className="block w-full"
                onClick={() => setImageDialogOpen(true)}
                aria-label="Open listing image"
              >
                <img
                  src={selectedImage}
                  alt={auction.title}
                  className="max-h-[460px] w-full object-contain"
                  loading="eager"
                  onError={(event) => {
                    event.currentTarget.src = "/image.jpg";
                  }}
                />
              </button>
            </div>
          </div>
          <div className="mb-4 grid grid-cols-5 gap-2 sm:hidden">
            {galleryImages.map((image, idx) => (
              <button
                key={`mobile-${image}-${idx}`}
                type="button"
                className={cn("overflow-hidden rounded-md border")}
                style={{
                  borderColor: "var(--app-border)",
                  boxShadow: selectedImage === image ? "0 0 0 2px var(--color-brand-primary)" : "none",
                }}
                onClick={() => setSelectedImage(image)}
                aria-label={`Select image ${idx + 1}`}
              >
                <img
                  src={image}
                  alt={`${auction.title} ${idx + 1}`}
                  className="h-14 w-full object-cover"
                  loading="lazy"
                  onError={(event) => {
                    event.currentTarget.src = "/image.jpg";
                  }}
                />
              </button>
            ))}
          </div>
          <div className="mb-4 flex items-center justify-between gap-4">
            <h1 className="text-2xl font-semibold" style={{ color: "var(--app-text)" }}>
              {auction.title}
            </h1>
            <span
              className="rounded-md border px-2 py-1 text-xs font-medium"
              style={{ background: statusStyles.background, color: statusStyles.color, borderColor: statusStyles.borderColor }}
            >
              {auction.status}
            </span>
          </div>

          <p className="mb-6 text-sm leading-6" style={{ color: "var(--app-muted)" }}>
            {auction.description}
          </p>

          <dl className="grid grid-cols-1 gap-3 rounded-lg border p-4 text-sm sm:grid-cols-2" style={{ borderColor: "var(--app-border)", background: "var(--color-surface-muted)" }}>
            <div>
              <dt style={{ color: "var(--app-muted)" }}>Current Price</dt>
              <dd className="font-semibold" style={{ color: "var(--app-text)" }}>
                {formatCurrency(auction.currentPrice)}
              </dd>
            </div>
            <div>
              <dt style={{ color: "var(--app-muted)" }}>Starting Price</dt>
              <dd className="font-semibold" style={{ color: "var(--app-text)" }}>
                {formatCurrency(auction.startingPrice)}
              </dd>
            </div>
            <div>
              <dt style={{ color: "var(--app-muted)" }}>Minimum Increment</dt>
              <dd className="font-semibold" style={{ color: "var(--app-text)" }}>
                {formatCurrency(auction.minBidIncrement ?? 0)}
              </dd>
            </div>
            <div>
              <dt style={{ color: "var(--app-muted)" }}>Ends At</dt>
              <dd className="font-semibold" style={{ color: "var(--app-text)" }}>
                {formatDate(auction.endTime)}
              </dd>
            </div>
            <div>
              <dt style={{ color: "var(--app-muted)" }}>Participants</dt>
              <dd className="font-semibold" style={{ color: "var(--app-text)" }}>
                {participantCount}
              </dd>
            </div>
          </dl>
        </article>

        <aside className="rounded-2xl bg-[var(--app-surface)] p-6 shadow-sm">
          <h2 className="text-base font-semibold" style={{ color: "var(--app-text)" }}>
            Live Auction Status
          </h2>

          <div className="mt-4 space-y-3 rounded-2xl bg-[var(--app-surface)] p-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="relative h-44 w-44 select-none">
                <svg width="176" height="176" viewBox="0 0 176 176" className="absolute inset-0">
                  <circle cx="88" cy="88" r="70" fill="none" stroke="var(--app-border)" strokeWidth="10" />
                  <circle
                    cx="88"
                    cy="88"
                    r="70"
                    fill="none"
                    stroke={timerArcColor(timerState(remainingSeconds, flashState), timeRatio)}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.max(timeRatio, 0.02) * 2 * Math.PI * 70} ${2 * Math.PI * 70}`}
                    strokeDashoffset={2 * Math.PI * 70 * 0.25}
                    transform="rotate(-90 88 88)"
                    style={{ transition: "stroke-dasharray 0.4s ease, stroke 0.4s ease" }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5">
                  {(() => {
                    const state = timerState(remainingSeconds, flashState);
                    if (state === "ended") {
                      return (
                        <>
                          <span className="text-sm font-semibold" style={{ color: "var(--app-text)" }}>
                            Ended
                          </span>
                          <span className="text-[11px]" style={{ color: "var(--app-muted)" }}>
                            Lot closed
                          </span>
                        </>
                      );
                    }
                    if (state === "bonus") {
                      return (
                        <>
                          <span className="text-sm font-semibold" style={{ color: "var(--color-success)" }}>
                            Bonus Time!
                          </span>
                          <span className="text-[11px]" style={{ color: "var(--app-muted)" }}>
                            +5 min added
                          </span>
                        </>
                      );
                    }
                    if (state === "bid") {
                      return (
                        <>
                          <span className="text-[11px] uppercase tracking-wide" style={{ color: "var(--app-muted)" }}>
                            Bid Placed
                          </span>
                        <span className="text-[15px] leading-none" style={{ color: "var(--app-text)", transform: "translateY(-3px)", display: "inline-block" }}>
                          🇲🇼
                        </span>
                        <span className="text-[16px] font-bold leading-tight text-center" style={{ color: "var(--app-text)", lineHeight: 1.05, maxWidth: "120px", wordBreak: "break-word", marginTop: "2px" }}>
                          {formatRingAmount(Math.floor(flashAmount ?? auction.currentPrice))}
                        </span>
                        </>
                      );
                    }
                    return (
                      <>
                        <span className="text-[15px] leading-none" style={{ color: "var(--app-text)", transform: "translateY(-3px)", display: "inline-block" }}>
                          🇲🇼
                        </span>
                        <span className="text-[16px] font-bold leading-tight text-center" style={{ color: "var(--app-text)", lineHeight: 1.05, maxWidth: "120px", wordBreak: "break-word", marginTop: "2px" }}>
                          {formatRingAmount(Math.floor(auction.currentPrice))}
                        </span>
                        <span className="text-[11px]" style={{ color: "var(--app-muted)" }}>
                          Current Bid
                        </span>
                      </>
                    );
                  })()}
                </div>
              </div>
              <div className="flex flex-col gap-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: "var(--app-muted)" }}>Participants</span>
                  <span className="font-semibold" style={{ color: "var(--app-text)" }}>
                    {participantCount}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: "var(--app-muted)" }}>Next minimum</span>
                  <span className="font-semibold" style={{ color: "var(--app-text)" }}>
                    {formatCurrency(minimumAllowedBid)}
                  </span>
                </div>
                <BidProgressBar progress={Math.min(bidProgress, 1)} />
              </div>
            </div>
            {galleryImages.length > 0 ? (
              <div className="pt-1">
                <p className="mb-2 text-xs font-medium" style={{ color: "var(--app-muted)" }}>
                  Photos
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {galleryImages.slice(0, 8).map((image, idx) => (
                    <button
                      key={`status-${image}-${idx}`}
                      type="button"
                      className={cn("overflow-hidden rounded-md border")}
                      style={{
                        borderColor: "var(--app-border)",
                        boxShadow: selectedImage === image ? "0 0 0 2px var(--color-brand-primary)" : "none",
                      }}
                      onClick={() => setSelectedImage(image)}
                      aria-label={`Select image ${idx + 1}`}
                    >
                      <img
                        src={image}
                        alt={`${auction.title} ${idx + 1}`}
                        className="h-12 w-full object-cover"
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.src = "/image.jpg";
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <form className="mt-4 space-y-3" onSubmit={startSubmit}>
            <label className="block text-sm font-medium" htmlFor="bid-amount" style={{ color: "var(--app-text)" }}>
              Place Bid
            </label>
            <Input
              id="bid-amount"
              type="text"
              inputMode="numeric"
              value={bidInput}
              onChange={(event) => setBidInput(event.target.value)}
              placeholder={`${minimumAllowedBid}`}
              aria-invalid={Boolean(formError)}
              disabled={isSubmitting || isAuctionClosed}
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <p className="text-xs" style={{ color: "var(--app-muted)" }}>
                  Minimum allowed: {formatCurrency(minimumAllowedBid)}
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium" style={{ color: "var(--app-text)" }}>
                  Max auto-bid (optional)
                </label>
                <Input
                  type="text"
                  inputMode="numeric"
                  value={maxBidInput}
                  onChange={(event) => setMaxBidInput(event.target.value)}
                  placeholder="Enter max auto-bid"
                  aria-invalid={Boolean(formError)}
                  disabled={isSubmitting || isAuctionClosed}
                />
                <p className="mt-1 text-[11px]" style={{ color: "var(--app-muted)" }}>
                  We’ll auto-bid up to this amount if you’re outbid.
                </p>
              </div>
            </div>
            {!hasSession ? (
              <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-warning)", color: "var(--color-warning)", background: "var(--color-warning-muted)" }}>
                Sign in to enable real-time updates and place bids.
              </p>
            ) : null}
            {formError ? (
              <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-danger)", color: "var(--color-danger)", background: "var(--color-danger-muted)" }}>
                {formError}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: "var(--app-muted)" }}>
              <span className="flex items-center gap-1">
                <Clock3 size={12} />
                <span>{formatCountdown(remainingSeconds)}</span>
              </span>
              <span className="flex items-center gap-1" style={{ color: connectionUi.color }}>
                {connectionUi.icon}
                <span>{connectionUi.label}</span>
              </span>
              <span className="flex items-center gap-1">
                <Activity size={12} />
                <span>{participantCount} bidders</span>
              </span>
              <span className="flex items-center gap-1">
                <Loader2 size={12} className="animate-spin" />
                <span>{bids.length} bids</span>
              </span>
            </div>
            <Button type="submit" size="lg" disabled={isSubmitting || isAuctionClosed} className="w-full">
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Processing
                </>
              ) : (
                "Place Bid"
              )}
            </Button>
          </form>
        </aside>
      </div>

      <section className="mt-8" ref={animatedParent}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold" style={{ color: "var(--app-text)" }}>
            Recent Bids
          </h2>
          <label className="text-xs" style={{ color: "var(--app-muted)" }}>
            Show&nbsp;
            <select
              value={recentCount}
              onChange={(e) => setRecentCount(Number(e.target.value))}
              className="rounded-md border px-2 py-1 text-xs"
              style={{ borderColor: "var(--app-border)", background: "var(--app-surface)", color: "var(--app-text)" }}
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={30}>30</option>
              <option value={50}>50</option>
            </select>
          </label>
        </div>
        <BidTable bids={bids.slice(0, recentCount)} />
      </section>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Bid</DialogTitle>
            <DialogDescription>
              You are placing a bid of {formatCurrency(pendingAmount ?? 0)} on this auction.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button onClick={confirmPlaceBid} disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Submitting
                </>
              ) : (
                "Confirm Bid"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={imageDialogOpen} onOpenChange={setImageDialogOpen}>
        <DialogContent className="max-w-5xl border-0 bg-transparent p-0 ring-0 shadow-none">
          <img
            src={selectedImage}
            alt={auction.title}
            className="max-h-[84vh] w-full rounded-md object-contain"
            onError={(event) => {
              event.currentTarget.src = "/image.jpg";
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
