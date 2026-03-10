import Link from "next/link";
import { Button } from "@/components/ui/button";

const SUITE_MODULES = [
  { title: "Moderation Queue", desc: "Approve/reject pending listing submissions with reasons and audit visibility.", href: "/dashboard/admin/moderation" },
  { title: "User Management", desc: "Review user roles, provider links, and account trust posture.", href: "/dashboard/admin/users" },
  { title: "Escrow & Payments", desc: "Track transaction and escrow state distribution plus recent payment events.", href: "/dashboard/admin/escrow-payments" },
  { title: "Platform Analytics", desc: "See auction/bid/user operational metrics and marketplace momentum.", href: "/dashboard/admin/analytics" },
];

export default function AdminDashboardPage() {
  return (
    <div className="space-y-4">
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
