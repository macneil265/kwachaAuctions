"use client";

import { AuctionCard } from "@/components/auctions/auction-card";
import { useLiveAuctions } from "@/hooks/use-live-auctions";
import type { Auction } from "@/types/auction";

interface LiveAuctionGridProps {
  items: Auction[];
}

export function LiveAuctionGrid({ items }: LiveAuctionGridProps) {
  const liveItems = useLiveAuctions(items);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {liveItems.map((auction, index) => (
        <AuctionCard key={auction.id} auction={auction} index={index} />
      ))}
    </div>
  );
}
