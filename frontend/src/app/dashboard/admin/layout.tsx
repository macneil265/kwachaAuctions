"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { getStoredUser } from "@/lib/auth-storage";

const ADMIN_NAV = [
  { href: "/dashboard/admin", label: "Overview" },
  { href: "/dashboard/admin/moderation", label: "Moderation Queue" },
  { href: "/dashboard/admin/users", label: "Users" },
  { href: "/dashboard/admin/escrow-payments", label: "Escrow & Payments" },
  { href: "/dashboard/admin/analytics", label: "Analytics" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const user = getStoredUser();
  const isAdmin = (user?.roles ?? []).includes("admin");

  if (!user?.id) {
    return (
      <p className="font-ui text-sm" style={{ color: "var(--app-muted)" }}>
        <Link href="/auth?next=/dashboard/admin" className="underline">
          Sign in
        </Link>{" "}
        to access admin suite.
      </p>
    );
  }

  if (!isAdmin) {
    return (
      <p className="font-ui text-sm" style={{ color: "var(--color-warning)" }}>
        Your account is not an admin account.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-xl font-bold" style={{ color: "var(--app-text)" }}>
          Admin Suite
        </h1>
        <p className="font-ui text-sm" style={{ color: "var(--app-muted)" }}>
          Moderation, users, escrow/payments, and platform analytics.
        </p>
      </header>

      <nav className="flex flex-wrap gap-2">
        {ADMIN_NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-md border px-3 py-1.5 text-sm"
              style={{
                borderColor: active ? "var(--color-gold-primary)" : "var(--app-border)",
                background: active ? "var(--color-gold-muted)" : "var(--app-bg)",
                color: "var(--app-text)",
              }}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      {children}
    </div>
  );
}

