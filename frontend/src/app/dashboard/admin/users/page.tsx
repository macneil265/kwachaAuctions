"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiRequestError, listAdminUsers, updateAdminUserRoles, type AdminUserItem } from "@/lib/api";
import { hasStoredSession } from "@/lib/auth-storage";
import { formatDate } from "@/lib/format";

type RoleFilter = "all" | "buyer" | "seller" | "admin";
type RolePreset = "buyer" | "seller" | "admin";

function toRoles(preset: RolePreset): Array<"buyer" | "seller" | "admin"> {
  if (preset === "admin") return ["buyer", "seller", "admin"];
  if (preset === "seller") return ["buyer", "seller"];
  return ["buyer"];
}

function detectPreset(roles: string[]): RolePreset {
  if (roles.includes("admin")) return "admin";
  if (roles.includes("seller")) return "seller";
  return "buyer";
}

export default function AdminUsersPage() {
  const [items, setItems] = useState<AdminUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, RolePreset>>({});

  async function load() {
    if (!hasStoredSession()) {
      setError("Sign in again to continue.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await listAdminUsers({
        accessToken: "",
        page: 1,
        limit: 50,
        role: roleFilter === "all" ? undefined : roleFilter,
        search: search.trim() || undefined,
      });
      setItems(data.items);
      setRoleDrafts(
        data.items.reduce<Record<string, RolePreset>>((acc, user) => {
          acc[user.id] = detectPreset(user.roles);
          return acc;
        }, {}),
      );
    } catch (err) {
      if (err instanceof ApiRequestError) setError(err.message);
      else setError("Failed to load users.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const total = useMemo(() => items.length, [items.length]);

  async function onApplyRole(userId: string) {
    if (!hasStoredSession()) return;
    const preset = roleDrafts[userId] ?? "buyer";
    setSavingId(userId);
    setError("");
    try {
      await updateAdminUserRoles({ id: userId, roles: toRoles(preset), accessToken: "" });
      await load();
    } catch (err) {
      if (err instanceof ApiRequestError) setError(err.message);
      else setError("Failed to update role.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
        <div className="flex flex-wrap gap-2">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-9 min-w-[220px] rounded-md border px-3 text-sm outline-none"
            style={{ borderColor: "var(--app-border)", background: "var(--app-surface)", color: "var(--app-text)" }}
            placeholder="Search name or email"
          />
          <select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as RoleFilter)}
            className="h-9 rounded-md border px-3 text-sm outline-none"
            style={{ borderColor: "var(--app-border)", background: "var(--app-surface)", color: "var(--app-text)" }}
          >
            <option value="all">All Roles</option>
            <option value="buyer">Buyer</option>
            <option value="seller">Seller</option>
            <option value="admin">Admin</option>
          </select>
          <Button size="sm" onClick={() => load()}>
            Apply
          </Button>
        </div>
        <p className="mt-2 font-ui text-xs" style={{ color: "var(--app-muted)" }}>
          Showing {total} users.
        </p>
      </div>

      {error ? (
        <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-danger)", background: "var(--color-danger-muted)", color: "var(--color-danger)" }}>
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="font-ui text-sm" style={{ color: "var(--app-muted)" }}>
          Loading users...
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((user) => (
            <article key={user.id} className="rounded-lg border p-4" style={{ borderColor: "var(--app-border)", background: "var(--app-bg)" }}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-semibold" style={{ color: "var(--app-text)" }}>
                    {user.name || "Unnamed User"}
                  </h2>
                  <p className="font-ui text-xs" style={{ color: "var(--app-muted)" }}>
                    {user.email}
                  </p>
                  <p className="font-ui mt-1 text-xs" style={{ color: "var(--app-muted)" }}>
                    Roles: {user.roles.join(", ")} | Providers: {user.authProviders.length ? user.authProviders.join(", ") : "none"} | Joined {formatDate(user.createdAt)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={roleDrafts[user.id] ?? detectPreset(user.roles)}
                    onChange={(event) => setRoleDrafts((current) => ({ ...current, [user.id]: event.target.value as RolePreset }))}
                    className="h-8 rounded-md border px-2 text-xs outline-none"
                    style={{ borderColor: "var(--app-border)", background: "var(--app-surface)", color: "var(--app-text)" }}
                  >
                    <option value="buyer">Buyer</option>
                    <option value="seller">Seller</option>
                    <option value="admin">Admin</option>
                  </select>
                  <Button size="sm" variant="outline" onClick={() => onApplyRole(user.id)} disabled={savingId === user.id}>
                    {savingId === user.id ? "Saving..." : "Save"}
                  </Button>
                </div>
              </div>
            </article>
          ))}
          {items.length === 0 ? (
            <p className="font-ui text-sm" style={{ color: "var(--app-muted)" }}>
              No users matched your filters.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
