"use client";

import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { ensureCsrfCookie, fetchAdminActivityFeed, getCsrfCookieToken } from "@/lib/api";
import type { AdminActivityEvent } from "@/lib/api";

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

export function useAdminActivityFeed(initialLimit = 40) {
  const [events, setEvents] = useState<AdminActivityEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let socket: Socket | null = null;

    async function loadInitial() {
      try {
        const data = await fetchAdminActivityFeed(initialLimit);
        if (!cancelled) setEvents(data);
      } catch (err) {
        if (!cancelled) setError("Unable to load activity feed. Showing live events only.");
      }
    }

    async function connectSocket() {
      try {
        const csrfToken = (await ensureCsrfCookie()) ?? getCsrfCookieToken();
        socket = io(SOCKET_URL, {
          transports: ["websocket"],
          withCredentials: true,
          auth: csrfToken ? { token: csrfToken } : undefined,
        });

        socket.on("connect", () => setConnected(true));
        socket.on("disconnect", () => setConnected(false));

        socket.on("admin:activity", (payload: AdminActivityEvent) => {
          setEvents((current) => {
            const next = [payload, ...current];
            return next.slice(0, initialLimit);
          });
        });
      } catch (err) {
        if (!cancelled) setError("Live activity connection failed.");
      }
    }

    loadInitial();
    void connectSocket();

    return () => {
      cancelled = true;
      socket?.disconnect();
    };
  }, [initialLimit]);

  return { events, connected, error };
}
