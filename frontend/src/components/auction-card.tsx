import { ArrowUpRight } from "lucide-react";
import { IconLink } from "@/components/ui/icon-button";
import { formatCurrency, formatDate } from "@/lib/format";
import type { Auction } from "@/types/auction";

interface AuctionCardProps {
  auction: Auction;
  index?: number;
}

export function AuctionCard({ auction }: AuctionCardProps) {
  return (
    <article className="rounded-lg border p-5" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold" style={{ color: "var(--app-text)" }}>
          {auction.title}
        </h3>
        <span className="rounded-md px-2 py-1 text-xs font-medium" style={{ background: "var(--color-surface-muted)", color: "var(--app-muted)" }}>
          {auction.status ?? "unknown"}
        </span>
      </div>

      <p className="mb-4 line-clamp-2 text-sm" style={{ color: "var(--app-muted)" }}>
        {auction.description}
      </p>

      <dl className="space-y-2 text-sm">
        <div className="flex justify-between">
          <dt style={{ color: "var(--app-muted)" }}>Current Bid</dt>
          <dd className="font-semibold" style={{ color: "var(--app-text)" }}>
            {formatCurrency(auction.currentPrice)}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt style={{ color: "var(--app-muted)" }}>Ends</dt>
          <dd style={{ color: "var(--app-text)" }}>{formatDate(auction.endTime)}</dd>
        </div>
      </dl>

      <div className="mt-5 flex justify-end">
        <IconLink label="Open Auction" href={`/auctions/${auction.id}`} icon={<ArrowUpRight size={16} />} />
      </div>
    </article>
  );
}
