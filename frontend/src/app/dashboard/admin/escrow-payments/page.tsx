"use client";

import { useEffect, useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { ApiRequestError, getAdminFinanceOverview, type AdminFinanceOverview } from "@/lib/api";
import { hasStoredSession } from "@/lib/auth-storage";
import { formatCurrency, formatDate } from "@/lib/format";

export default function AdminEscrowPaymentsPage() {
  const [data, setData] = useState<AdminFinanceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sorting, setSorting] = useState<SortingState>([]);

  type RecentTransaction = AdminFinanceOverview["recentTransactions"][number];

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

  const columns = useMemo<ColumnDef<RecentTransaction>[]>(
    () => [
      {
        header: "Type",
        accessorKey: "type",
        cell: ({ row }) => row.original.type,
      },
      {
        header: "Status",
        accessorKey: "status",
        cell: ({ row }) => row.original.status ?? "-",
      },
      {
        header: "Gross",
        accessorKey: "grossAmount",
        cell: ({ row }) => formatCurrency(row.original.grossAmount),
      },
      {
        header: "Net",
        accessorKey: "netAmount",
        cell: ({ row }) => formatCurrency(row.original.netAmount),
      },
      {
        header: "Created",
        accessorKey: "createdAt",
        cell: ({ row }) => formatDate(row.original.createdAt),
      },
    ],
    [],
  );

  const table = useReactTable({
    data: data?.recentTransactions ?? [],
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="space-y-4">
      {error ? (
        <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-danger)", background: "var(--color-danger-muted)", color: "var(--color-danger)" }}>
          {error}
        </p>
      ) : null}

      {loading || !data ? (
        <div className="flex items-center gap-2 font-ui text-sm" style={{ color: "var(--app-muted)" }}>
          <span className="inline-spinner" />
          <span>Syncing escrow and payout overview</span>
        </div>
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
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id} style={{ color: "var(--app-muted)" }}>
                      {headerGroup.headers.map((header) => {
                        const canSort = header.column.getCanSort();
                        const sortState = header.column.getIsSorted();
                        return (
                          <th
                            key={header.id}
                            className="py-1 pr-3 font-medium"
                            onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                            style={{ cursor: canSort ? "pointer" : "default" }}
                          >
                            <span className="inline-flex items-center gap-2">
                              {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                              {sortState ? <span>{sortState === "asc" ? "↑" : "↓"}</span> : null}
                            </span>
                          </th>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="border-t" style={{ borderColor: "var(--app-border-subtle)" }}>
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="py-2 pr-3" style={{ color: "var(--app-text)" }}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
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
