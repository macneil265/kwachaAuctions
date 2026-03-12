"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminLoginUser, ApiRequestError } from "@/lib/api";
import { setAuthSession } from "@/lib/auth-storage";
import "../admin.css";

const DEFAULT_NEXT_PATH = "/admin/dashboard";

function normalizeNextPath(path: string | null): string {
  if (!path || !path.startsWith("/") || path.startsWith("//")) {
    return DEFAULT_NEXT_PATH;
  }

  if (path === "/" || path.startsWith("/admin/dashboard") || path === "/admin/login") {
    return path;
  }

  return DEFAULT_NEXT_PATH;
}

export default function AdminLoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = useMemo(() => normalizeNextPath(searchParams.get("next")), [searchParams]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    document.title = "Admin Login | Kwacha Auctions";
    document.body.classList.add("admin-auth-page");
    return () => {
      document.body.classList.remove("admin-auth-page");
    };
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload = await adminLoginUser({ email: email.trim(), password });
      setAuthSession({
        user: {
          id: payload.user.id,
          email: payload.user.email,
          name: payload.user.name,
          roles: payload.user.roles,
          authProviders: payload.user.authProviders,
        },
      });
      toast.success("Welcome back, admin.");
      router.replace(nextPath || DEFAULT_NEXT_PATH);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message);
        toast.error(err.message);
      } else {
        setError("Unable to sign in right now. Try again.");
        toast.error("Unable to sign in right now.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="admin-auth-shell">
      <div className="admin-login-card">
        <h1>Admin Login</h1>
        <p className="subtitle">Secure access to your dashboard</p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="email" className="field-label">
              Work email
            </label>
            <Input
              id="email"
              type="email"
              inputMode="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoComplete="email"
              placeholder="admin@kwacha.local"
              className="h-11 border-[var(--app-border)] bg-[var(--app-bg)]"
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="password" className="field-label">
              Password
            </label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              autoComplete="current-password"
              placeholder="••••••••"
              className="h-11 border-[var(--app-border)] bg-[var(--app-bg)]"
            />
          </div>

          {error ? <p className="text-sm text-[var(--color-danger)]">{error}</p> : null}

          <Button
            type="submit"
            disabled={loading}
            className="h-11 w-full border border-[var(--color-gold-primary)] bg-[var(--color-gold-primary)] text-[var(--text-inverted)] hover:bg-[var(--color-gold-accent)]"
          >
            {loading ? "Signing in…" : "Sign in"}
          </Button>

          <p className="footer-note">Kwacha Auctions © {new Date().getFullYear()}</p>
        </form>
      </div>
    </div>
  );
}
