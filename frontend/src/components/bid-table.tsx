import type { Bid } from "@/types/auction";
import { formatCurrency, formatDate } from "@/lib/format";

interface BidTableProps {
  bids: Bid[];
}

export function BidTable({ bids }: BidTableProps) {
  if (bids.length === 0) {
    return (
      <p className="rounded-lg border p-4 text-sm" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)", color: "var(--app-muted)" }}>
        No bids yet.
      </p>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
      <table className="min-w-full text-sm">
        <thead style={{ background: "var(--color-surface-muted)", color: "var(--app-muted)" }} className="text-left">
          <tr>
            <th className="px-4 py-3 font-medium">Amount</th>
            <th className="px-4 py-3 font-medium">Bidder</th>
            <th className="px-4 py-3 font-medium">Type</th>
            <th className="px-4 py-3 font-medium">Placed</th>
          </tr>
        </thead>
        <tbody>
          {bids.map((bid) => (
            <tr key={bid.id} className="border-t" style={{ borderColor: "var(--app-border)" }}>
              <td className="px-4 py-3 font-medium" style={{ color: "var(--app-text)" }}>
                {formatCurrency(bid.amount)}
              </td>
              <td className="px-4 py-3" style={{ color: "var(--app-muted)" }}>
                {bid.bidderId.slice(0, 8)}...
              </td>
              <td className="px-4 py-3" style={{ color: "var(--app-muted)" }}>
                {bid.isProxyBid ? "Proxy" : "Manual"}
              </td>
              <td className="px-4 py-3" style={{ color: "var(--app-muted)" }}>
                {formatDate(bid.placedAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
