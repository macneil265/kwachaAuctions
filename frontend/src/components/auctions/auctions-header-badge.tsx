"use client";

import { useEffect, useState } from "react";
import { useUserNotifications } from "@/hooks/use-user-notifications";
import { hasStoredSession } from "@/lib/auth-storage";

export function AuctionsHeaderBadge() {
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    setAuthenticated(hasStoredSession());
  }, []);

  const { unreadCount } = useUserNotifications(10, { live: false, enabled: authenticated });

  if (!authenticated || unreadCount === 0) return null;

  return (
    <button
      type="button"
      className="inline-flex min-w-[18px] items-center justify-center rounded-full border px-1 text-[10px] font-semibold"
      style={{ borderColor: "var(--color-gold-primary)", background: "var(--color-gold-muted)", color: "var(--app-text)" }}
      aria-label="Open notifications"
      onClick={() => {
        if (typeof window === "undefined") return;
        window.dispatchEvent(new CustomEvent("notifications:open"));
      }}
    >
      {unreadCount}
    </button>
  );
}
