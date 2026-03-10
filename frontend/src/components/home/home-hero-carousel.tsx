"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, ShieldCheck, Wallet, BadgeCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { formatCurrency } from "@/lib/format";
import { useLiveAuctions } from "@/hooks/use-live-auctions";
import type { Auction } from "@/types/auction";

interface HomeHeroCarouselProps {
  items: Auction[];
}

export function HomeHeroCarousel({ items }: HomeHeroCarouselProps) {
  const liveItems = useLiveAuctions(items);
  const slides = useMemo(() => liveItems.slice(0, 5), [liveItems]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (slides.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  if (!slides.length) {
    return (
      <section className="border-y px-6 py-10" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
        <h1 className="text-2xl font-semibold" style={{ color: "var(--app-text)" }}>
          Live auctions will appear here.
        </h1>
      </section>
    );
  }

  const active = slides[index];

  function previous() {
    setIndex((current) => (current - 1 + slides.length) % slides.length);
  }

  function next() {
    setIndex((current) => (current + 1) % slides.length);
  }

  return (
    <section className="relative border-y" style={{ borderColor: "var(--app-border)" }}>
      <AnimatePresence mode="wait">
        <motion.img
          key={active.id}
          src="/auction.png"
          alt={active.title}
          className="h-[62vh] min-h-[500px] w-full object-cover"
          style={{ objectPosition: "center" }}
          initial={{ opacity: 0.82 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0.86 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
        />
      </AnimatePresence>

      <div className="hero-overlay-main absolute inset-0" />
      <div className="hero-overlay-depth absolute inset-0" />
      <div className="hero-overlay-tone absolute inset-0" />

      <div className="absolute inset-x-0 top-0 w-full px-8 pt-10 sm:px-12 lg:px-16 xl:px-20">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <div className="pr-8 lg:pr-14 xl:pr-20">
            <div className="mb-3 flex items-center gap-2">
              <span
                className="font-display rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide"
                style={{ background: "var(--color-gold-primary)", color: "#1f2937" }}
              >
                Live Auction
              </span>
              <span className="font-ui rounded-full bg-white/92 px-2.5 py-1 text-[11px] font-semibold text-slate-900 dark:bg-white/85 dark:text-slate-900">
                {active.category.replaceAll("_", " ")}
              </span>
            </div>
            <h1 className="font-display max-w-3xl text-4xl font-extrabold leading-tight tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] sm:text-5xl">
              {active.title}
            </h1>
            <p className="font-ui mt-3 max-w-3xl text-xl leading-relaxed font-medium text-white drop-shadow-[0_1px_10px_rgba(0,0,0,0.9)]">{active.description}</p>
            <div className="mt-5 w-full max-w-md rounded-xl border border-white/45 bg-slate-950/52 px-4 py-3 backdrop-blur-[2px] dark:bg-black/66">
              <div className="flex items-baseline justify-between gap-2 border-b pb-2" style={{ borderColor: "rgba(255,255,255,0.2)" }}>
                <span className="font-ui text-xs uppercase tracking-wide text-white/75">Current Bid</span>
                <span className="font-display text-2xl font-bold text-emerald-300">
                  {formatCurrency(active.currentPrice)}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="font-ui text-xs uppercase tracking-wide text-white/70">Starting Bid</span>
                <span className="font-ui text-base font-semibold text-white/95">{formatCurrency(active.startingPrice)}</span>
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              <Link
                href={`/auctions/${active.id}`}
                className="font-display inline-flex h-10 items-center rounded-md bg-white px-4 text-sm font-semibold shadow-sm"
                style={{ color: "#111827" }}
              >
                View Auction
              </Link>
              <Link
                href="/auctions"
                className="font-display inline-flex h-10 items-center rounded-md border px-4 text-sm font-semibold"
                style={{ borderColor: "rgba(255,255,255,0.68)", background: "rgba(0,0,0,0.24)", color: "#ffffff" }}
              >
                Browse All
              </Link>
            </div>
          </div>

          <aside className="hidden rounded-xl border border-white/45 bg-slate-950/68 p-4 text-white backdrop-blur-[6px] dark:bg-black/74 lg:block">
            <h2 className="font-display text-base font-semibold tracking-wide text-white">Bidder Confidence</h2>
            <p className="font-ui mt-2 text-base leading-relaxed text-white">
              Escrow holds winning funds until delivery is confirmed. Sellers are verified, and every bid is timestamped for a fair, auditable trail.
            </p>
            <div className="font-ui mt-3 space-y-2 text-sm text-white">
              <div className="flex items-center gap-2">
                <ShieldCheck size={15} />
                <span>Escrow-protected settlement</span>
              </div>
              <div className="flex items-center gap-2">
                <Wallet size={15} />
                <span>Controlled release after confirmation</span>
              </div>
              <div className="flex items-center gap-2">
                <BadgeCheck size={15} />
                <span>Identity checks and moderation review</span>
              </div>
            </div>
          </aside>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 w-full px-8 pb-5 sm:px-12 lg:px-16 xl:px-20">
        <div className="rounded-lg border border-white/40 bg-black/58 px-4 py-3 text-white dark:bg-black/66">
          <div className="font-display flex flex-wrap items-center gap-2 text-sm font-semibold tracking-wide">
            <span>1. Register</span>
            <span className="text-white/70">|</span>
            <span>2. Find</span>
            <span className="text-white/70">|</span>
            <span>3. Bid</span>
          </div>
        </div>
      </div>

      {slides.length > 1 ? (
        <>
          <button
            type="button"
            className="absolute left-3 top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border text-white"
            style={{ borderColor: "rgba(255,255,255,0.5)", background: "rgba(0,0,0,0.48)" }}
            onClick={previous}
            aria-label="Previous slide"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="absolute right-3 top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border text-white"
            style={{ borderColor: "rgba(255,255,255,0.5)", background: "rgba(0,0,0,0.48)" }}
            onClick={next}
            aria-label="Next slide"
          >
            <ChevronRight size={18} />
          </button>
        </>
      ) : null}
    </section>
  );
}
