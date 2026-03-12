"use client";

import { useEffect, useMemo, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { ApiRequestError, ensureCsrfCookie, getCsrfCookieToken } from "@/lib/api";
import { fetchUserNotifications, type UserNotification } from "@/lib/api-user-notifications";

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

export function useUserNotifications(limit = 50, options?: { fetchOnMount?: boolean; live?: boolean; enabled?: boolean }) {
  const [items, setItems] = useState<UserNotification[]>([]);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetchOnMount = options?.fetchOnMount ?? true;
  const live = options?.live ?? true;
  const enabled = options?.enabled ?? true;

  useEffect(() => {
    if (!fetchOnMount || !enabled) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const loaded = await fetchUserNotifications(limit);
        if (!cancelled) setItems(loaded);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiRequestError && err.statusCode === 401) {
          setItems([]);
          setError(null);
          return;
        }
        setError("Unable to load notifications.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [fetchOnMount, limit, enabled]);

  useEffect(() => {
    if (!live || !enabled) return;
    let socket: Socket | null = null;

    async function connect() {
      const csrf = (await ensureCsrfCookie()) ?? getCsrfCookieToken();
      socket = io(SOCKET_URL, {
        transports: ["websocket"],
        withCredentials: true,
        auth: csrf ? { token: csrf } : undefined,
      });

      socket.on("connect", () => setConnected(true));
      socket.on("disconnect", () => setConnected(false));

      socket.on("notification:new", (payload: UserNotification) => {
        setItems((current) => {
          if (current.some((item) => item.id === payload.id)) return current;
          const next = [payload, ...current];
          return next.slice(0, limit);
        });
      });
    }

    void connect();

    return () => {
      socket?.disconnect();
    };
  }, [limit, live, enabled]);

  const unreadCount = useMemo(() => items.filter((item) => !item.isRead).length, [items]);

  return { items, setItems, connected, loading, error, unreadCount };
}
