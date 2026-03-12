"use client";

import { useEffect, useMemo, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { hasStoredSession } from "@/lib/auth-storage";
import { ensureCsrfCookie, getCsrfCookieToken, getAuctionById } from "@/lib/api";
import type { Auction } from "@/types/auction";

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

export function useLiveAuctions(initialItems: Auction[]): Auction[] {
  const [items, setItems] = useState<Auction[]>(initialItems);
  const [hasSession, setHasSession] = useState<boolean>(false);
  const [isPolling, setIsPolling] = useState<boolean>(false);

  const auctionIds = useMemo(
    () => items.filter((item) => item.status === "active").map((item) => item.id),
    [items],
  );
  const auctionIdsKey = useMemo(() => auctionIds.join("|"), [auctionIds]);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  useEffect(() => {
    setHasSession(hasStoredSession());
  }, []);

  useEffect(() => {
    if (!hasSession || auctionIds.length === 0) {
      // Fallback polling for guests
      setIsPolling(true);
      let cancelled = false;
      const interval = window.setInterval(async () => {
        try {
          const refreshed = await Promise.all(
            auctionIds.map((id) => getAuctionById(id).catch(() => null)),
          );
          if (cancelled) return;
          setItems((current) =>
            current.map((item) => {
              const updated = refreshed.find((a) => a?.id === item.id);
              return updated ? { ...item, ...updated } : item;
            }),
          );
        } catch {
          /* ignore */
        }
      }, 4000);

      return () => {
        cancelled = true;
        window.clearInterval(interval);
        setIsPolling(false);
      };
    }
    setIsPolling(false);

    let socket: Socket | null = null;
    let cancelled = false;

    async function connectSocket() {
      const csrfToken = (await ensureCsrfCookie()) ?? getCsrfCookieToken();
      if (!csrfToken || cancelled) {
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
        for (const auctionId of auctionIds) {
          socket?.emit("auction:join", { auctionId });
        }
      });

      socket.on("bid:placed", (payload: { auction: Auction }) => {
        setItems((current) =>
          current.map((item) => (item.id === payload.auction.id ? { ...item, ...payload.auction } : item)),
        );
      });
    }

    connectSocket();

    return () => {
      cancelled = true;
      for (const auctionId of auctionIds) {
        socket?.emit("auction:leave", { auctionId });
      }
      socket?.disconnect();
    };
  }, [auctionIds, auctionIdsKey, hasSession]);

  return items;
}
