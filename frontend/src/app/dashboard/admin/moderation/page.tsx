"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiRequestError, approvePendingAuction, listPendingAdminAuctions, rejectPendingAuction, type AdminPendingAuction } from "@/lib/api";
import { hasStoredSession } from "@/lib/auth-storage";
import { formatDate } from "@/lib/format";

export default function AdminModerationPage() {
  const [items, setItems] = useState<AdminPendingAuction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionId, setActionId] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});

  async function load() {
    if (!hasStoredSession()) {
      setError("Sign in again to continue.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await listPendingAdminAuctions({ accessToken: "" });
      setItems(data);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message);
      } else {
        setError("Failed to load moderation queue.");
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const pendingCount = useMemo(() => items.length, [items.length]);

  async function onApprove(id: string) {
    if (!hasStoredSession()) return;
    setActionId(id);
    setError("");
    try {
      await approvePendingAuction({ id, accessToken: "" });
      await load();
    } catch (err) {
      if (err instanceof ApiRequestError) setError(err.message);
      else setError("Failed to approve listing.");
    } finally {
      setActionId(null);
    }
  }

  async function onReject(id: string) {
    if (!hasStoredSession()) return;
    const reason = (reasons[id] ?? "").trim();
    if (reason.length < 5) {
      setError("Rejection reason must be at least 5 characters.");
      return;
    }
    setActionId(id);
    setError("");
    try {
      await rejectPendingAuction({ id, reason, accessToken: "" });
      await load();
    } catch (err) {
      if (err instanceof ApiRequestError) setError(err.message);
      else setError("Failed to reject listing.");
    } finally {
      setActionId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border px-4 py-3" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
        <p className="font-display text-base font-semibold" style={{ color: "var(--app-text)" }}>
          Pending Listings: {pendingCount}
        </p>
        <p className="font-ui text-sm" style={{ color: "var(--app-muted)" }}>
          Review queue for listing approvals and policy rejections.
        </p>
      </div>

      {error ? (
        <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-danger)", background: "var(--color-danger-muted)", color: "var(--color-danger)" }}>
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="font-ui text-sm" style={{ color: "var(--app-muted)" }}>
          Loading moderation queue...
        </p>
      ) : items.length === 0 ? (
        <p className="font-ui text-sm" style={{ color: "var(--app-muted)" }}>
          No pending listings at the moment.
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <article key={item.id} className="rounded-lg border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
              <h2 className="font-display text-base font-semibold" style={{ color: "var(--app-text)" }}>
                {item.title}
              </h2>
              <p className="font-ui mt-1 text-xs" style={{ color: "var(--app-muted)" }}>
                Seller: {item.seller?.email ?? item.sellerId} | Submitted: {formatDate(item.createdAt)}
              </p>

              <label className="mt-3 block text-xs font-medium" style={{ color: "var(--app-text)" }}>
                Rejection reason
              </label>
              <textarea
                value={reasons[item.id] ?? ""}
                onChange={(event) => setReasons((current) => ({ ...current, [item.id]: event.target.value }))}
                className="mt-1 h-20 w-full rounded-md border px-3 py-2 text-sm outline-none"
                style={{ borderColor: "var(--app-border)", background: "var(--app-surface)", color: "var(--app-text)" }}
                placeholder="Reason shown to seller if rejected"
              />

              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => onApprove(item.id)} disabled={actionId === item.id}>
                  {actionId === item.id ? "Working..." : "Approve"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => onReject(item.id)} disabled={actionId === item.id}>
                  {actionId === item.id ? "Working..." : "Reject"}
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
