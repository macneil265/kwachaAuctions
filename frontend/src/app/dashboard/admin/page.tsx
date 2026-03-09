"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { getStoredUser } from "@/lib/auth-storage";

const SUITE_MODULES = [
  { title: "Listings Moderation", desc: "Approve/reject pending listings, handle disputes and policy actions.", href: "/auctions?status=pending_review" },
  { title: "User Management", desc: "Review sellers, role assignments, account risk and verification health.", href: "/dashboard/admin" },
  { title: "Payments & Escrow", desc: "Track settlement states, release windows and exception workflows.", href: "/dashboard/admin" },
  { title: "Platform Metrics", desc: "See auction velocity, conversion and trust signals across the marketplace.", href: "/dashboard/admin" },
];

export default function AdminDashboardPage() {
  const user = useMemo(() => getStoredUser(), []);
  const roles = user?.roles ?? [];
  const isAdmin = roles.includes("admin");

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
          Full operational control center for trust, moderation, payments and platform health.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {SUITE_MODULES.map((module) => (
          <article key={module.title} className="rounded-lg border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
            <h2 className="font-display text-base font-semibold" style={{ color: "var(--app-text)" }}>
              {module.title}
            </h2>
            <p className="font-ui mt-1 text-sm" style={{ color: "var(--app-muted)" }}>
              {module.desc}
            </p>
            <div className="mt-3">
              <Link href={module.href}>
                <Button size="sm" variant="outline">
                  Open
                </Button>
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
