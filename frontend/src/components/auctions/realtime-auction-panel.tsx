"use client";

import { useAutoAnimate } from "@formkit/auto-animate/react";
import { Activity, Clock3, Loader2, Wifi, WifiOff } from "lucide-react";
import { io, Socket } from "socket.io-client";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { BidTable } from "@/components/auctions/bid-table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiRequestError, placeBid } from "@/lib/api";
import { getAccessToken } from "@/lib/auth-storage";
import { formatCurrency, formatDate } from "@/lib/format";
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

function mergeIncomingBids(current: Bid[], entries: Bid[]): Bid[] {
  const next = [...entries, ...current];
  const seen = new Set<string>();
  return next.filter((entry) => {
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  });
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
  const [formSuccess, setFormSuccess] = useState<string>("");
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [pendingAmount, setPendingAmount] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [selectedImage, setSelectedImage] = useState<string>("/image.jpg");
  const [imageDialogOpen, setImageDialogOpen] = useState<boolean>(false);
  const [animatedParent] = useAutoAnimate();

  const minimumAllowedBid = useMemo(() => getMinimumAllowedBid(auction), [auction]);
  const hasToken = useMemo(() => Boolean(getAccessToken()), []);
  const isAuctionClosed = auction.status !== "active" || remainingSeconds === 0;
  const galleryImages = useMemo(() => (auction.images?.length ? auction.images : ["/image.jpg"]), [auction.images]);
  const statusStyles = useMemo(() => getStatusStyles(auction.status), [auction.status]);

  useEffect(() => {
    setSelectedImage(galleryImages[0]);
  }, [galleryImages]);

  useEffect(() => {
    setRemainingSeconds(getRemainingSeconds(auction.endTime, Date.now()));
  }, [auction.endTime, initialNowMs]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemainingSeconds((current) => Math.max(0, current - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      setConnectionState("disconnected");
      setConnectionMessage("Realtime unavailable. Sign in to enable live updates.");
      return;
    }

    const socket: Socket = io(SOCKET_URL, {
      transports: ["websocket"],
      auth: { token },
    });

    socket.on("connect", () => {
      setConnectionState("connected");
      setConnectionMessage("Live updates connected");
      socket.emit("auction:join", { auctionId });
    });

    socket.on("auction:joined", () => {
      setConnectionState("connected");
      setConnectionMessage("Subscribed to auction room");
    });

    socket.on("bid:placed", (payload: { bid: Bid; auction: Auction; autoBid?: Bid }) => {
      setAuction(payload.auction);
      setBids((prev) => mergeIncomingBids(prev, [payload.bid, ...(payload.autoBid ? [payload.autoBid] : [])]));
    });

    socket.on("disconnect", () => {
      setConnectionState("disconnected");
      setConnectionMessage("Realtime disconnected");
    });

    socket.on("socket:error", (payload: { message?: string }) => {
      setConnectionState("error");
      setConnectionMessage(payload.message ?? "Socket error");
    });

    socket.on("connect_error", (error: Error) => {
      setConnectionState("error");
      setConnectionMessage(error.message);
    });

    return () => {
      socket.emit("auction:leave", { auctionId });
      socket.disconnect();
    };
  }, [auctionId]);

  const connectionUi = useMemo(() => {
    if (connectionState === "connected") {
      return { icon: <Wifi size={14} />, label: connectionMessage, color: "var(--color-success)" };
    }
    if (connectionState === "error") {
      return { icon: <WifiOff size={14} />, label: connectionMessage, color: "var(--color-danger)" };
    }
    return { icon: <WifiOff size={14} />, label: connectionMessage, color: "var(--app-muted)" };
  }, [connectionMessage, connectionState]);

  function startSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setFormSuccess("");

    const amount = parseBidInput(bidInput);
    if (amount === null || amount <= 0) {
      setFormError("Enter a valid bid amount.");
      return;
    }

    if (!hasToken) {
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

    const token = getAccessToken();
    if (!token) {
      setFormError("Please sign in to place a bid.");
      setConfirmOpen(false);
      return;
    }

    setIsSubmitting(true);
    setFormError("");
    setFormSuccess("");

    try {
      const payload = await placeBid({
        auctionId,
        amount: pendingAmount,
        accessToken: token,
      });

      setAuction(payload.auction);
      setBids((prev) => mergeIncomingBids(prev, [payload.bid, ...(payload.autoBid ? [payload.autoBid] : [])]));
      const nextMinimum = getMinimumAllowedBid(payload.auction);
      setBidInput(String(nextMinimum));
      if (payload.antiSniping?.extendedBySeconds) {
        setFormSuccess(`Bid placed. Auction extended by ${payload.antiSniping.extendedBySeconds} seconds.`);
      } else {
        setFormSuccess("Bid placed successfully.");
      }
      setConfirmOpen(false);
    } catch (error) {
      if (error instanceof ApiRequestError) {
        const maybeData = error.data as { minimumAllowedBid?: number } | undefined;
        if (typeof maybeData?.minimumAllowedBid === "number") {
          setBidInput(String(maybeData.minimumAllowedBid));
          setFormError(`${error.message}. Minimum allowed is ${formatCurrency(maybeData.minimumAllowedBid)}.`);
        } else {
          setFormError(error.message);
        }
      } else {
        setFormError("Unable to place bid. Please try again.");
      }
      setConfirmOpen(false);
    } finally {
      setPendingAmount(null);
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <article className="rounded-lg border p-6 lg:col-span-2" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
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
          </dl>
        </article>

        <aside className="rounded-lg border p-6" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
          <h2 className="text-base font-semibold" style={{ color: "var(--app-text)" }}>
            Live Auction Status
          </h2>

          <div className="mt-4 space-y-3 rounded-lg border p-4" style={{ borderColor: "var(--app-border)", background: "var(--color-surface-muted)" }}>
            <div className="flex items-center gap-2 text-sm" style={{ color: "var(--app-text)" }}>
              <Clock3 size={14} />
              <span>{formatCountdown(remainingSeconds)}</span>
            </div>
            <div className="flex items-center gap-2 text-sm" style={{ color: connectionUi.color }}>
              {connectionUi.icon}
              <span>{connectionUi.label}</span>
            </div>
            <div className="flex items-center gap-2 text-sm" style={{ color: "var(--app-muted)" }}>
              <Activity size={14} />
              <span>{bids.length} bid events loaded</span>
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
            <p className="text-xs" style={{ color: "var(--app-muted)" }}>
              Minimum allowed: {formatCurrency(minimumAllowedBid)}
            </p>
            {!hasToken ? (
              <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-warning)", color: "var(--color-warning)", background: "var(--color-warning-muted)" }}>
                Sign in to enable real-time updates and place bids.
              </p>
            ) : null}
            {formError ? (
              <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-danger)", color: "var(--color-danger)", background: "var(--color-danger-muted)" }}>
                {formError}
              </p>
            ) : null}
            {formSuccess ? (
              <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-success)", color: "var(--color-success)", background: "var(--color-success-muted)" }}>
                {formSuccess}
              </p>
            ) : null}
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
        <h2 className="mb-3 text-lg font-semibold" style={{ color: "var(--app-text)" }}>
          Recent Bids
        </h2>
        <BidTable bids={bids.slice(0, 30)} />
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
