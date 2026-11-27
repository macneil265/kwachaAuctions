"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getStoredUser, type StoredUser } from "@/lib/auth-storage";
import { useUserNotifications } from "@/hooks/use-user-notifications";

const NAV_ITEMS = [
  { href: "/dashboard/seller", label: "Seller Workspace", roles: ["seller", "admin"] },
  { href: "/dashboard/buyer/settings", label: "Account settings", roles: ["buyer", "seller", "admin"] },
  { href: "/dashboard/notifications", label: "Notifications", roles: ["buyer", "seller", "admin"] },
  { href: "/dashboard/admin", label: "Admin Suite", roles: ["admin"] },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [user, setUser] = useState<StoredUser | null>(null);

  useEffect(() => {
    setMounted(true);
    setUser(getStoredUser());
  }, [pathname]);

  const roles = user?.roles ?? [];
  const canSee = NAV_ITEMS.filter((item) => item.roles.some((role) => roles.includes(role)));
  const { unreadCount } = useUserNotifications(30, { live: false, enabled: mounted && Boolean(user?.id) });

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="rounded-xl border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
          <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--color-gold-primary)", background: "var(--color-gold-muted)" }}>
            <p className="font-display text-sm font-semibold" style={{ color: "var(--app-text)" }}>
              Dashboard
            </p>
            <p className="font-ui text-xs" style={{ color: "var(--app-muted)" }}>
              Operations, listings, moderation
            </p>
          </div>

          <nav className="mt-3 space-y-2">
            {canSee.map((item) => {
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="block rounded-md border px-3 py-2 text-sm"
                  style={{
                    borderColor: active ? "var(--color-gold-primary)" : "var(--app-border)",
                    background: active ? "var(--color-gold-muted)" : "var(--app-bg)",
                    color: "var(--app-text)",
                  }}
                >
                  <span className="font-display font-semibold">{item.label}</span>
                  {item.href === "/dashboard/notifications" && unreadCount > 0 ? (
                    <span
                      className="ml-2 inline-flex min-w-[20px] items-center justify-center rounded-full border px-1.5 text-[10px] font-semibold"
                      style={{ borderColor: "var(--color-gold-primary)", color: "var(--app-text)", background: "var(--color-gold-muted)" }}
                    >
                      {unreadCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="rounded-xl border" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
          <div className="h-1 rounded-t-xl" style={{ background: "linear-gradient(90deg, var(--color-gold-primary), #eab308)" }} />
          <div className="p-4 sm:p-5">{children}</div>
        </div>
      </div>
    </section>
  );
}
