import type { Metadata } from "next";
import { AuctionFiltersBar } from "@/components/auctions/auction-filters-bar";
import { AuctionsHeaderBadge } from "@/components/auctions/auctions-header-badge";
import { LiveAuctionGrid } from "@/components/auctions/live-auction-grid";
import { getAuctions } from "@/lib/api";
import type { Auction } from "@/types/auction";

export const metadata: Metadata = {
  title: "Live auctions | KwachaAuctions",
  description: "Browse live and upcoming auctions on KwachaAuctions. Filter by status, category, and price to find items to bid on in Malawi.",
  alternates: {
    canonical: "/auctions",
  },
  openGraph: {
    title: "Live auctions | KwachaAuctions",
    description: "Discover live and upcoming auctions on KwachaAuctions.",
    type: "website",
  },
};

interface AuctionsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function parseString(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function parseNumberInput(input: string | string[] | undefined): number | undefined {
  const value = parseString(input);
  if (!value) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return undefined;
  return parsed;
}

function parseBooleanInput(input: string | string[] | undefined): boolean {
  const value = parseString(input).toLowerCase();
  return value === "true" || value === "1";
}

function sortAuctions(items: Auction[], sort: string): Auction[] {
  const sorted = [...items];

  switch (sort) {
    case "bid_desc":
      sorted.sort((a, b) => b.currentPrice - a.currentPrice);
      return sorted;
    case "bid_asc":
      sorted.sort((a, b) => a.currentPrice - b.currentPrice);
      return sorted;
    case "end_asc":
      sorted.sort((a, b) => new Date(a.endTime).getTime() - new Date(b.endTime).getTime());
      return sorted;
    case "end_desc":
      sorted.sort((a, b) => new Date(b.endTime).getTime() - new Date(a.endTime).getTime());
      return sorted;
    default:
      return sorted;
  }
}

export default async function AuctionsPage({ searchParams }: AuctionsPageProps) {
  const params = await searchParams;
  const q = parseString(params.q).trim();
  const qNormalized = q.toLowerCase();
  const status = parseString(params.status);
  const category = parseString(params.category);
  const sort = parseString(params.sort) || "created_desc";
  const priceMin = parseNumberInput(params.priceMin);
  const priceMax = parseNumberInput(params.priceMax);
  const location = parseString(params.location);
  const endingSoon = parseBooleanInput(params.endingSoon);
  const newlyListed = parseBooleanInput(params.newlyListed);

  const { items, pagination } = await getAuctions({
    page: 1,
    limit: 24,
    status: status || undefined,
    category: category || undefined,
    priceMin,
    priceMax,
    location: location || undefined,
    endingSoon: endingSoon ? true : undefined,
    newlyListed: newlyListed ? true : undefined,
  });

  const filtered = q
    ? items.filter((item) => {
        const source = `${item.title} ${item.description} ${item.category}`.toLowerCase();
        return source.includes(qNormalized);
      })
    : items;

  const displayItems = sortAuctions(filtered, sort);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-4">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold" style={{ color: "var(--app-text)" }}>
            Live Auctions
          </h1>
          <AuctionsHeaderBadge />
        </div>
        <p className="mt-1 text-sm" style={{ color: "var(--app-muted)" }}>
          {pagination.total} listing(s) available
        </p>
      </div>

      <AuctionFiltersBar
        q={q}
        status={status}
        category={category}
        sort={sort}
        priceMin={priceMin?.toString()}
        priceMax={priceMax?.toString()}
        location={location}
        endingSoon={endingSoon}
        newlyListed={newlyListed}
      />

      {displayItems.length === 0 ? (
        <p className="rounded-lg border p-6 text-sm" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)", color: "var(--app-muted)" }}>
          No auctions match your current filters.
        </p>
      ) : (
        <LiveAuctionGrid items={displayItems} />
      )}
    </section>
  );
}
