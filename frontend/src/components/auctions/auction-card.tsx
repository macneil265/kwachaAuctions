import { ArrowUpRight } from "lucide-react";
import { IconLink } from "@/components/ui/icon-button";
import { formatCurrency, formatDate } from "@/lib/format";
import { resolveAuctionImage } from "@/lib/utils";
import type { Auction } from "@/types/auction";

interface AuctionCardProps {
  auction: Auction;
  index?: number;
}

function getStatusStyles(status: Auction["status"]) {
  if (status === "active") {
    return {
      background: "var(--color-success-muted)",
      color: "var(--color-success)",
      borderColor: "var(--color-success)",
    };
  }
  if (status === "ended" || status === "cancelled" || status === "rejected") {
    return {
      background: "var(--color-danger-muted)",
      color: "var(--color-danger)",
      borderColor: "var(--color-danger)",
    };
  }

  return {
    background: "var(--color-surface-muted)",
    color: "var(--app-muted)",
    borderColor: "var(--app-border)",
  };
}

export function AuctionCard({ auction }: AuctionCardProps) {
  const coverImage = resolveAuctionImage(auction.images);
  const now = Date.now();
  const endedByTime = auction.endTime ? new Date(auction.endTime).getTime() <= now : false;
  const effectiveStatus = auction.status === "active" && endedByTime ? "ended" : auction.status ?? "active";
  const statusStyles = getStatusStyles(effectiveStatus);
  const primaryAmount = effectiveStatus === "ended" ? (auction.finalPrice ?? auction.currentPrice) : auction.currentPrice;
  const reserveLabel = auction.reservePrice ? (auction.reserveMet ? "Reserve met" : "Reserve not met") : null;
  const isReserveNotMet = auction.status === "reserve_not_met";

  return (
    <article className="rounded-lg border p-5" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
      <div className="mb-4 overflow-hidden rounded-md border" style={{ borderColor: "var(--app-border)" }}>
        <img
          src={coverImage}
          alt={auction.title}
          className="h-40 w-full object-cover"
          loading="lazy"
        />
      </div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="font-display text-base font-semibold" style={{ color: "var(--app-text)" }}>
          {auction.title}
        </h3>
        <span
          className="font-ui rounded-md border px-2 py-1 text-xs font-medium"
          style={{ background: statusStyles.background, color: statusStyles.color, borderColor: statusStyles.borderColor }}
        >
          {auction.status ?? "unknown"}
        </span>
      </div>

      <p className="font-ui mb-4 line-clamp-2 text-sm" style={{ color: "var(--app-muted)" }}>
        {auction.description}
      </p>

      <dl className="font-ui space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="uppercase tracking-wide" style={{ color: "var(--app-muted)" }}>
            {auction.status === "ended" ? "Final Price" : "Current Bid"}
          </dt>
          <dd className="font-display font-bold" style={{ color: "var(--color-success)" }}>
            {formatCurrency(primaryAmount)}
          </dd>
        </div>
        {isReserveNotMet ? (
          <p className="text-[0.65rem] uppercase tracking-[0.25em] text-warning-foreground" style={{ color: "var(--color-warning)" }}>
            Seller still deciding—expects to accept or relist within 48h.
          </p>
        ) : null}
        {auction.status === "ended" ? (
          <div className="flex justify-between">
            <dt className="uppercase tracking-wide" style={{ color: "var(--app-muted)" }}>
              Bids Placed
            </dt>
            <dd style={{ color: "var(--app-text)" }}>{auction.bidCount ?? 0}</dd>
          </div>
        ) : null}
        <div className="flex justify-between">
          <dt className="uppercase tracking-wide" style={{ color: "var(--app-muted)" }}>Ends</dt>
          <dd style={{ color: "var(--app-text)" }}>{formatDate(auction.endTime)}</dd>
        </div>
      </dl>

      <div className="mt-4 flex items-center justify-between text-xs font-ui text-[var(--app-muted)]">
        {auction.location ? (
          <span className="uppercase tracking-wide">Location: {auction.location}</span>
        ) : (
          <span className="uppercase tracking-wide text-transparent">Location</span>
        )}
        {reserveLabel ? (
          <span
            className="rounded-md border px-2 py-1 font-semibold uppercase tracking-wide"
            style={{
              borderColor: auction.reserveMet ? "var(--color-success)" : "var(--color-warning)",
              color: auction.reserveMet ? "var(--color-success)" : "var(--color-warning)",
            }}
          >
            {reserveLabel}
          </span>
        ) : null}
      </div>

      <div className="mt-5 flex justify-end">
        <IconLink label="Open Auction" href={`/auctions/${auction.id}`} icon={<ArrowUpRight size={16} />} />
      </div>
    </article>
  );
}
