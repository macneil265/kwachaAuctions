"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Bell, Megaphone, Send } from "lucide-react";
import { toast } from "sonner";
import { formatDate } from "@/lib/format";
import {
  AdminNotification,
  broadcastAdminNotification,
  fetchAdminNotifications,
  sendTargetedAdminNotification,
} from "@/lib/api-notifications";
import { useAdminNotifications } from "@/hooks/use-admin-notifications";

export default function AdminNotificationsPage() {
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [broadcastMessage, setBroadcastMessage] = useState("");
  const [broadcastRole, setBroadcastRole] = useState<"all" | "buyer" | "seller" | "admin">("all");
  const [targetUserId, setTargetUserId] = useState("");
  const [targetMessage, setTargetMessage] = useState("");
  const { items: liveItems, connected } = useAdminNotifications([], 50, { fetchOnMount: false });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const items = await fetchAdminNotifications();
        if (!cancelled) setNotifications(items);
      } catch (err) {
        if (!cancelled) setError("Unable to load notifications.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleBroadcast() {
    if (!broadcastMessage.trim()) {
      toast.error("Enter a message");
      return;
    }
    await toast.promise(broadcastAdminNotification(broadcastMessage.trim(), broadcastRole === "all" ? undefined : broadcastRole), {
      loading: "Sending broadcast…",
      success: ({ created }) => {
        setBroadcastMessage("");
        return `Broadcast queued (${created} recipients)`;
      },
      error: (err) => err?.message ?? "Broadcast failed",
    });
  }

  async function handleTargetSend() {
    if (!targetUserId.trim() || !targetMessage.trim()) {
      toast.error("User ID and message required");
      return;
    }
    await toast.promise(sendTargetedAdminNotification(targetUserId.trim(), targetMessage.trim()), {
      loading: "Sending…",
      success: () => {
        setTargetMessage("");
        return "Notification sent";
      },
      error: (err) => err?.message ?? "Send failed",
    });
  }

  return (
    <div className="admin-section">
      <div className="admin-card" style={{ gap: 12 }}>
        <div className="admin-header-left" style={{ gap: 2 }}>
          <div className="admin-page-kicker">Notifications</div>
          <div className="admin-page-title">Announcements & targeted messages</div>
          {error ? <div className="admin-feed-meta">{error}</div> : null}
        </div>
      </div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-section" style={{ gap: 10 }}>
          <div className="admin-header-left" style={{ gap: 2 }}>
            <div className="admin-page-kicker">Broadcast</div>
            <div className="admin-feed-meta">Send to everyone or by role</div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <select className="admin-input" style={{ width: 140 }} value={broadcastRole} onChange={(e) => setBroadcastRole(e.target.value as any)}>
              <option value="all">All</option>
              <option value="buyer">Buyers</option>
              <option value="seller">Sellers</option>
              <option value="admin">Admins</option>
            </select>
            <input
              className="admin-input"
              style={{ flex: "1 1 320px" }}
              placeholder="Broadcast message"
              value={broadcastMessage}
              onChange={(e) => setBroadcastMessage(e.target.value)}
            />
            <button className="admin-icon-button" aria-label="Send broadcast" title="Send broadcast" onClick={handleBroadcast}>
              <Megaphone size={14} />
            </button>
          </div>
        </div>
      </motion.div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-section" style={{ gap: 10 }}>
          <div className="admin-header-left" style={{ gap: 2 }}>
            <div className="admin-page-kicker">Targeted</div>
            <div className="admin-feed-meta">Send to a single user (ID)</div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <input
              className="admin-input"
              style={{ width: 260 }}
              placeholder="User ID"
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
            />
            <input
              className="admin-input"
              style={{ flex: "1 1 320px" }}
              placeholder="Message"
              value={targetMessage}
              onChange={(e) => setTargetMessage(e.target.value)}
            />
            <button className="admin-icon-button" aria-label="Send targeted" title="Send targeted" onClick={handleTargetSend}>
              <Send size={14} />
            </button>
          </div>
        </div>
      </motion.div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <div className="admin-header-left" style={{ gap: 4 }}>
          <div className="admin-page-kicker">Recent deliveries</div>
          <div className="admin-feed-meta">
            {notifications.length} latest · Live {connected ? "on" : "off"}
          </div>
        </div>
        <div className="admin-feed admin-notifications-feed" style={{ maxHeight: 420, overflowY: "auto" }}>
          {loading && <div className="admin-feed-meta">Loading…</div>}
          {!loading && error && (
            <div className="admin-feed-meta flex items-center gap-2">
              <AlertTriangle size={14} /> {error}
            </div>
          )}
          {!loading && !error && notifications.length === 0 && <div className="admin-feed-meta">No notifications sent yet.</div>}
          {(!loading || connected) &&
            (liveItems.length > 0 ? liveItems : notifications).map((n) => (
              <div key={n.id} className={`admin-notifications-item ${n.isRead ? "is-read" : ""}`}>
                <div className="admin-notifications-avatar">
                  <Bell size={14} />
                </div>
                <div className="admin-notifications-body">
                  <div className="admin-notifications-message">{n.message}</div>
                  <div className="admin-notifications-meta">
                    {n.recipient?.email || n.recipient?.name || n.recipient?.id || "—"} · {n.type} · {formatDate(n.createdAt)}
                  </div>
                </div>
                {!n.isRead ? <span className="admin-notifications-dot" aria-hidden="true" /> : null}
              </div>
            ))}
        </div>
      </motion.div>
    </div>
  );
}
