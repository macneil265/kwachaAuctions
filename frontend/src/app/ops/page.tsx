import Link from "next/link";

const cards = [
  { title: "Live Activity", desc: "Active auctions, room sizes, bid velocity, and socket health.", href: "/ops/live" },
  { title: "Revenue & Escrow", desc: "Gross/Net, held vs released escrow, payout readiness, anomalies.", href: "/ops/revenue" },
  { title: "Disputes & Compliance", desc: "Chargebacks, KYC, ban list, fraud signals, and escalations.", href: "/ops/disputes" },
  { title: "Bulk Auctions", desc: "Create/update/close many auctions, import CSV, review queues.", href: "/ops/bulk" },
  { title: "Platform Config", desc: "Feature flags, rate limits, bidding rules, anti-sniping windows.", href: "/ops/config" },
];

export default function OpsHomePage() {
  return (
    <main className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <section className="rounded-xl bg-[#0b1220] p-6 shadow-lg ring-1 ring-white/5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <span className="rounded-full bg-emerald-600/20 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-200 ring-1 ring-emerald-500/30">
            Ops dashboard
          </span>
          <span className="text-sm text-white/70">Single-pane console for super admins</span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {cards.map((card) => (
            <Link
              key={card.title}
              href={card.href}
              className="group rounded-lg bg-[#111827] p-4 ring-1 ring-white/5 transition hover:-translate-y-0.5 hover:ring-emerald-500/50"
            >
              <h3 className="text-sm font-semibold text-white group-hover:text-emerald-200">{card.title}</h3>
              <p className="mt-2 text-sm text-white/70">{card.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      <aside className="space-y-4">
        <div className="rounded-xl bg-[#0b1220] p-4 shadow-lg ring-1 ring-white/5">
          <h3 className="text-sm font-semibold text-white">Live Posture</h3>
          <ul className="mt-3 space-y-2 text-sm text-white/70">
            <li className="flex items-center justify-between">
              <span>Sockets</span>
              <span className="rounded bg-emerald-700/30 px-2 py-0.5 text-emerald-200">Healthy</span>
            </li>
            <li className="flex items-center justify-between">
              <span>Auctions active</span>
              <span className="text-white font-semibold">—</span>
            </li>
            <li className="flex items-center justify-between">
              <span>Open disputes</span>
              <span className="text-white font-semibold">—</span>
            </li>
            <li className="flex items-center justify-between">
              <span>Escrow held</span>
              <span className="text-white font-semibold">—</span>
            </li>
          </ul>
        </div>
        <div className="rounded-xl bg-[#0b1220] p-4 shadow-lg ring-1 ring-white/5">
          <h3 className="text-sm font-semibold text-white">Quick Links</h3>
          <ul className="mt-3 space-y-2 text-sm text-emerald-200">
            <li>
              <Link href="/ops/live">Real-time activity</Link>
            </li>
            <li>
              <Link href="/ops/revenue">Revenue analytics</Link>
            </li>
            <li>
              <Link href="/ops/disputes">Disputes queue</Link>
            </li>
            <li>
              <Link href="/ops/bulk">Bulk auction management</Link>
            </li>
          </ul>
        </div>
      </aside>
    </main>
  );
}
