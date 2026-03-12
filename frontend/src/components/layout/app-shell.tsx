"use client";

import { usePathname } from "next/navigation";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin");

  return (
    <div className="min-h-screen">
      {!isAdmin && <SiteHeader />}
      <ImpersonationBanner />
      <main className={isAdmin ? "admin-app" : undefined}>{children}</main>
      {!isAdmin && <SiteFooter />}
    </div>
  );
}
