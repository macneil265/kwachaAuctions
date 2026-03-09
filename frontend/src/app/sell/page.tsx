"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiRequestError, createAuction, type CreateAuctionInput, uploadListingImages } from "@/lib/api";
import { getAccessToken, getStoredUser } from "@/lib/auth-storage";

const CATEGORY_OPTIONS: Array<{ value: CreateAuctionInput["category"]; label: string }> = [
  { value: "general", label: "General" },
  { value: "vehicles", label: "Vehicles" },
  { value: "physical_goods", label: "Physical Goods" },
  { value: "digital_assets", label: "Digital Assets" },
  { value: "real_estate", label: "Real Estate" },
  { value: "art_collectibles", label: "Art & Collectibles" },
];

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

export default function SellPage() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<CreateAuctionInput["category"]>("general");
  const [startingPrice, setStartingPrice] = useState("");
  const [reservePrice, setReservePrice] = useState("");
  const [buyItNowPrice, setBuyItNowPrice] = useState("");
  const [minBidIncrement, setMinBidIncrement] = useState("5000");
  const [endTime, setEndTime] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const user = useMemo(() => getStoredUser(), []);
  const roles = user?.roles ?? [];
  const isSellerOrAdmin = roles.includes("seller") || roles.includes("admin");

  async function onFilesSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in first to upload listing images.");
      return;
    }

    const selected = event.target.files ? Array.from(event.target.files) : [];
    if (!selected.length) return;

    setError("");
    setUploading(true);
    try {
      const urls = await uploadListingImages({ files: selected, accessToken });
      setImages((prev) => [...prev, ...urls]);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message);
      } else {
        setError("Image upload failed.");
      }
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in first to create a listing.");
      return;
    }

    if (!isSellerOrAdmin) {
      setError("Your account role cannot create listings. Use a seller/admin account.");
      return;
    }

    const parsedStart = toPositiveInt(startingPrice);
    if (!parsedStart) {
      setError("Starting price must be a positive number.");
      return;
    }

    const isoEndTime = toIsoFromLocal(endTime);
    if (!isoEndTime) {
      setError("Select a valid end date and time.");
      return;
    }

    if (images.length === 0) {
      setError("Upload at least one image.");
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

    setLoading(true);
    try {
      const auction = await createAuction({ input, accessToken });
      setSuccess(`Listing created. Auction ID: ${auction.id}`);
      setTitle("");
      setDescription("");
      setCategory("general");
      setStartingPrice("");
      setReservePrice("");
      setBuyItNowPrice("");
      setMinBidIncrement("5000");
      setEndTime("");
      setImages([]);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message);
      } else {
        setError("Unable to create listing right now.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-lg border p-6" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
        <h1 className="text-2xl font-semibold" style={{ color: "var(--app-text)" }}>
          Create Listing
        </h1>
        <p className="mt-1 text-sm" style={{ color: "var(--app-muted)" }}>
          Upload listing photos from your device, then publish the listing.
        </p>

        {!getAccessToken() ? (
          <p className="mt-4 rounded-md border px-3 py-2 text-sm" style={{ borderColor: "var(--color-warning)", color: "var(--color-warning)", background: "var(--color-warning-muted)" }}>
            You are not signed in.{" "}
            <Link href="/auth?next=/sell" className="underline">
              Sign in
            </Link>{" "}
            first.
          </p>
        ) : null}

        <form className="mt-5 space-y-4" onSubmit={onSubmit}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Title
              </label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Toyota Axio 2010" required />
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
              <Input inputMode="numeric" value={startingPrice} onChange={(e) => setStartingPrice(e.target.value)} placeholder="4500000" required />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Minimum Increment
              </label>
              <Input inputMode="numeric" value={minBidIncrement} onChange={(e) => setMinBidIncrement(e.target.value)} placeholder="5000" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Reserve Price (optional)
              </label>
              <Input inputMode="numeric" value={reservePrice} onChange={(e) => setReservePrice(e.target.value)} placeholder="5000000" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Buy It Now Price (optional)
              </label>
              <Input inputMode="numeric" value={buyItNowPrice} onChange={(e) => setBuyItNowPrice(e.target.value)} placeholder="6200000" />
            </div>
          </div>

          <div className="rounded-md border p-3" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Listing Images
              </h2>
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

          {error ? (
            <p className="rounded-md border px-3 py-2 text-sm" style={{ borderColor: "var(--color-danger)", color: "var(--color-danger)", background: "var(--color-danger-muted)" }}>
              {error}
            </p>
          ) : null}
          {success ? (
            <p className="rounded-md border px-3 py-2 text-sm" style={{ borderColor: "var(--color-success)", color: "var(--color-success)", background: "var(--color-success-muted)" }}>
              {success}
            </p>
          ) : null}

          <Button type="submit" disabled={loading || uploading}>
            {loading ? "Creating..." : "Create Listing"}
          </Button>
        </form>
      </div>
    </section>
  );
}
