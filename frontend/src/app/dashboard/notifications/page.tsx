"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, Check, CheckCircle2, RefreshCcw } from "lucide-react";
import { toast } from "sonner";
import { formatDate } from "@/lib/format";
import { markAllNotificationsRead, markNotificationRead, type UserNotification } from "@/lib/api-user-notifications";
import { useUserNotifications } from "@/hooks/use-user-notifications";
import { hasStoredSession } from "@/lib/auth-storage";

export default function NotificationsPage() {
  const [authenticated, setAuthenticated] = useState(false);
  useEffect(() => {
    setAuthenticated(hasStoredSession());
  }, []);

  const { items, setItems, connected, loading, error, unreadCount } = useUserNotifications(60, {
    enabled: authenticated,
  });
  const [markingAll, setMarkingAll] = useState(false);
  const [view, setView] = useState<"all" | "unread">("all");

  const visibleItems = useMemo(() => {
    if (view === "unread") return items.filter((item) => !item.isRead);
    return items;
  }, [items, view]);

  async function handleMarkRead(item: UserNotification) {
    if (item.isRead) return;
    try {
      await markNotificationRead(item.id);
      setItems((current) => current.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to mark notification read");
    }
  }

  async function handleMarkAll() {
    setMarkingAll(true);
    try {
      const updated = await markAllNotificationsRead();
      if (updated > 0) {
        setItems((current) => current.map((n) => ({ ...n, isRead: true })));
      }
      toast.success(updated > 0 ? `Marked ${updated} notifications read.` : "All notifications already read.");
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to mark all read");
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-display text-sm font-semibold" style={{ color: "var(--app-text)" }}>
              Notifications
            </p>
            <p className="text-xs" style={{ color: "var(--app-muted)" }}>
              {connected ? "Live updates on" : "Reconnecting…"} · {unreadCount} unread
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              className="rounded-md border px-3 py-1 text-xs"
              style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
              onClick={() => setView(view === "all" ? "unread" : "all")}
            >
              {view === "all" ? "Show unread" : "Show all"}
            </button>
            <button
              className="rounded-md border px-3 py-1 text-xs"
              style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
              onClick={handleMarkAll}
              disabled={markingAll}
            >
              {markingAll ? "Marking…" : "Mark all read"}
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-lg border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
        {!authenticated ? (
          <div className="text-sm" style={{ color: "var(--app-muted)" }}>
            Sign in to view your notifications.
          </div>
        ) : loading ? (
          <div className="text-sm" style={{ color: "var(--app-muted)" }}>
            Loading notifications…
          </div>
        ) : error ? (
          <div className="text-sm" style={{ color: "var(--color-danger)" }}>
            {error}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="text-sm" style={{ color: "var(--app-muted)" }}>
            No notifications yet.
          </div>
        ) : (
          <div className="space-y-1">
            {visibleItems.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-4 rounded-md px-3 py-3 hover:opacity-90"
                style={{ background: item.isRead ? "transparent" : "var(--app-bg)" }}
              >
                <div
                  className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-full border"
                  style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}
                >
                  {item.isRead ? <Check size={16} /> : <Bell size={16} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold" style={{ color: "var(--app-text)" }}>
                    {item.message}
                  </div>
                  <div className="mt-0.5 text-xs" style={{ color: "var(--app-muted)" }}>
                    {item.createdAt ? formatDate(item.createdAt) : "Just now"}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {!item.isRead ? <span className="mt-2 h-2.5 w-2.5 rounded-full" style={{ background: "var(--color-gold-primary)" }} /> : null}
                  <button
                    className="text-[11px] font-semibold"
                    style={{ color: item.isRead ? "var(--app-muted)" : "var(--app-text)" }}
                    onClick={() => handleMarkRead(item)}
                    disabled={item.isRead}
                  >
                    {item.isRead ? "Read" : "Mark read"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
