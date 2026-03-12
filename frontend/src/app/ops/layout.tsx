import type { ReactNode } from "react";

export default function OpsLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#0f172a] text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-6">
          <header className="flex items-center justify-between rounded-xl bg-[#111827] px-5 py-4 shadow-lg ring-1 ring-white/5">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-white/60">KwachaAuctions</p>
              <h1 className="text-lg font-semibold text-white">Operations Console</h1>
            </div>
            <div className="flex items-center gap-3 text-sm text-white/70">
              <span className="rounded-md bg-emerald-600/20 px-3 py-1 text-emerald-300 ring-1 ring-emerald-500/40">Super Admin</span>
              <span className="rounded-md bg-white/10 px-3 py-1 ring-1 ring-white/20">Live</span>
            </div>
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
