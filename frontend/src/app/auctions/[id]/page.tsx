import type { Metadata } from "next";
import { RealtimeAuctionPanel } from "@/components/auctions/realtime-auction-panel";
import { getAuctionBids, getAuctionById } from "@/lib/api";

interface AuctionDetailPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata(props: AuctionDetailPageProps): Promise<Metadata> {
  const { id } = await props.params;

  try {
    const auction = await getAuctionById(id);
    const title = `${auction.title} | KwachaAuctions`;
    const description = auction.description?.slice(0, 150) || "View live bidding details for this auction on KwachaAuctions.";

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        type: "website",
      },
      alternates: {
        canonical: `/auctions/${id}`,
      },
    };
  } catch {
    return {
      title: "Auction | KwachaAuctions",
      description: "View live bidding details for this auction on KwachaAuctions.",
    };
  }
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

