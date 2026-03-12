"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiRequestError, createAuction, type CreateAuctionInput, uploadListingImages } from "@/lib/api";
import { getStoredUser, hasStoredSession } from "@/lib/auth-storage";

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

const sellSchema = z.object({
  title: z.string().trim().min(4, "Title must be at least 4 characters."),
  description: z.string().trim().min(20, "Description must be at least 20 characters."),
  category: z.custom<CreateAuctionInput["category"]>(),
  startingPrice: z.string().trim().min(1, "Starting price is required."),
  reservePrice: z.string().trim().optional(),
  buyItNowPrice: z.string().trim().optional(),
  minBidIncrement: z.string().trim().optional(),
  endTime: z.string().trim().min(1, "End time is required."),
});

type SellFormValues = z.infer<typeof sellSchema>;

export default function SellPage() {
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SellFormValues>({
    resolver: zodResolver(sellSchema),
    defaultValues: {
      category: "general",
      minBidIncrement: "5000",
    },
  });

  const user = useMemo(() => getStoredUser(), []);
  const roles = user?.roles ?? [];
  const isSellerOrAdmin = roles.includes("seller") || roles.includes("admin");

  async function onFilesSelected(event: React.ChangeEvent<HTMLInputElement>) {
    if (!hasStoredSession()) {
      setError("Sign in first to upload listing images.");
      return;
    }

    const selected = event.target.files ? Array.from(event.target.files) : [];
    if (!selected.length) return;

    setError("");
    setUploading(true);
    try {
      const urls = await uploadListingImages({ files: selected, accessToken: "" });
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

  async function onSubmit(values: SellFormValues) {
    setError("");
    setSuccess("");

    if (!hasStoredSession()) {
      setError("Sign in first to create a listing.");
      return;
    }

    if (!isSellerOrAdmin) {
      setError("Your account role cannot create listings. Use a seller/admin account.");
      return;
    }

    const parsedStart = toPositiveInt(values.startingPrice);
    if (!parsedStart) {
      setError("Starting price must be a positive number.");
      return;
    }

    const isoEndTime = toIsoFromLocal(values.endTime);
    if (!isoEndTime) {
      setError("Select a valid end date and time.");
      return;
    }

    if (images.length === 0) {
      setError("Upload at least one image.");
      return;
    }

    const input: CreateAuctionInput = {
      title: values.title.trim(),
      description: values.description.trim(),
      category: values.category as CreateAuctionInput["category"],
      images,
      startingPrice: parsedStart,
      endTime: isoEndTime,
      reservePrice: toPositiveInt(values.reservePrice ?? ""),
      buyItNowPrice: toPositiveInt(values.buyItNowPrice ?? ""),
      minBidIncrement: toPositiveInt(values.minBidIncrement ?? ""),
    };

    setLoading(true);
    try {
      const auction = await createAuction({ input, accessToken: "" });
      setSuccess(`Listing created. Auction ID: ${auction.id}`);
      reset({
        title: "",
        description: "",
        category: "general",
        startingPrice: "",
        reservePrice: "",
        buyItNowPrice: "",
        minBidIncrement: "5000",
        endTime: "",
      });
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

        {!hasStoredSession() ? (
          <p className="mt-4 rounded-md border px-3 py-2 text-sm" style={{ borderColor: "var(--color-warning)", color: "var(--color-warning)", background: "var(--color-warning-muted)" }}>
            You are not signed in.{" "}
            <Link href="/auth?next=/sell" className="underline">
              Sign in
            </Link>{" "}
            first.
          </p>
        ) : null}

        <form className="mt-5 space-y-4" onSubmit={handleSubmit(onSubmit)}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Title
              </label>
              <Input {...register("title")} placeholder="Toyota Axio 2010" />
              {errors.title ? (
                <p className="mt-1 text-xs" style={{ color: "var(--color-danger)" }}>
                  {errors.title.message}
                </p>
              ) : null}
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Description
              </label>
              <textarea
                {...register("description")}
                className="min-h-28 w-full rounded-md border px-3 py-2 text-sm outline-none"
                style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
              />
              {errors.description ? (
                <p className="mt-1 text-xs" style={{ color: "var(--color-danger)" }}>
                  {errors.description.message}
                </p>
              ) : null}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Category
              </label>
              <select
                {...register("category")}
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
              <Input type="datetime-local" {...register("endTime")} />
              {errors.endTime ? (
                <p className="mt-1 text-xs" style={{ color: "var(--color-danger)" }}>
                  {errors.endTime.message}
                </p>
              ) : null}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Starting Price
              </label>
              <Input inputMode="numeric" {...register("startingPrice")} placeholder="4500000" />
              {errors.startingPrice ? (
                <p className="mt-1 text-xs" style={{ color: "var(--color-danger)" }}>
                  {errors.startingPrice.message}
                </p>
              ) : null}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Minimum Increment
              </label>
              <Input inputMode="numeric" {...register("minBidIncrement")} placeholder="5000" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Reserve Price (optional)
              </label>
              <Input inputMode="numeric" {...register("reservePrice")} placeholder="5000000" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium" style={{ color: "var(--app-text)" }}>
                Buy It Now Price (optional)
              </label>
              <Input inputMode="numeric" {...register("buyItNowPrice")} placeholder="6200000" />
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
