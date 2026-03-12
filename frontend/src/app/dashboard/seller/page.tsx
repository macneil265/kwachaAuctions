"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiRequestError, createAuction, type CreateAuctionInput, getAuctions, uploadListingImages } from "@/lib/api";
import { getStoredUser, hasStoredSession } from "@/lib/auth-storage";
import { formatCurrency, formatDate } from "@/lib/format";
import type { Auction } from "@/types/auction";

type ListingStatusFilter = "all" | "active" | "pending_review" | "ended" | "rejected";

const CATEGORY_OPTIONS: Array<{ value: CreateAuctionInput["category"]; label: string }> = [
  { value: "general", label: "General" },
  { value: "vehicles", label: "Vehicles" },
  { value: "physical_goods", label: "Physical Goods" },
  { value: "digital_assets", label: "Digital Assets" },
  { value: "real_estate", label: "Real Estate" },
  { value: "art_collectibles", label: "Art & Collectibles" },
];

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function toIsoFromLocal(localDateTime: string): string | null {
  if (!localDateTime) return null;
  const date = new Date(localDateTime);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function toPositiveInt(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.floor(n);
}

export default function SellerDashboardPage() {
  const user = useMemo(() => getStoredUser(), []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [listings, setListings] = useState<Auction[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ListingStatusFilter>("all");
  const [sorting, setSorting] = useState<SortingState>([]);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<CreateAuctionInput["category"]>("general");
  const [startingPrice, setStartingPrice] = useState("");
  const [reservePrice, setReservePrice] = useState("");
  const [buyItNowPrice, setBuyItNowPrice] = useState("");
  const [minBidIncrement, setMinBidIncrement] = useState("500");
  const [endTime, setEndTime] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");

  const roles = user?.roles ?? [];
  const canManageListings = roles.includes("seller") || roles.includes("admin");

  const loadListings = useCallback(async () => {
    if (!user?.id) {
      setError("Sign in to access your dashboard.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError("");
      const response = await getAuctions({
        page: 1,
        limit: 100,
        sellerId: user.id,
      });
      setListings(response.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load listings.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  const filtered = useMemo(() => {
    const q = normalize(search);
    return listings.filter((item) => {
      const matchesStatus = status === "all" ? true : item.status === status;
      if (!matchesStatus) return false;
      if (!q) return true;
      const source = `${item.title} ${item.description} ${item.category}`.toLowerCase();
      return source.includes(q);
    });
  }, [listings, search, status]);

  const tableColumns = useMemo<ColumnDef<Auction>[]>(
    () => [
      {
        header: "Listing",
        accessorKey: "title",
        cell: ({ row }) => (
          <div>
            <div className="font-medium">{row.original.title}</div>
            <div className="text-xs" style={{ color: "var(--app-muted)" }}>
              {row.original.category}
            </div>
          </div>
        ),
      },
      {
        header: "Status",
        accessorKey: "status",
        cell: ({ row }) => row.original.status ?? "-",
      },
      {
        header: "Current Price",
        accessorKey: "currentPrice",
        cell: ({ row }) => formatCurrency(row.original.currentPrice),
      },
      {
        header: "Ends",
        accessorKey: "endTime",
        cell: ({ row }) => formatDate(row.original.endTime),
      },
      {
        header: "Actions",
        id: "actions",
        enableSorting: false,
        cell: ({ row }) => (
          <Link href={`/auctions/${row.original.id}`} className="underline" style={{ color: "var(--app-text)" }}>
            View
          </Link>
        ),
      },
    ],
    [],
  );

  const listingsTable = useReactTable({
    data: filtered,
    columns: tableColumns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const stats = useMemo(() => {
    const total = listings.length;
    const active = listings.filter((item) => item.status === "active").length;
    const pending = listings.filter((item) => item.status === "pending_review").length;
    const ended = listings.filter((item) => item.status === "ended").length;
    return { total, active, pending, ended };
  }, [listings]);

  async function onFilesSelected(event: React.ChangeEvent<HTMLInputElement>) {
    if (!hasStoredSession()) {
      setCreateError("Sign in first to upload listing images.");
      return;
    }

    const selected = event.target.files ? Array.from(event.target.files) : [];
    if (!selected.length) return;

    setCreateError("");
    setUploading(true);
    try {
      const urls = await uploadListingImages({ files: selected, accessToken: "" });
      setImages((prev) => [...prev, ...urls]);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setCreateError(err.message);
      } else {
        setCreateError("Image upload failed.");
      }
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function onCreateListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError("");
    setCreateSuccess("");

    if (!hasStoredSession()) {
      setCreateError("Sign in first to create a listing.");
      return;
    }

    if (!canManageListings) {
      setCreateError("Your account role cannot create listings. Use a seller/admin account.");
      return;
    }

    const parsedStart = toPositiveInt(startingPrice);
    if (!parsedStart) {
      setCreateError("Starting price must be a positive number.");
      return;
    }

    const isoEndTime = toIsoFromLocal(endTime);
    if (!isoEndTime) {
      setCreateError("Select a valid end date and time.");
      return;
    }

    if (images.length === 0) {
      setCreateError("Upload at least one image.");
      return;
    }

    const input: CreateAuctionInput = {
      title: title.trim(),
      description: description.trim(),
      category,
      images,
      startingPrice: parsedStart,
      endTime: isoEndTime,
      reservePrice: toPositiveInt(reservePrice),
      buyItNowPrice: toPositiveInt(buyItNowPrice),
      minBidIncrement: toPositiveInt(minBidIncrement),
    };

    setCreateLoading(true);
    try {
      const auction = await createAuction({ input, accessToken: "" });
      setCreateSuccess(`Listing created and pending review. Auction ID: ${auction.id}`);
      setTitle("");
      setDescription("");
      setCategory("general");
      setStartingPrice("");
      setReservePrice("");
      setBuyItNowPrice("");
      setMinBidIncrement("500");
      setEndTime("");
      setImages([]);
      await loadListings();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setCreateError(err.message);
      } else {
        setCreateError("Unable to create listing right now.");
      }
    } finally {
      setCreateLoading(false);
    }
  }

  return (
    <div>
      <div className="space-y-5 rounded-lg border" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
        <div className="border-b px-5 py-4" style={{ borderColor: "var(--app-border)" }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold" style={{ color: "var(--app-text)" }}>
                Seller Dashboard
              </h1>
              <p className="text-sm" style={{ color: "var(--app-muted)" }}>
                Manage listings and publish new inventory.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/auctions">
                <Button variant="outline" size="sm">
                  Browse Market
                </Button>
              </Link>
            </div>
          </div>
        </div>

        {user?.id && canManageListings ? (
          <div className="px-5">
            <form className="space-y-4 rounded-md border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }} onSubmit={onCreateListing}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold" style={{ color: "var(--app-text)" }}>
                  Create New Listing
                </h2>
                <span className="text-xs" style={{ color: "var(--app-muted)" }}>
                  Seller/Admin only
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                    Title
                  </label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="MacBook Pro M1 13-inch" required />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                    Description
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="min-h-28 w-full rounded-md border px-3 py-2 text-sm outline-none"
                    style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CreateAuctionInput["category"])}
                    className="h-9 w-full rounded-md border px-3 text-sm outline-none"
                    style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
                  >
                    {CATEGORY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                    End Time
                  </label>
                  <Input type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                    Starting Price
                  </label>
                  <Input inputMode="numeric" value={startingPrice} onChange={(e) => setStartingPrice(e.target.value)} placeholder="1200000" required />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                    Minimum Increment
                  </label>
                  <Input inputMode="numeric" value={minBidIncrement} onChange={(e) => setMinBidIncrement(e.target.value)} placeholder="500" />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                    Reserve Price (optional)
                  </label>
                  <Input inputMode="numeric" value={reservePrice} onChange={(e) => setReservePrice(e.target.value)} placeholder="1500000" />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                    Buy It Now (optional)
                  </label>
                  <Input inputMode="numeric" value={buyItNowPrice} onChange={(e) => setBuyItNowPrice(e.target.value)} placeholder="1800000" />
                </div>
              </div>

              <div className="rounded-md border p-3" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-medium" style={{ color: "var(--app-text)" }}>
                    Listing Images
                  </h3>
                  <label
                    className="inline-flex h-8 cursor-pointer items-center rounded-md border px-3 text-xs font-medium"
                    style={{ borderColor: "var(--app-border)", color: "var(--app-text)", background: "var(--app-bg)" }}
                  >
                    {uploading ? "Uploading..." : "Upload Files"}
                    <input type="file" accept="image/*" multiple className="hidden" disabled={uploading} onChange={onFilesSelected} />
                  </label>
                </div>
                {images.length === 0 ? (
                  <p className="text-xs" style={{ color: "var(--app-muted)" }}>
                    No images uploaded yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {images.map((url, index) => (
                      <div key={`${url}-${index}`} className="rounded-md border p-1" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
                        <img src={url} alt={`Listing ${index + 1}`} className="h-24 w-full rounded-sm object-cover" />
                        <div className="mt-1 flex justify-end">
                          <Button type="button" variant="outline" size="sm" onClick={() => removeImage(index)}>
                            Remove
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {createError ? (
                <p className="rounded-md border px-3 py-2 text-sm" style={{ borderColor: "var(--color-danger)", color: "var(--color-danger)", background: "var(--color-danger-muted)" }}>
                  {createError}
                </p>
              ) : null}

              {createSuccess ? (
                <p className="rounded-md border px-3 py-2 text-sm" style={{ borderColor: "var(--color-success)", color: "var(--color-success)", background: "var(--color-success-muted)" }}>
                  {createSuccess}
                </p>
              ) : null}

              <Button type="submit" size="sm" disabled={createLoading || uploading}>
                {createLoading ? "Creating..." : "Create Listing"}
              </Button>
            </form>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3 border-b px-5 py-4 md:grid-cols-4" style={{ borderColor: "var(--app-border)" }}>
          <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
            <p className="text-xs" style={{ color: "var(--app-muted)" }}>
              Total
            </p>
            <p className="text-lg font-semibold" style={{ color: "var(--app-text)" }}>
              {stats.total}
            </p>
          </div>
          <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
            <p className="text-xs" style={{ color: "var(--app-muted)" }}>
              Active
            </p>
            <p className="text-lg font-semibold" style={{ color: "var(--app-text)" }}>
              {stats.active}
            </p>
          </div>
          <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
            <p className="text-xs" style={{ color: "var(--app-muted)" }}>
              Pending
            </p>
            <p className="text-lg font-semibold" style={{ color: "var(--app-text)" }}>
              {stats.pending}
            </p>
          </div>
          <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
            <p className="text-xs" style={{ color: "var(--app-muted)" }}>
              Ended
            </p>
            <p className="text-lg font-semibold" style={{ color: "var(--app-text)" }}>
              {stats.ended}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-b px-5 py-4" style={{ borderColor: "var(--app-border)" }}>
          <div className="min-w-64 flex-1">
            <Input placeholder="Search your listings..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ListingStatusFilter)}
            className="h-8 rounded-md border px-3 text-sm outline-none"
            style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="pending_review">Pending Review</option>
            <option value="ended">Ended</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        {!user?.id ? (
          <p className="px-5 py-4 text-sm" style={{ color: "var(--app-muted)" }}>
            <Link href="/auth?next=/dashboard/seller" className="underline">
              Sign in
            </Link>{" "}
            to open seller dashboard.
          </p>
        ) : null}

        {user?.id && !canManageListings ? (
          <p className="px-5 py-4 text-sm" style={{ color: "var(--color-warning)" }}>
            Your current account is not a seller/admin. Register or sign in with a seller/admin account to manage listings.
          </p>
        ) : null}

        {error ? (
          <p className="px-5 py-4 text-sm" style={{ color: "var(--color-danger)" }}>
            {error}
          </p>
        ) : null}

        {loading ? (
          <p className="px-5 py-4 text-sm" style={{ color: "var(--app-muted)" }}>
            Loading listings...
          </p>
        ) : null}

        {!loading && user?.id && canManageListings ? (
          filtered.length === 0 ? (
            <p className="px-5 py-4 text-sm" style={{ color: "var(--app-muted)" }}>
              No listings found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead style={{ background: "var(--app-subtle)" }}>
                  {listingsTable.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id}>
                      {headerGroup.headers.map((header) => {
                        const canSort = header.column.getCanSort();
                        const sortState = header.column.getIsSorted();
                        return (
                          <th
                            key={header.id}
                            className="px-5 py-3 text-left font-medium"
                            style={{ color: "var(--app-text)", cursor: canSort ? "pointer" : "default" }}
                            onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                          >
                            <span className="inline-flex items-center gap-2">
                              {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                              {sortState ? <span>{sortState === "asc" ? "↑" : "↓"}</span> : null}
                            </span>
                          </th>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {listingsTable.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="border-t" style={{ borderColor: "var(--app-border)" }}>
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-5 py-3" style={{ color: "var(--app-text)" }}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
