"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  CreditCard,
  Gavel,
  LayoutDashboard,
  Menu,
  Bell,
  HelpCircle,
  Search,
  LogOut,
  ShieldCheck,
  TrendingUp,
  Users,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Wrench,
  Activity,
} from "lucide-react";
import { motion } from "framer-motion";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiRequestError, fetchCurrentUser, type AuthUser } from "@/lib/api";
import { clearAuthSession, setAuthSession } from "@/lib/auth-storage";
import "../admin-dashboard.css";
import { useAdminNotifications } from "@/hooks/use-admin-notifications";
import { formatRelativeTime } from "@/lib/format";
import { markAdminNotificationRead } from "@/lib/api-notifications";

type AdminNavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  children?: Array<{ href: string; label: string }>;
};

type AdminNavGroup = {
  id: string;
  label: string;
  items: AdminNavItem[];
};

const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: "core",
    label: "Core",
    items: [{ href: "/admin/dashboard", label: "Overview", icon: LayoutDashboard }],
  },
  {
    id: "marketplace",
    label: "Marketplace",
    items: [
      {
        href: "/admin/dashboard/auctions",
        label: "Auctions",
        icon: Gavel,
        children: [
          { href: "/admin/dashboard/auctions", label: "All auctions" },
          { href: "/admin/dashboard/auctions?view=pending", label: "Pending reviews" },
          { href: "/admin/dashboard/auctions?status=reserve_not_met", label: "Reserve not met" },
        ],
      },
      {
        href: "/admin/dashboard/disputes",
        label: "Disputes",
        icon: ShieldCheck,
        children: [
          { href: "/admin/dashboard/disputes?status=open", label: "Open disputes" },
          { href: "/admin/dashboard/disputes?status=under_review", label: "Under review" },
          { href: "/admin/dashboard/disputes?status=resolved", label: "Resolved" },
        ],
      },
    ],
  },
  {
    id: "engagement",
    label: "Engagement",
    items: [{ href: "/admin/dashboard/notifications", label: "Notifications", icon: Bell }],
  },
  {
    id: "accounts",
    label: "Accounts",
    items: [{ href: "/admin/dashboard/users", label: "Users", icon: Users }],
  },
  {
    id: "finance",
    label: "Finance",
    items: [
      {
        href: "/admin/dashboard/escrow-payments",
        label: "Escrow & Payments",
        icon: CreditCard,
        children: [
          { href: "/admin/dashboard/escrow-payments#transactions", label: "Transactions" },
          { href: "/admin/dashboard/escrow-payments#escrow", label: "Escrow records" },
          { href: "/admin/dashboard/escrow-payments#payouts", label: "Payouts" },
        ],
      },
      { href: "/admin/dashboard/analytics", label: "Analytics", icon: TrendingUp },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      { href: "/admin/dashboard/config", label: "Configuration", icon: Wrench },
      {
        href: "/admin/dashboard/system",
        label: "Health",
        icon: Activity,
        children: [{ href: "/admin/dashboard/system", label: "Services health" }],
      },
      { href: "/admin/dashboard/system/audit", label: "Audit Log", icon: Activity },
    ],
  },
];

export default function AdminDashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<"checking" | "ready">("checking");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const { items: adminNotifications, setItems: setAdminNotifications, unreadCount } = useAdminNotifications([], 20);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsRef = useRef<HTMLDivElement | null>(null);
  const notificationsListRef = useRef<HTMLDivElement | null>(null);
  const [markingNotifications, setMarkingNotifications] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const searchPanelRef = useRef<HTMLDivElement | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    core: false,
    marketplace: false,
    engagement: false,
    accounts: false,
    finance: false,
    system: false,
  });
  const [openItems, setOpenItems] = useState<Record<string, boolean>>({});
  
  useEffect(() => {
    let cancelled = false;

    async function loadSession() {
      try {
        const payload = await fetchCurrentUser();
        const hasAdminRole = payload.user.roles.includes("admin");

        if (!hasAdminRole) {
          clearAuthSession();
          router.replace("/auth?next=/admin/dashboard&reason=not_admin");
          return;
        }

        if (cancelled) return;

        setUser(payload.user);
        setAuthSession({
          user: {
            id: payload.user.id,
            email: payload.user.email,
            name: payload.user.name,
            roles: payload.user.roles,
            authProviders: payload.user.authProviders,
          },
        });
        setStatus("ready");
      } catch (error) {
        if (cancelled) return;
        clearAuthSession();
        if (error instanceof ApiRequestError && error.statusCode === 401) {
          router.replace("/admin/login?next=/admin/dashboard");
        } else {
          router.replace("/auth?next=/admin/dashboard");
        }
      }
    }

    void loadSession();
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    document.body.classList.add("admin-app");
    return () => {
      document.body.classList.remove("admin-app");
    };
  }, []);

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
    if (!searchOpen) return;
    function onDocClick(event: MouseEvent) {
      if (!searchPanelRef.current) return;
      const clickedInside = searchPanelRef.current.contains(event.target as Node);
      if (!clickedInside) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [searchOpen]);

  useEffect(() => {
    if (searchOpen && searchPanelRef.current) {
      const input = searchPanelRef.current.querySelector("input");
      (input as HTMLInputElement | null)?.focus();
    }
  }, [searchOpen]);

  const markNotificationsRead = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      setMarkingNotifications(true);
      try {
        await Promise.all(ids.map((id) => markAdminNotificationRead(id)));
        setAdminNotifications((current) =>
          current.map((item) => (ids.includes(item.id) ? { ...item, isRead: true } : item)),
        );
      } catch {
        // Swallow errors for now; header should be best-effort.
      } finally {
        setMarkingNotifications(false);
      }
    },
    [setAdminNotifications],
  );

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchOpen(false);
    setSearchValue("");
  }

  useEffect(() => {
    if (notificationsOpen && notificationsListRef.current) {
      notificationsListRef.current.scrollTop = 0;
    }
  }, [notificationsOpen]);

  function handleOpenNotifications() {
    setNotificationsOpen((prev) => {
      const next = !prev;
      if (next && unreadCount > 0) {
        const unreadIds = adminNotifications.filter((item) => !item.isRead).map((item) => item.id);
        if (unreadIds.length) {
          setAdminNotifications((current) =>
            current.map((item) => (unreadIds.includes(item.id) ? { ...item, isRead: true } : item)),
          );
          if (!markingNotifications) {
            void markNotificationsRead(unreadIds);
          }
        }
      }
      return next;
    });
  }

  const isActiveLink = (href: string) => {
    const [path, query] = href.split("?");
    if (pathname === path) return true;
    if (!query && path !== "/admin/dashboard" && pathname.startsWith(`${path}/`)) {
      return true;
    }
    if (!query) return false;
    const expected = new URLSearchParams(query);
    for (const [key, value] of expected.entries()) {
      if (searchParams.get(key) !== value) return false;
    }
    return pathname === path;
  };

  const navGroups = useMemo(
    () =>
      ADMIN_NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.map((item) => ({
          ...item,
          active: isActiveLink(item.href),
          childActive: item.children?.some((child) => isActiveLink(child.href)) ?? false,
        })),
      })),
    [pathname, searchParams],
  );

  useEffect(() => {
    setOpenItems((prev) => {
      const next = { ...prev };
      navGroups.forEach((group) => {
        group.items.forEach((item) => {
          if (item.children && (item.active || item.childActive)) {
            next[item.href] = true;
          }
        });
      });
      return next;
    });
    setOpenGroups((prev) => {
      const next = { ...prev };
      navGroups.forEach((group) => {
        if (group.items.some((item) => item.active || item.childActive)) {
          next[group.id] = true;
        }
      });
      return next;
    });
  }, [navGroups]);

  const initials =
    user?.name?.trim()?.slice(0, 2).toUpperCase() ??
    user?.email?.slice(0, 2).toUpperCase() ??
    "AD";

  const closeSidebarForMobile = () => {
    if (typeof window === "undefined") return;
    if (window.innerWidth <= 1024) {
      setMobileSidebarOpen(false);
    }
  };

  if (status !== "ready" || !user) {
    return (
      <div className="admin-status">
        <div className="admin-status-box">Verifying admin access…</div>
      </div>
    );
  }

  return (
    <div className={`admin-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <aside
        className={`admin-sidebar ${sidebarCollapsed ? "is-collapsed" : ""} ${
          mobileSidebarOpen ? "is-open" : ""
        }`}
      >
        <div className="admin-logo-row">
          <div className="admin-logo">
            <div className="admin-logo-mark">KA</div>
            <div className="admin-logo-text">
              <span className="eyebrow">KwachaAuctions</span>
              <span className="title">Admin</span>
            </div>
          </div>
          <button
            type="button"
            className="admin-sidebar-toggle"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        <nav className="admin-nav" aria-label="Admin navigation">
          {navGroups.map((group) => (
            <div key={group.id} className="admin-nav-group">
              <button
                type="button"
                className="admin-nav-group-toggle"
                onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))}
                aria-expanded={openGroups[group.id]}
              >
                <span className="admin-nav-group-label">{group.label}</span>
                <ChevronDown size={14} className={`admin-nav-group-icon ${openGroups[group.id] ? "is-open" : ""}`} />
              </button>
              {openGroups[group.id] ? (
                <div className="admin-nav-group-list">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const hasChildren = Boolean(item.children?.length);
                    const open = openItems[item.href] ?? false;
                    return (
                      <div key={item.href} className="admin-nav-item">
                        {hasChildren ? (
                          <button
                            type="button"
                            className={`admin-nav-parent ${item.active || item.childActive ? "active" : ""}`}
                            title={sidebarCollapsed ? item.label : undefined}
                            onClick={() => setOpenItems((prev) => ({ ...prev, [item.href]: !open }))}
                            aria-expanded={open}
                          >
                            <Icon className="admin-nav-icon" aria-hidden="true" />
                            <span className="admin-nav-label">{item.label}</span>
                            <ChevronDown size={14} className={`admin-nav-caret ${open ? "is-open" : ""}`} />
                          </button>
                        ) : (
                          <Link
                            href={item.href}
                            className={`admin-nav-link ${item.active ? "active" : ""}`}
                            title={sidebarCollapsed ? item.label : undefined}
                            onClick={closeSidebarForMobile}
                          >
                            <Icon className="admin-nav-icon" aria-hidden="true" />
                            <span className="admin-nav-label">{item.label}</span>
                            <span className="active-dot" />
                          </Link>
                        )}
                        {hasChildren && open ? (
                          <div className="admin-nav-sublist">
                            {item.children!.map((child) => (
                              <Link
                                key={child.href}
                                href={child.href}
                                className={`admin-nav-sublink ${isActiveLink(child.href) ? "active" : ""}`}
                                onClick={closeSidebarForMobile}
                              >
                                <span className="admin-nav-subdot" />
                                <span>{child.label}</span>
                              </Link>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-user">
            <div className="avatar">{initials}</div>
            <div className="admin-user-meta">
              <span className="name">{user.name || user.email}</span>
              <span className="role">Admin</span>
            </div>
          </div>
        </div>
      </aside>

      {mobileSidebarOpen ? (
        <button
          type="button"
          className="admin-sidebar-scrim"
          aria-label="Close sidebar"
          onClick={() => setMobileSidebarOpen(false)}
        />
      ) : null}

      <div className="admin-main">
        <header className="admin-header">
          <div className="admin-header-left">
            <div className="admin-page-kicker">Admin Console</div>
            <div className="admin-page-title">Overview</div>
          </div>
          <div className="admin-header-actions">
            <TooltipProvider>
              <div className="admin-icon-cluster">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="admin-icon-button"
                    aria-label="Search"
                    onClick={() => setSearchOpen((prev) => !prev)}
                  >
                    <Search size={14} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Search</TooltipContent>
              </Tooltip>
                <div className={`admin-search-panel ${searchOpen ? "is-open" : ""}`} ref={searchPanelRef}>
                  <form className="admin-search-form" onSubmit={handleSearchSubmit}>
                    <input
                      type="text"
                      value={searchValue}
                      onChange={(event) => setSearchValue(event.target.value)}
                      placeholder="Search dashboard..."
                      aria-label="Search dashboard"
                    />
                    <button type="submit">Go</button>
                  </form>
                </div>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="admin-notifications" ref={notificationsRef}>
                      <button type="button" className="admin-icon-button" aria-label="Notifications" onClick={handleOpenNotifications}>
                        <Bell size={14} />
                        {!notificationsOpen && unreadCount > 0 ? (
                          <span className="admin-icon-badge" aria-hidden="true">
                            {unreadCount > 9 ? "9+" : unreadCount}
                          </span>
                        ) : null}
                      </button>
                      {notificationsOpen ? (
                        <div className="admin-notifications-panel" role="dialog" aria-label="Recent notifications">
                          <div className="admin-notifications-header">
                            <span>Notifications</span>
                            <Link href="/admin/dashboard/notifications" className="admin-notifications-link" onClick={() => setNotificationsOpen(false)}>
                              View all
                            </Link>
                          </div>
                          <div className="admin-notifications-list" ref={notificationsListRef}>
                            {adminNotifications.length === 0 ? (
                              <div className="admin-notifications-empty">No notifications yet.</div>
                            ) : (
                              adminNotifications.slice(0, 6).map((item) => (
                                <div key={item.id} className={`admin-notifications-item ${item.isRead ? "is-read" : ""}`}>
                                  <div className="admin-notifications-avatar">
                                    <Bell size={14} />
                                  </div>
                                  <div className="admin-notifications-body">
                                    <div className="admin-notifications-message">{item.message}</div>
                                    <div className="admin-notifications-meta">
                                      {item.createdAt ? formatRelativeTime(item.createdAt) : "Just now"}
                                    </div>
                                  </div>
                                  {!item.isRead ? <span className="admin-notifications-dot" aria-hidden="true" /> : null}
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Notifications</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" className="admin-icon-button" aria-label="Help">
                      <HelpCircle size={14} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Help</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" className="admin-icon-button" aria-label="Sign out">
                      <LogOut size={14} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Sign out</TooltipContent>
                </Tooltip>
              </div>
            </TooltipProvider>
            <button
              type="button"
              className="admin-icon-button only-mobile"
              aria-label="Open sidebar"
              onClick={() => setMobileSidebarOpen(true)}
            >
              <Menu size={16} />
            </button>
            <div className="admin-chip">Role: Admin</div>
          </div>
        </header>

        <main className="admin-content">
          <motion.section
            className="admin-card admin-card-ghost"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { delay: 0.15 } }}
          >
            {children}
          </motion.section>
        </main>

        <footer className="admin-footer">
          <span>Internal admin workspace</span>
          <span className="admin-footer-meta">{new Date().getFullYear()}</span>
        </footer>
      </div>
    </div>
  );
}
