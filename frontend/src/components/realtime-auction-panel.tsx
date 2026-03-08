"use client";

import { useAutoAnimate } from "@formkit/auto-animate/react";
import { Activity, Clock3, Wifi, WifiOff } from "lucide-react";
import { io, Socket } from "socket.io-client";
import { useEffect, useMemo, useState } from "react";
import { BidTable } from "@/components/bid-table";
import { formatCurrency, formatDate } from "@/lib/format";
import type { Auction, Bid } from "@/types/auction";

type ConnectionState = "idle" | "connected" | "disconnected" | "error";

interface RealtimeAuctionPanelProps {
  auctionId: string;
  initialAuction: Auction;
  initialBids: Bid[];
  initialNowMs: number;
}

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("kwacha_access_token") ?? localStorage.getItem("accessToken") ?? null;
}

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

export function RealtimeAuctionPanel({ auctionId, initialAuction, initialBids, initialNowMs }: RealtimeAuctionPanelProps) {
  const [auction, setAuction] = useState<Auction>(initialAuction);
  const [bids, setBids] = useState<Bid[]>(initialBids);
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [connectionMessage, setConnectionMessage] = useState<string>("Connecting...");
  const [remainingSeconds, setRemainingSeconds] = useState<number>(getRemainingSeconds(initialAuction.endTime, initialNowMs));
  const [animatedParent] = useAutoAnimate();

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
      setConnectionMessage("Realtime unavailable (missing access token)");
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
      setBids((prev) => {
        const next = [payload.bid, ...(payload.autoBid ? [payload.autoBid] : []), ...prev];
        const seen = new Set<string>();
        return next.filter((entry) => {
          if (seen.has(entry.id)) return false;
          seen.add(entry.id);
          return true;
        });
      });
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
      return { icon: <Wifi size={14} />, label: connectionMessage, className: "text-emerald-600" };
    }
    if (connectionState === "error") {
      return { icon: <WifiOff size={14} />, label: connectionMessage, className: "text-rose-600" };
    }
    return { icon: <WifiOff size={14} />, label: connectionMessage, className: "" };
  }, [connectionMessage, connectionState]);

  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <article className="rounded-lg border p-6 lg:col-span-2" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
          <div className="mb-4 flex items-center justify-between gap-4">
            <h1 className="text-2xl font-semibold" style={{ color: "var(--app-text)" }}>
              {auction.title}
            </h1>
            <span className="rounded-md px-2 py-1 text-xs font-medium" style={{ background: "var(--color-surface-muted)", color: "var(--app-muted)" }}>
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
            <div className={`flex items-center gap-2 text-sm ${connectionUi.className}`} style={{ color: connectionUi.className ? undefined : "var(--app-muted)" }}>
              {connectionUi.icon}
              <span>{connectionUi.label}</span>
            </div>
            <div className="flex items-center gap-2 text-sm" style={{ color: "var(--app-muted)" }}>
              <Activity size={14} />
              <span>{bids.length} bid events loaded</span>
            </div>
          </div>
        </aside>
      </div>

      <section className="mt-8" ref={animatedParent}>
        <h2 className="mb-3 text-lg font-semibold" style={{ color: "var(--app-text)" }}>
          Recent Bids
        </h2>
        <BidTable bids={bids.slice(0, 30)} />
      </section>
    </>
  );
}
