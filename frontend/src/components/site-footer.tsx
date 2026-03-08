export function SiteFooter() {
  return (
    <footer className="border-t" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 text-sm sm:px-6 lg:px-8" style={{ color: "var(--app-muted)" }}>
        <p>KwachaAuctions</p>
        <p>Bid. Win. Deliver.</p>
      </div>
    </footer>
  );
}
