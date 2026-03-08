import Link from "next/link";

export default function HomePage() {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="rounded-lg border p-8 sm:p-10" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
        <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl" style={{ color: "var(--app-text)" }}>
          A fast, professional auction platform for trusted buying and selling.
        </h1>
        <p className="mt-4 max-w-2xl text-base" style={{ color: "var(--app-muted)" }}>
          Browse active listings, place bids in real time, and complete transactions with secure platform workflows.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/auctions"
            className="inline-flex h-9 items-center rounded-md px-3 text-sm font-medium text-white transition-opacity hover:opacity-90"
            style={{ background: "var(--color-brand-primary)" }}
          >
            Browse Auctions
          </Link>
          <span className="rounded-md border px-4 py-2 text-sm" style={{ borderColor: "var(--app-border)", color: "var(--app-muted)" }}>
            Frontend Phase 2 in progress
          </span>
        </div>
      </div>
    </section>
  );
}
