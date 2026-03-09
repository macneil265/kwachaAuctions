import Link from "next/link";
import { AuctionCard } from "@/components/auctions/auction-card";
import { HomeHeroCarousel } from "@/components/home/home-hero-carousel";
import { getAuctions } from "@/lib/api";
import { formatCurrency } from "@/lib/format";

export default async function HomePage() {
  const [{ items: activeItems }, { items: closedItems }] = await Promise.all([
    getAuctions({ page: 1, limit: 12, status: "active" }),
    getAuctions({ page: 1, limit: 6, status: "ended" }),
  ]);
  const featured = activeItems.slice(0, 9);
  const recentlyClosed = closedItems.slice(0, 3);
  const closedSummary = recentlyClosed.reduce(
    (acc, item) => {
      acc.totalBids += item.bidCount ?? 0;
      acc.winnerCount += item.hasWinner ? 1 : 0;
      acc.finalValue += item.finalPrice ?? item.currentPrice;
      return acc;
    },
    { totalBids: 0, winnerCount: 0, finalValue: 0 },
  );

  return (
    <>
      <HomeHeroCarousel items={featured} />

      <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mt-2 flex items-end justify-between">
          <div>
            <h2 className="text-xl font-semibold" style={{ color: "var(--app-text)" }}>
              Featured Live Auctions
            </h2>
            <p className="text-sm" style={{ color: "var(--app-muted)" }}>
              Updated from current active inventory.
            </p>
          </div>
          <Link href="/auctions" className="text-sm underline" style={{ color: "var(--app-text)" }}>
            View all
          </Link>
        </div>

        {featured.length === 0 ? (
          <p className="mt-4 rounded-lg border p-6 text-sm" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)", color: "var(--app-muted)" }}>
            No active auctions yet.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {featured.map((auction, index) => (
              <AuctionCard key={auction.id} auction={auction} index={index} />
            ))}
          </div>
        )}

        <div className="mt-10 flex items-end justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold" style={{ color: "var(--app-text)" }}>
              Recently Closed Auctions
            </h2>
            <p className="font-ui text-sm" style={{ color: "var(--app-muted)" }}>
              Past successful bidding activity for confidence and transparency.
            </p>
          </div>
          <Link href="/auctions?status=ended" className="text-sm underline" style={{ color: "var(--app-text)" }}>
            View closed
          </Link>
        </div>

        <div
          className="mt-4 grid grid-cols-1 gap-3 rounded-lg border p-4 md:grid-cols-3"
          style={{ borderColor: "var(--color-gold-primary)", background: "var(--color-gold-muted)" }}
        >
          <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
            <p className="font-ui text-xs uppercase tracking-wide" style={{ color: "var(--app-muted)" }}>
              Closed Listings
            </p>
            <p className="font-display text-lg font-bold" style={{ color: "var(--app-text)" }}>
              {recentlyClosed.length}
            </p>
          </div>
          <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
            <p className="font-ui text-xs uppercase tracking-wide" style={{ color: "var(--app-muted)" }}>
              Winner Count
            </p>
            <p className="font-display text-lg font-bold" style={{ color: "var(--app-text)" }}>
              {closedSummary.winnerCount}
            </p>
          </div>
          <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
            <p className="font-ui text-xs uppercase tracking-wide" style={{ color: "var(--app-muted)" }}>
              Bids Placed / Final Value
            </p>
            <p className="font-display text-lg font-bold" style={{ color: "var(--app-text)" }}>
              {closedSummary.totalBids} / {formatCurrency(closedSummary.finalValue)}
            </p>
          </div>
        </div>

        {recentlyClosed.length === 0 ? (
          <p className="mt-4 rounded-lg border p-6 text-sm" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)", color: "var(--app-muted)" }}>
            No closed auctions yet.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {recentlyClosed.map((auction, index) => (
              <AuctionCard key={`closed-${auction.id}`} auction={auction} index={index} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
