import { RealtimeAuctionPanel } from "@/components/auctions/realtime-auction-panel";
import { getAuctionBids, getAuctionById } from "@/lib/api";

interface AuctionDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function AuctionDetailPage({ params }: AuctionDetailPageProps) {
  const { id } = await params;
  const [auction, bids] = await Promise.all([getAuctionById(id), getAuctionBids(id, { page: 1, limit: 30 })]);
  const initialNowMs = Date.now();

  return (
    <section className="mx-auto w-full max-w-screen-2xl px-6 py-10 lg:px-10">
      <RealtimeAuctionPanel auctionId={id} initialAuction={auction} initialBids={bids.items} initialNowMs={initialNowMs} />
    </section>
  );
}
