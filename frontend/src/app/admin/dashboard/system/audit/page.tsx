"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { formatDate } from "@/lib/format";
import { fetchAdminAuditEvents, type AdminAuditEvent } from "@/lib/api-admin-audit";
import { AdminTable } from "@/components/admin/admin-table";

export default function AdminAuditPage() {
  const [events, setEvents] = useState<AdminAuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const columns = useMemo<ColumnDef<AdminAuditEvent>[]>(
    () => [
      {
        header: "Time",
        accessorKey: "createdAt",
        cell: ({ getValue }) => formatDate(getValue() as string | null),
      },
      {
        header: "Actor",
        accessorKey: "actor",
        cell: ({ getValue }) => (getValue() as string | undefined) ?? "—",
      },
      {
        header: "Type",
        accessorKey: "type",
        cell: ({ getValue }) => (getValue() as string | undefined) ?? "admin",
      },
      {
        header: "Action",
        accessorKey: "message",
        cell: ({ getValue }) => (getValue() as string | undefined) ?? "—",
      },
    ],
    [],
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchAdminAuditEvents();
        if (!cancelled) setEvents(data);
      } catch (err) {
        if (!cancelled) setError("Audit log unavailable.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="admin-section">
      <div className="admin-card" style={{ gap: 8 }}>
        <div className="admin-header-left" style={{ gap: 2 }}>
          <div className="admin-page-kicker">Audit Log</div>
          <div className="admin-page-title">Recent admin actions</div>
          {error ? (
            <div className="admin-feed-meta flex items-center gap-2">
              <AlertTriangle size={14} /> {error}
            </div>
          ) : null}
        </div>
      </div>

      <motion.div className="admin-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
        <AdminTable
          data={events}
          columns={columns}
          emptyMessage={loading ? "Loading audit events…" : "No audit events yet."}
        />
      </motion.div>
    </div>
  );
}
