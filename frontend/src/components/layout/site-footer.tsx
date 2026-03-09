import Image from "next/image";

export function SiteFooter() {
  return (
    <footer className="border-t" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 text-sm sm:px-6 lg:px-8" style={{ color: "var(--app-muted)" }}>
        <div className="flex items-center gap-2">
          <Image
            src="/logo/kwachaauctions-icon-transparent@2x.png"
            alt="KwachaAuctions icon"
            width={28}
            height={28}
            className="h-6 w-6"
          />
          <span>KwachaAuctions</span>
        </div>
        <p>Bid. Win. Deliver.</p>
      </div>
    </footer>
  );
}
