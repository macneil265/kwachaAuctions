"use client";

import Link from "next/link";
import Image from "next/image";
import { Bell, Check, LogIn, Search, UserPlus, ChevronDown, LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { IconButton, IconLink } from "@/components/ui/icon-button";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { clearAuthSession, getStoredUser, hasStoredSession } from "@/lib/auth-storage";
import { logoutUser } from "@/lib/api";
import { formatRelativeTime } from "@/lib/format";
import { markAllNotificationsRead, markNotificationRead } from "@/lib/api-user-notifications";
import { useUserNotifications } from "@/hooks/use-user-notifications";

function HoverDropdown({ label, links }: { label: string; links: Array<{ href: string; label: string }> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="font-display inline-flex items-center gap-1 text-[15px] font-semibold tracking-[0.01em]"
        style={{ color: "var(--app-text)" }}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
        <ChevronDown size={13} />
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-40 min-w-44 pt-2">
          <div className="rounded-md border p-1 shadow-sm" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="font-ui block rounded-sm px-2 py-1 text-sm hover:opacity-85"
                style={{ color: "var(--app-text)" }}
                onClick={() => setOpen(false)}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function SiteHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const [authenticated, setAuthenticated] = useState(false);
  const [userName, setUserName] = useState<string>("");
  const [isSellerOrAdmin, setIsSellerOrAdmin] = useState(false);
  const [loadingLogout, setLoadingLogout] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const notificationsRef = useRef<HTMLDivElement | null>(null);
  const { unreadCount, items, setItems } = useUserNotifications(20, { live: true, enabled: authenticated });

  useEffect(() => {
    if (!notificationsOpen) return;
    function onDocClick(event: MouseEvent) {
      if (!notificationsRef.current) return;
      if (!notificationsRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [notificationsOpen]);

  useEffect(() => {
    const user = getStoredUser();
    setAuthenticated(hasStoredSession());
    setUserName(user?.name || user?.email || "");
    const roles = user?.roles ?? [];
    setIsSellerOrAdmin(roles.includes("seller") || roles.includes("admin"));
  }, [pathname]);

  useEffect(() => {
    function onOpenNotifications() {
      window.scrollTo({ top: 0, behavior: "smooth" });
      setNotificationsOpen(true);
      if (unreadCount > 0) {
        void handleMarkAllRead();
      }
    }

    window.addEventListener("notifications:open", onOpenNotifications);
    return () => {
      window.removeEventListener("notifications:open", onOpenNotifications);
    };
  }, [unreadCount]);

  async function onLogout() {
    try {
      setLoadingLogout(true);
      await logoutUser();
    } catch {
      // Local clear still succeeds.
    } finally {
      clearAuthSession();
      setAuthenticated(false);
      setUserName("");
      setLoadingLogout(false);
      router.push("/auctions");
      router.refresh();
    }
  }

  async function handleMarkAllRead() {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      const updated = await markAllNotificationsRead();
      if (updated > 0) {
        setItems((current) => current.map((n) => ({ ...n, isRead: true })));
      }
    } catch {
      // no-op
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleMarkRead(id: string) {
    try {
      await markNotificationRead(id);
      setItems((current) => current.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // no-op
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
      <div className="border-b" style={{ borderColor: "var(--app-border)" }}>
        <div className="flex min-h-20 w-full items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-10">
          <Link href="/" className="shrink-0">
            <Image
              src="/logo/kwachaauctions-navbar-light@2x.png"
              alt="KwachaAuctions"
              width={260}
              height={56}
              className="h-9 w-auto dark:hidden"
              priority
            />
            <Image
              src="/logo/kwachaauctions-navbar-dark@2x.png"
              alt="KwachaAuctions"
              width={260}
              height={56}
              className="hidden h-9 w-auto dark:block"
              priority
            />
          </Link>

          <div className="ml-auto flex items-center gap-3">
            <div className="flex items-center gap-2">
              <IconButton
                label={searchOpen ? "Hide Search" : "Show Search"}
                tooltipSide="bottom"
                icon={<Search size={16} />}
                onClick={() => setSearchOpen((prev) => !prev)}
              />
              <AnimatePresence initial={false}>
                {searchOpen ? (
                  <motion.div
                    initial={{ width: 0, opacity: 0 }}
                    animate={{ width: 280, opacity: 1 }}
                    exit={{ width: 0, opacity: 0 }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                    className="hidden overflow-hidden sm:block"
                  >
                    <div className="flex h-9 items-center rounded-md border px-3" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
                      <Search size={14} style={{ color: "var(--app-muted)" }} />
                      <input
                        readOnly
                        value=""
                        placeholder="Search listings..."
                        className="ml-2 w-full bg-transparent text-sm outline-none"
                        style={{ color: "var(--app-text)" }}
                      />
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
            {!authenticated ? (
              <>
                <IconLink
                  href={`/auth?mode=register&next=${encodeURIComponent(pathname || "/auctions")}`}
                  label="Register"
                  tooltipSide="bottom"
                  icon={<UserPlus size={16} />}
                />
                <IconLink
                  href={`/auth?next=${encodeURIComponent(pathname || "/auctions")}`}
                  label="Sign In"
                  tooltipSide="bottom"
                  icon={<LogIn size={16} />}
                />
              </>
            ) : (
              <>
                <div className="relative" ref={notificationsRef}>
                  <IconButton
                    label="Notifications"
                    tooltipSide="bottom"
                    icon={<Bell size={16} />}
                    onClick={() => {
                      const next = !notificationsOpen;
                      setNotificationsOpen(next);
                      if (next && unreadCount > 0) {
                        void handleMarkAllRead();
                      }
                    }}
                  />
                  {!notificationsOpen && unreadCount > 0 ? (
                    <span
                      className="absolute -right-1 -top-1 inline-flex min-w-[16px] items-center justify-center rounded-full border px-1 text-[9px] font-semibold"
                      style={{ borderColor: "var(--color-gold-primary)", background: "var(--color-gold-muted)", color: "var(--app-text)" }}
                    >
                      {unreadCount}
                    </span>
                  ) : null}
                  {notificationsOpen ? (
                    <div className="absolute right-0 top-full z-40 mt-2 w-[340px] rounded-lg border p-3 shadow-lg" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-semibold" style={{ color: "var(--app-text)" }}>
                          Notifications
                        </div>
                        <button
                          className="rounded-md border px-2 py-1 text-[11px]"
                          style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
                          onClick={handleMarkAllRead}
                          disabled={markingAll}
                        >
                          {markingAll ? "Marking..." : "Mark all read"}
                        </button>
                      </div>
                      <div className="mt-2 space-y-1">
                        {items.length === 0 ? (
                          <div className="text-xs" style={{ color: "var(--app-muted)" }}>
                            No notifications yet.
                          </div>
                        ) : (
                          items.slice(0, 6).map((item) => (
                            <div
                              key={item.id}
                              className="flex gap-3 rounded-md px-2 py-2 hover:opacity-90"
                              style={{ background: item.isRead ? "transparent" : "var(--app-bg)" }}
                            >
                              <div
                                className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-full border"
                                style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}
                              >
                                <Bell size={14} style={{ color: "var(--app-text)" }} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold" style={{ color: "var(--app-text)" }}>
                                  {item.message}
                                </div>
                                <div className="mt-0.5 text-[11px]" style={{ color: "var(--app-muted)" }}>
                                  {item.createdAt ? formatRelativeTime(item.createdAt) : "Just now"}
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-1">
                                {!item.isRead ? <span className="mt-1 h-2 w-2 rounded-full" style={{ background: "var(--color-gold-primary)" }} /> : null}
                                {!item.isRead ? (
                                  <button
                                    className="text-[10px] font-semibold"
                                    style={{ color: "var(--app-muted)" }}
                                    onClick={() => handleMarkRead(item.id)}
                                  >
                                    Mark read
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                      <Link
                        href="/dashboard/notifications"
                        className="mt-3 block rounded-md border px-3 py-2 text-center text-xs font-semibold"
                        style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
                        onClick={() => setNotificationsOpen(false)}
                      >
                        View all
                      </Link>
                    </div>
                  ) : null}
                </div>
                {userName ? (
                  <span className="hidden text-xs sm:inline" style={{ color: "var(--app-muted)" }}>
                    {userName}
                  </span>
                ) : null}
                <IconButton label={loadingLogout ? "Signing out..." : "Sign Out"} tooltipSide="bottom" icon={<LogOut size={16} />} onClick={onLogout} disabled={loadingLogout} />
              </>
            )}
            <ThemeToggle />
          </div>
        </div>
      </div>

      <div style={{ background: "var(--app-overlay)" }}>
        <div className="flex min-h-12 w-full items-center gap-5 px-4 py-2 sm:px-6 lg:px-10">
          <Link href="/auctions" className="font-display text-[15px] font-semibold tracking-[0.01em] hover:opacity-85" style={{ color: "var(--app-text)" }}>
            Live Auctions
          </Link>
          <HoverDropdown
            label="Inventory"
            links={[
              { href: "/auctions?status=active", label: "Active Listings" },
              { href: "/auctions?status=pending_review", label: "Pending Review" },
              { href: "/auctions?sort=end_asc", label: "Ending Soon" },
            ]}
          />
          <HoverDropdown
            label="Categories"
            links={[
              { href: "/auctions?category=vehicles", label: "Vehicles" },
              { href: "/auctions?category=physical_goods", label: "Physical Goods" },
              { href: "/auctions?category=art_collectibles", label: "Art & Collectibles" },
            ]}
          />
          {authenticated ? (
            <Link href="/dashboard/seller" className="font-display text-[15px] font-semibold tracking-[0.01em] hover:opacity-85" style={{ color: "var(--app-text)" }}>
              Dashboard
            </Link>
          ) : null}
          {authenticated && isSellerOrAdmin ? (
            <Link href="/sell" className="font-display text-[15px] font-semibold tracking-[0.01em] hover:opacity-85" style={{ color: "var(--app-text)" }}>
              Sell
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}
