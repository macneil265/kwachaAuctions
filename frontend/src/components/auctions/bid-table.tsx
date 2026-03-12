"use client";

import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import type { Bid } from "@/types/auction";
import { formatCurrency, formatDate } from "@/lib/format";

interface BidTableProps {
  bids: Bid[];
}

export function BidTable({ bids }: BidTableProps) {
  const [sorting, setSorting] = useState<SortingState>([]);

  if (bids.length === 0) {
    return (
      <p className="rounded-lg border p-4 text-sm" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)", color: "var(--app-muted)" }}>
        No bids yet.
      </p>
    );
  }

  const columns = useMemo<ColumnDef<Bid>[]>(
    () => [
      {
        header: "Amount",
        accessorKey: "amount",
        cell: ({ row }) => formatCurrency(row.original.amount),
      },
      {
        header: "Bidder",
        accessorKey: "bidderAlias",
        cell: ({ row }) => row.original.bidderAlias,
      },
      {
        header: "Type",
        accessorKey: "isProxyBid",
        cell: ({ row }) => (row.original.isProxyBid ? "Proxy" : "Manual"),
      },
      {
        header: "Placed",
        accessorKey: "placedAt",
        cell: ({ row }) => formatDate(row.original.placedAt),
      },
    ],
    [],
  );

  const table = useReactTable({
    data: bids,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="overflow-hidden rounded-lg border" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
      <table className="min-w-full text-sm">
        <thead style={{ background: "var(--color-surface-muted)", color: "var(--app-muted)" }} className="text-left">
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const canSort = header.column.getCanSort();
                const sortState = header.column.getIsSorted();
                return (
                  <th
                    key={header.id}
                    className="px-4 py-3 font-medium"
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
            <tr key={row.id} className="border-t" style={{ borderColor: "var(--app-border)" }}>
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="px-4 py-3" style={{ color: "var(--app-text)" }}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
