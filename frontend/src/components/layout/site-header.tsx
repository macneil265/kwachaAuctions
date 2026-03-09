"use client";

import Link from "next/link";
import Image from "next/image";
import { LogIn, Search, UserPlus, ChevronDown, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { IconButton, IconLink } from "@/components/ui/icon-button";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { clearAuthSession, getAccessToken, getRefreshToken, getStoredUser } from "@/lib/auth-storage";
import { logoutUser } from "@/lib/api";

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

  useEffect(() => {
    const token = getAccessToken();
    const user = getStoredUser();
    setAuthenticated(Boolean(token));
    setUserName(user?.name || user?.email || "");
    const roles = user?.roles ?? [];
    setIsSellerOrAdmin(roles.includes("seller") || roles.includes("admin"));
  }, [pathname]);

  async function onLogout() {
    try {
      setLoadingLogout(true);
      const refreshToken = getRefreshToken();
      if (refreshToken) await logoutUser({ refreshToken });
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
