"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clearAuthSession, hasStoredSession, setAuthSession } from "@/lib/auth-storage";
import { ApiRequestError, completeProfile as completeSocialProfile, createFacebookSignInIntent, createGoogleSignInIntent, createProviderLinkIntent, exchangeOAuthCode, listAuthProviders, loginUser, type OAuthProvider, registerUser } from "@/lib/api";
import { authSchema, type AuthFormInput } from "@/lib/validation";

type AuthMode = "login" | "register";
type Role = "buyer" | "seller";
const DEFAULT_NEXT_PATH = "/auctions";
const OAUTH_STATUS_MESSAGES: Record<string, string> = {
  token_exchange_failed: "The provider sign-in could not be completed.",
  profile_fetch_failed: "We could not verify your provider profile.",
  profile_invalid: "The provider did not return a valid profile.",
  identity_already_linked: "That social account is already linked to another user.",
  email_required: "That provider account does not have a usable email address.",
  network_or_provider_error: "The provider is unavailable right now. Try again.",
  access_denied: "The provider sign-in request was denied.",
};

function getOAuthErrorMessage(provider: OAuthProvider, reason: string | null): string {
  const providerLabel = provider[0].toUpperCase() + provider.slice(1);
  const mapped = reason ? OAUTH_STATUS_MESSAGES[reason] : null;
  return mapped ? `${providerLabel}: ${mapped}` : `${providerLabel}: sign-in failed. Try again.`;
}

function normalizeNextPath(path: string | null | undefined): string {
  if (!path || !path.startsWith("/") || path.startsWith("//")) {
    return DEFAULT_NEXT_PATH;
  }

  if (
    path === "/"
    || path === "/auth"
    || path === "/auctions"
    || path.startsWith("/auctions/")
    || path === "/sell"
    || path === "/dashboard/seller"
    || path.startsWith("/dashboard/admin")
    || path === "/admin/login"
    || path.startsWith("/admin/dashboard")
  ) {
    return path;
  }

  return DEFAULT_NEXT_PATH;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6.1-2.8-6.1-6.1s2.8-6.1 6.1-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3 14.5 2 12 2 6.8 2 2.6 6.2 2.6 11.4s4.2 9.4 9.4 9.4c5.4 0 9-3.8 9-9.2 0-.6-.1-1-.1-1.4H12z" />
      <path fill="#34A853" d="M3.7 7.5l3.2 2.3c.9-1.8 2.8-3 5.1-3 1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3 14.5 2 12 2 8.4 2 5.3 4 3.7 7.5z" />
      <path fill="#4A90E2" d="M12 20.8c2.4 0 4.5-.8 6-2.2l-2.8-2.3c-.8.6-1.8 1-3.2 1-2.4 0-4.3-1.5-5-3.5l-3.2 2.5C5.4 19.1 8.4 20.8 12 20.8z" />
      <path fill="#FBBC05" d="M3 12c0-1 .2-1.9.6-2.8L.4 6.7C-.2 7.9-.6 9.2-.6 10.6s.4 2.8 1 3.9l3.3-2.5C3.2 13.1 3 12.6 3 12z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
      <circle cx="12" cy="12" r="10" fill="#1877F2" />
      <path fill="#FFFFFF" d="M13.2 20v-7h2.3l.4-2.8h-2.7V8.4c0-.8.2-1.4 1.4-1.4H16V4.6c-.2 0-.9-.1-1.8-.1-1.8 0-3 .9-3 3.1v1.7H9v2.8h2.3v7h1.9z" />
    </svg>
  );
}

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState<OAuthProvider | null>(null);
  const [enabledProviders, setEnabledProviders] = useState<OAuthProvider[]>([]);
  const [socialMessage, setSocialMessage] = useState("");
  const [nextPath, setNextPath] = useState(DEFAULT_NEXT_PATH);
  const [oauthCode, setOauthCode] = useState<string | null>(null);
  const [oauthStatus, setOauthStatus] = useState<string | null>(null);
  const [needsProfileCompletion, setNeedsProfileCompletion] = useState(false);
  const [completionRole, setCompletionRole] = useState<Role>("buyer");
  const [completingProfile, setCompletingProfile] = useState(false);
  const oauthExchangeStarted = useRef(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<AuthFormInput>({
    resolver: zodResolver(authSchema),
    defaultValues: {
      mode: "login",
      role: "buyer",
    },
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const value = params.get("next");
    const modeParam = params.get("mode");
    const oauth = params.get("oauth");
    const oauthStatusParam = params.get("status");
    const oauthReason = params.get("reason");
    const oauthCodeParam = params.get("code");
    setNextPath(normalizeNextPath(value));
    setOauthStatus(oauthStatusParam);
    setOauthCode(oauthCodeParam);
    if (modeParam === "register") {
      setMode("register");
      reset((current) => ({ ...current, mode: "register" }));
    }
    if (oauthStatusParam === "linked" && (oauth === "google" || oauth === "facebook")) {
      setSocialMessage(`${oauth[0].toUpperCase()}${oauth.slice(1)} account linked successfully.`);
    }
    if (oauthStatusParam === "error" && (oauth === "google" || oauth === "facebook")) {
      setSocialMessage(getOAuthErrorMessage(oauth, oauthReason));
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
          user: {
            id: payload.user.id,
            email: payload.user.email,
            name: payload.user.name,
            roles: payload.user.roles,
            authProviders: payload.user.authProviders,
          },
        });
        if (payload.requiresProfileCompletion) {
          setNeedsProfileCompletion(true);
          return;
        }
        const target = normalizeNextPath(nextPath);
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

  async function onSubmit(values: AuthFormInput) {
    setError("");
    setLoading(true);
    try {
      const parsed = authSchema.parse(values);
      const trimmedEmail = values.email.trim();
      const trimmedName = values.name?.trim() ?? "";
      const isLogin = mode === "login";

      const payload =
        isLogin
          ? await loginUser({ email: trimmedEmail, password: values.password })
          : await registerUser({ name: trimmedName, email: trimmedEmail, password: values.password, role: parsed.role });

      setAuthSession({
        user: {
          id: payload.user.id,
          email: payload.user.email,
          name: payload.user.name,
          roles: payload.user.roles,
        },
      });

      router.push(normalizeNextPath(nextPath));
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

  async function onCompleteProfileSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasStoredSession()) {
      setError("Session expired. Please sign in again.");
      setNeedsProfileCompletion(false);
      return;
    }

    setCompletingProfile(true);
    setError("");
    try {
      const payload = await completeSocialProfile({ role: completionRole });
      setAuthSession({
        user: {
          id: payload.user.id,
          email: payload.user.email,
          name: payload.user.name,
          roles: payload.user.roles,
          authProviders: payload.user.authProviders,
        },
      });
      setNeedsProfileCompletion(false);
      const target = normalizeNextPath(nextPath);
      router.replace(target);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message);
      } else {
        setError("Unable to complete profile.");
      }
    } finally {
      setCompletingProfile(false);
    }
  }

  async function onGoogleClick() {
    const hasSession = hasStoredSession();

    setError("");
    setSocialMessage("");
    setSocialLoading("google");
    try {
      const data = hasSession
        ? await createProviderLinkIntent({ provider: "google" })
        : await createGoogleSignInIntent({ returnTo: normalizeNextPath(nextPath) });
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
    const hasSession = hasStoredSession();

    setError("");
    setSocialMessage("");
    setSocialLoading("facebook");
    try {
      const data = hasSession
        ? await createProviderLinkIntent({ provider: "facebook" })
        : await createFacebookSignInIntent({ returnTo: normalizeNextPath(nextPath) });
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

        {needsProfileCompletion ? (
          <form className="mt-4 space-y-3" onSubmit={onCompleteProfileSubmit}>
            <p className="text-sm" style={{ color: "var(--app-muted)" }}>
              Complete your profile to continue.
            </p>
            <div>
              <label htmlFor="social-role" className="mb-1 block text-sm" style={{ color: "var(--app-text)" }}>
                I want to use this account as
              </label>
              <select
                id="social-role"
                value={completionRole}
                onChange={(e) => setCompletionRole(e.target.value as Role)}
                className="h-9 w-full rounded-md border px-3 text-sm outline-none"
                style={{ borderColor: "var(--app-border)", background: "var(--app-bg)", color: "var(--app-text)" }}
              >
                <option value="buyer">Buyer</option>
                <option value="seller">Seller</option>
              </select>
            </div>

            {error ? (
              <p className="rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--color-danger)", background: "var(--color-danger-muted)", color: "var(--color-danger)" }}>
                {error}
              </p>
            ) : null}

            <Button type="submit" disabled={completingProfile} className="w-full">
              {completingProfile ? "Saving..." : "Continue"}
            </Button>
          </form>
        ) : (
          <form className="mt-4 space-y-3" onSubmit={handleSubmit(onSubmit)}>
          {mode === "register" ? (
            <div>
              <label htmlFor="name" className="mb-1 block text-sm" style={{ color: "var(--app-text)" }}>
                Full Name
              </label>
              <Input id="name" {...register("name")} />
              {errors.name ? (
                <p className="mt-1 text-xs" style={{ color: "var(--color-danger)" }}>
                  {errors.name.message}
                </p>
              ) : null}
            </div>
          ) : null}

          <div>
            <label htmlFor="email" className="mb-1 block text-sm" style={{ color: "var(--app-text)" }}>
              Email
            </label>
            <Input id="email" type="email" {...register("email")} />
            {errors.email ? (
              <p className="mt-1 text-xs" style={{ color: "var(--color-danger)" }}>
                {errors.email.message}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="password" className="mb-1 block text-sm" style={{ color: "var(--app-text)" }}>
              Password
            </label>
            <Input id="password" type="password" {...register("password")} />
            {errors.password ? (
              <p className="mt-1 text-xs" style={{ color: "var(--color-danger)" }}>
                {errors.password.message}
              </p>
            ) : null}
          </div>

          {mode === "register" ? (
            <div>
              <label htmlFor="role" className="mb-1 block text-sm" style={{ color: "var(--app-text)" }}>
                Role
              </label>
              <select
                id="role"
                {...register("role")}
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
        )}

        <div className="mt-4 rounded-md border p-3" style={{ borderColor: "var(--app-border)", background: "var(--app-subtle)" }}>
          {socialMessage ? (
            <p className="mb-2 text-xs" style={{ color: "var(--color-success)" }}>
              {socialMessage}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={needsProfileCompletion || !enabledProviders.includes("google") || socialLoading === "google"}
              onClick={onGoogleClick}
            >
              {socialLoading === "google" ? (
                "Connecting..."
              ) : (
                <span className="inline-flex items-center gap-2">
                  <GoogleIcon />
                  Google
                </span>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={needsProfileCompletion || !enabledProviders.includes("facebook") || socialLoading === "facebook"}
              onClick={onFacebookClick}
            >
              {socialLoading === "facebook" ? (
                "Connecting..."
              ) : (
                <span className="inline-flex items-center gap-2">
                  <FacebookIcon />
                  Facebook
                </span>
              )}
            </Button>
          </div>
        </div>

        <p className="mt-4 text-center text-[11px]" style={{ color: "var(--app-muted)" }}>
          By creating an account, you agree to the{" "}
          <a href="/terms" className="underline underline-offset-2">
            Terms of Service
          </a>{" "}
          and{" "}
          <a href="/privacy" className="underline underline-offset-2">
            Privacy Policy
          </a>
          .
        </p>
      </div>
    </section>
  );
}
