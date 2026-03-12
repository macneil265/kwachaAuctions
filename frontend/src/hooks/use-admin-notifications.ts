"use client";

import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { ensureCsrfCookie, getCsrfCookieToken } from "@/lib/api";
import { fetchAdminNotifications, type AdminNotification } from "@/lib/api-notifications";

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

export function useAdminNotifications(
  initial: AdminNotification[] = [],
  limit = 50,
  options?: { fetchOnMount?: boolean },
) {
  const [items, setItems] = useState<AdminNotification[]>(initial);
  const [connected, setConnected] = useState(false);
  const fetchOnMount = options?.fetchOnMount ?? true;

  useEffect(() => {
    if (!fetchOnMount) return;
    let cancelled = false;

    async function load() {
      try {
        const loaded = await fetchAdminNotifications(limit);
        if (!cancelled) {
          setItems(loaded);
        }
      } catch {
        // Best-effort for header badge; ignore fetch errors.
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [fetchOnMount, limit]);

  useEffect(() => {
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

      // Accept either generic or admin-scoped events
      const handler = (payload: AdminNotification) => {
        setItems((current) => {
          if (current.some((item) => item.id === payload.id)) {
            return current;
          }
          const next = [payload, ...current];
          return next.slice(0, limit);
        });
      };

      socket.on("notification:new", handler);
      socket.on("admin:notification", handler);
    }

    void connect();

    return () => {
      socket?.disconnect();
    };
  }, [limit]);

  const unreadCount = items.filter((n) => !n.isRead).length;

  return { items, setItems, connected, unreadCount };
}
