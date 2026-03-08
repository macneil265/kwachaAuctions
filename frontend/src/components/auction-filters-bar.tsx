import { Eraser, ListFilter, Search } from "lucide-react";
import { IconButton, IconLink } from "@/components/ui/icon-button";

interface AuctionFiltersBarProps {
  q?: string;
  status?: string;
  category?: string;
  sort?: string;
}

const statusOptions = [
  { value: "", label: "All Statuses" },
  { value: "active", label: "Active" },
  { value: "pending_review", label: "Pending Review" },
  { value: "scheduled", label: "Scheduled" },
  { value: "ended", label: "Ended" },
];

const categoryOptions = [
  { value: "", label: "All Categories" },
  { value: "general", label: "General" },
  { value: "vehicles", label: "Vehicles" },
  { value: "physical_goods", label: "Physical Goods" },
  { value: "digital_assets", label: "Digital Assets" },
  { value: "real_estate", label: "Real Estate" },
  { value: "art_collectibles", label: "Art & Collectibles" },
];

const sortOptions = [
  { value: "created_desc", label: "Newest" },
  { value: "bid_desc", label: "Highest Bid" },
  { value: "bid_asc", label: "Lowest Bid" },
  { value: "end_asc", label: "Ending Soon" },
  { value: "end_desc", label: "Ending Later" },
];

export function AuctionFiltersBar({ q, status, category, sort }: AuctionFiltersBarProps) {
  return (
    <form
      className="mb-6 grid grid-cols-1 gap-3 rounded-lg border p-4 md:grid-cols-5"
      style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}
    >
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--app-muted)" }} />
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="Search auctions..."
          className="h-9 w-full rounded-md border pl-9 pr-3 text-sm outline-none transition focus-visible:ring-2"
          style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)", boxShadow: "none" }}
        />
      </div>

      <select
        name="category"
        defaultValue={category ?? ""}
        className="h-9 rounded-md border px-3 text-sm outline-none transition focus-visible:ring-2"
        style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
      >
        {categoryOptions.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>

      <select
        name="status"
        defaultValue={status ?? ""}
        className="h-9 rounded-md border px-3 text-sm outline-none transition focus-visible:ring-2"
        style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
      >
        {statusOptions.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>

      <select
        name="sort"
        defaultValue={sort ?? "created_desc"}
        className="h-9 rounded-md border px-3 text-sm outline-none transition focus-visible:ring-2"
        style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
      >
        {sortOptions.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>

      <div className="flex items-center gap-2">
        <IconButton type="submit" label="Apply Filters" icon={<ListFilter size={16} />} />
        <IconLink label="Reset Filters" href="/auctions" icon={<Eraser size={16} />} />
      </div>
    </form>
  );
}
