import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="text-lg font-semibold tracking-tight" style={{ color: "var(--app-text)" }}>
          KwachaAuctions
        </Link>

        <div className="flex items-center gap-4">
          <nav className="flex items-center gap-4 text-sm font-medium" style={{ color: "var(--app-muted)" }}>
            <Link href="/auctions" className="transition-colors hover:opacity-90" style={{ color: "var(--app-text)" }}>
              Live Auctions
            </Link>
          </nav>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
