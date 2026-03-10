"use client";

import { useEffect, useState } from "react";
import { ApiRequestError, getAdminFinanceOverview, type AdminFinanceOverview } from "@/lib/api";
import { hasStoredSession } from "@/lib/auth-storage";
import { formatCurrency, formatDate } from "@/lib/format";

export default function AdminEscrowPaymentsPage() {
  const [data, setData] = useState<AdminFinanceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      if (!hasStoredSession()) {
        setError("Sign in again to continue.");
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const overview = await getAdminFinanceOverview({ accessToken: "" });
        setData(overview);
      } catch (err) {
        if (err instanceof ApiRequestError) setError(err.message);
        else setError("Failed to load finance overview.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="space-y-4">
      {error ? (
        <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-danger)", background: "var(--color-danger-muted)", color: "var(--color-danger)" }}>
          {error}
        </p>
      ) : null}

      {loading || !data ? (
        <p className="font-ui text-sm" style={{ color: "var(--app-muted)" }}>
          Loading escrow/payment overview...
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard label="Pending Transactions" value={String(data.summary.pendingTransactions)} />
            <StatCard label="Completed Transactions" value={String(data.summary.completedTransactions)} />
            <StatCard label="Total Gross Value" value={formatCurrency(data.summary.totalGrossAmount)} />
            <StatCard label="Escrow Held" value={String(data.summary.escrowHeld)} />
            <StatCard label="Escrow Released" value={String(data.summary.escrowReleased)} />
            <StatCard label="Escrow Disputed" value={String(data.summary.escrowDisputed)} />
          </div>

          <section className="rounded-lg border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
            <h2 className="font-display text-base font-semibold" style={{ color: "var(--app-text)" }}>
              Recent Transactions
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr style={{ color: "var(--app-muted)" }}>
                    <th className="py-1 pr-3 font-medium">Type</th>
                    <th className="py-1 pr-3 font-medium">Status</th>
                    <th className="py-1 pr-3 font-medium">Gross</th>
                    <th className="py-1 pr-3 font-medium">Net</th>
                    <th className="py-1 pr-3 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentTransactions.map((tx) => (
                    <tr key={tx.id} className="border-t" style={{ borderColor: "var(--app-border-subtle)" }}>
                      <td className="py-2 pr-3" style={{ color: "var(--app-text)" }}>
                        {tx.type}
                      </td>
                      <td className="py-2 pr-3" style={{ color: "var(--app-muted)" }}>
                        {tx.status ?? "-"}
                      </td>
                      <td className="py-2 pr-3" style={{ color: "var(--app-text)" }}>
                        {formatCurrency(tx.grossAmount)}
                      </td>
                      <td className="py-2 pr-3" style={{ color: "var(--app-text)" }}>
                        {formatCurrency(tx.netAmount)}
                      </td>
                      <td className="py-2 pr-3" style={{ color: "var(--app-muted)" }}>
                        {formatDate(tx.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-lg border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
      <p className="font-ui text-xs" style={{ color: "var(--app-muted)" }}>
        {label}
      </p>
      <p className="font-display mt-1 text-lg font-semibold" style={{ color: "var(--app-text)" }}>
        {value}
      </p>
    </article>
  );
}
