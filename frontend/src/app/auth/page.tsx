"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clearAuthSession, getAccessToken, setAuthSession } from "@/lib/auth-storage";
import { ApiRequestError, createFacebookSignInIntent, createGoogleSignInIntent, createProviderLinkIntent, exchangeOAuthCode, listAuthProviders, loginUser, type OAuthProvider, registerUser } from "@/lib/api";

type AuthMode = "login" | "register";
type Role = "buyer" | "seller";

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("buyer");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState<OAuthProvider | null>(null);
  const [enabledProviders, setEnabledProviders] = useState<OAuthProvider[]>([]);
  const [socialMessage, setSocialMessage] = useState("");
  const [nextPath, setNextPath] = useState("/auctions");
  const [oauthCode, setOauthCode] = useState<string | null>(null);
  const [oauthStatus, setOauthStatus] = useState<string | null>(null);
  const oauthExchangeStarted = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const value = params.get("next");
    const modeParam = params.get("mode");
    const oauth = params.get("oauth");
    const oauthStatusParam = params.get("status");
    const oauthReason = params.get("reason");
    const oauthCodeParam = params.get("code");
    setNextPath(value || "/auctions");
    setOauthStatus(oauthStatusParam);
    setOauthCode(oauthCodeParam);
    if (modeParam === "register") {
      setMode("register");
    }
    if (oauthStatusParam === "linked" && (oauth === "google" || oauth === "facebook")) {
      setSocialMessage(`${oauth[0].toUpperCase()}${oauth.slice(1)} account linked successfully.`);
    }
    if (oauthStatusParam === "error" && (oauth === "google" || oauth === "facebook")) {
      setSocialMessage(`${oauth[0].toUpperCase()}${oauth.slice(1)} flow failed${oauthReason ? ` (${oauthReason})` : ""}.`);
    }

    // OAuth code is one-time-use. Remove callback params from URL immediately
    // so refresh/re-render does not attempt exchange again with the same code.
      if (oauthStatusParam === "signed_in" && oauthCodeParam) {
      params.delete("oauth");
      params.delete("status");
      params.delete("code");
      params.delete("reason");
      const nextQuery = params.toString();
      const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}`;
      window.history.replaceState({}, "", nextUrl);
    }
  }, []);

  useEffect(() => {
    async function loadProviders() {
      try {
        const providers = await listAuthProviders();
        setEnabledProviders(providers.filter((provider) => provider.enabled).map((provider) => provider.provider));
      } catch {
        setEnabledProviders([]);
      }
    }
    loadProviders();
  }, []);

  useEffect(() => {
    async function completeOAuthSignIn() {
      if (oauthStatus !== "signed_in" || !oauthCode) return;
      if (oauthExchangeStarted.current) return;
      if (typeof window !== "undefined") {
        const key = `oauth-exchange-consumed:${oauthCode}`;
        if (window.sessionStorage.getItem(key) === "1") return;
        window.sessionStorage.setItem(key, "1");
      }
      oauthExchangeStarted.current = true;
      setLoading(true);
      setError("");
      try {
        const payload = await exchangeOAuthCode({ code: oauthCode });
        setAuthSession({
          accessToken: payload.accessToken,
          refreshToken: payload.refreshToken,
          user: {
            id: payload.user.id,
            email: payload.user.email,
            name: payload.user.name,
            roles: payload.user.roles,
            authProviders: payload.user.authProviders,
          },
        });
        const target = nextPath || "/auctions";
        router.replace(target);
        router.refresh();
      } catch (err) {
        if (err instanceof ApiRequestError) {
          setError(err.message);
        } else {
          setError("Unable to complete social sign-in.");
        }
      } finally {
        setLoading(false);
      }
    }
    completeOAuthSignIn();
  }, [nextPath, oauthCode, oauthStatus, router]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload =
        mode === "login"
          ? await loginUser({ email: email.trim(), password })
          : await registerUser({ name: name.trim(), email: email.trim(), password, role });

      setAuthSession({
        accessToken: payload.accessToken,
        refreshToken: payload.refreshToken,
        user: {
          id: payload.user.id,
          email: payload.user.email,
          name: payload.user.name,
          roles: payload.user.roles,
        },
      });

      router.push(nextPath);
      router.refresh();
    } catch (err) {
      clearAuthSession();
      if (err instanceof ApiRequestError) {
        setError(err.message);
      } else {
        setError("Unable to authenticate. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function onGoogleClick() {
    const accessToken = getAccessToken();

    setError("");
    setSocialMessage("");
    setSocialLoading("google");
    try {
      const data = accessToken
        ? await createProviderLinkIntent({ provider: "google", accessToken })
        : await createGoogleSignInIntent({ returnTo: nextPath || "/auctions" });
      if (!data.authorizationUrl) {
        setError("Google OAuth authorization URL was not returned.");
        return;
      }
      window.location.href = data.authorizationUrl;
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message);
      } else {
        setError("Unable to start Google OAuth flow.");
      }
      setSocialLoading(null);
    }
  }

  async function onFacebookClick() {
    const accessToken = getAccessToken();

    setError("");
    setSocialMessage("");
    setSocialLoading("facebook");
    try {
      const data = accessToken
        ? await createProviderLinkIntent({ provider: "facebook", accessToken })
        : await createFacebookSignInIntent({ returnTo: nextPath || "/auctions" });
      if (!data.authorizationUrl) {
        setError("Facebook OAuth authorization URL was not returned.");
        return;
      }
      window.location.href = data.authorizationUrl;
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message);
      } else {
        setError("Unable to start Facebook OAuth flow.");
      }
      setSocialLoading(null);
    }
  }

  return (
    <section className="mx-auto w-full max-w-md px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-lg border p-6" style={{ borderColor: "var(--app-border)", background: "var(--app-surface)" }}>
        <h1 className="text-xl font-semibold" style={{ color: "var(--app-text)" }}>
          {mode === "login" ? "Sign In" : "Create Account"}
        </h1>
        <p className="mt-1 text-sm" style={{ color: "var(--app-muted)" }}>
          {mode === "login" ? "Access live bidding and account actions." : "Register to start buying or selling."}
        </p>

        <div className="mt-4 flex gap-2">
          <Button variant={mode === "login" ? "default" : "outline"} onClick={() => setMode("login")} className="flex-1">
            Sign In
          </Button>
          <Button variant={mode === "register" ? "default" : "outline"} onClick={() => setMode("register")} className="flex-1">
            Register
          </Button>
        </div>

        <form className="mt-4 space-y-3" onSubmit={onSubmit}>
          {mode === "register" ? (
            <div>
              <label htmlFor="name" className="mb-1 block text-sm" style={{ color: "var(--app-text)" }}>
                Full Name
              </label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
          ) : null}

          <div>
            <label htmlFor="email" className="mb-1 block text-sm" style={{ color: "var(--app-text)" }}>
              Email
            </label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>

          <div>
            <label htmlFor="password" className="mb-1 block text-sm" style={{ color: "var(--app-text)" }}>
              Password
            </label>
            <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>

          {mode === "register" ? (
            <div>
              <label htmlFor="role" className="mb-1 block text-sm" style={{ color: "var(--app-text)" }}>
                Role
              </label>
              <select
                id="role"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="h-9 w-full rounded-md border px-3 text-sm outline-none"
                style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
              >
                <option value="buyer">Buyer</option>
                <option value="seller">Seller</option>
              </select>
            </div>
          ) : null}

          {error ? (
            <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-danger)", background: "var(--color-danger-muted)", color: "var(--color-danger)" }}>
              {error}
            </p>
          ) : null}

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Please wait..." : mode === "login" ? "Sign In" : "Create Account"}
          </Button>
        </form>

        <div className="mt-4 rounded-md border p-3" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
          <p className="mb-2 text-xs font-medium" style={{ color: "var(--app-text)" }}>
            Social Login
          </p>
          {socialMessage ? (
            <p className="mb-2 text-xs" style={{ color: "var(--color-success)" }}>
              {socialMessage}
            </p>
          ) : null}
          {!getAccessToken() ? (
            <p className="mb-2 text-[11px]" style={{ color: "var(--app-muted)" }}>
              Google will sign you in directly.
            </p>
          ) : (
            <p className="mb-2 text-[11px]" style={{ color: "var(--app-muted)" }}>
              Google will link to your signed-in account.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!enabledProviders.includes("google") || socialLoading === "google"}
              onClick={onGoogleClick}
            >
              {socialLoading === "google" ? "Connecting..." : "Google"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!enabledProviders.includes("facebook") || socialLoading === "facebook"}
              onClick={onFacebookClick}
            >
              {socialLoading === "facebook" ? "Connecting..." : "Facebook"}
            </Button>
          </div>
          <p className="mt-2 text-[11px]" style={{ color: "var(--app-muted)" }}>
            Google and Facebook are enabled.
          </p>
        </div>
      </div>
    </section>
  );
}
