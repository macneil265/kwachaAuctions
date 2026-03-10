import Image from "next/image";

export function SiteFooter() {
  return (
    <footer className="border-t" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
      <div className="flex h-16 w-full items-center justify-between px-4 text-sm sm:px-6 lg:px-8">
        <div className="flex items-center gap-2">
          <Image
            src="/logo/kwachaauctions-icon-transparent@2x.png"
            alt="KwachaAuctions icon"
            width={28}
            height={28}
            className="h-6 w-6"
          />
          <span style={{ color: "var(--app-muted)" }}>KwachaAuctions</span>
        </div>
        <p className="font-display text-xs font-semibold tracking-[0.04em]" style={{ color: "var(--app-text)" }}>
          Bid. Win. Deliver.
        </p>
      </div>
    </footer>
  );
}
