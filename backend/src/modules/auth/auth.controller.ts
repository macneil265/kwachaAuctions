import { notification_type } from "@prisma/client";
import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "../../core/config/env";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
import { getRedis, isRedisConfigured } from "../../core/config/redis";
import { clearCsrfToken, issueCsrfToken } from "../../core/security/csrf";
import { encryptSecret } from "../../core/utils/encryption";
import { emitAdminActivity } from "../notifications/admin-activity.service";
import { createNotifications, emitAdminNotifications, listAdminRecipientIds } from "../notifications/notifications.service";
import {
  createRefreshTokenId,
  getRefreshSession,
  hashPassword,
  revokeRefreshSession,
  saveRefreshSession,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from "../../core/utils/auth";

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(100),
  phone: z.string().min(7).max(30).optional(),
  role: z.enum(["buyer", "seller"]).optional().default("buyer"),
});

async function notifyAdminsUserCreated(user: { id: string; email: string; name?: string | null }) {
  const adminIds = await listAdminRecipientIds();
  if (adminIds.length === 0) return;
  const label = user.name ?? user.email ?? "New user";
  const message = `New user registered: ${label}`;
  const created = await createNotifications(
    adminIds.map((adminId) => ({
      recipientId: adminId,
      type: notification_type.new_message,
      message,
    })),
  );
  emitAdminNotifications(created);
  emitAdminActivity({
    id: `user:${user.id}`,
    type: "user",
    message,
    timestamp: new Date().toISOString(),
    actor: null,
  });
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(100),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});

const logoutSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});
const completeProfileSchema = z.object({
  role: z.enum(["buyer", "seller"]),
});

const oauthProviders = ["google", "facebook"] as const;
const oauthProviderSchema = z.object({
  provider: z.enum(oauthProviders),
});
const googleLinkBodySchema = z.object({
  returnTo: z.string().optional(),
});
const googleSignInBodySchema = z.object({
  returnTo: z.string().optional(),
});
const oauthExchangeSchema = z.object({
  code: z.string().min(16),
});
const googleCallbackSchema = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
});
const facebookCallbackSchema = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
  error_reason: z.string().optional(),
  error_description: z.string().optional(),
});

type UserRole = "buyer" | "seller" | "admin";
type OAuthProvider = (typeof oauthProviders)[number];

interface OAuthStatePayload {
  sub?: string;
  intent: "link" | "signin";
  provider: OAuthProvider;
  nonce: string;
  returnTo?: string;
  exp: number;
}

type OauthExchangePayload = {
  userId: string;
  email: string;
  requiresProfileCompletion?: boolean;
};

const oauthExchangeMemory = new Map<string, { payload: OauthExchangePayload; expiresAt: number }>();
const OAUTH_EXCHANGE_TTL_SECONDS = 120;
const ACCESS_COOKIE_NAME = "kwacha_access_token";
const REFRESH_COOKIE_NAME = "kwacha_refresh_token";
const DEFAULT_AUTH_REDIRECT = "/auctions";

function parseCookie(req: Request, name: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";").map((chunk) => chunk.trim());
  for (const part of parts) {
    const [key, ...valueParts] = part.split("=");
    if (key === name) {
      const raw = valueParts.join("=");
      return raw ? decodeURIComponent(raw) : null;
    }
  }
  return null;
}

function normalizeAuthRedirectPath(path?: string): string {
  if (!path || !path.startsWith("/") || path.startsWith("//")) {
    return DEFAULT_AUTH_REDIRECT;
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

  return DEFAULT_AUTH_REDIRECT;
}

function setRefreshCookie(res: Response, refreshToken: string): void {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function setAccessCookie(res: Response, accessToken: string): void {
  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 15 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
  });
}

function clearAccessCookie(res: Response): void {
  res.clearCookie(ACCESS_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

async function saveOauthExchangeCode(payload: OauthExchangePayload): Promise<string> {
  const code = randomUUID();
  const expiresAt = Date.now() + OAUTH_EXCHANGE_TTL_SECONDS * 1000;

  if (isRedisConfigured()) {
    const redis = getRedis();
    await redis.set(`auth:oauth:exchange:${code}`, JSON.stringify(payload), { ex: OAUTH_EXCHANGE_TTL_SECONDS });
    return code;
  }

  oauthExchangeMemory.set(code, { payload, expiresAt });
  return code;
}

async function consumeOauthExchangeCode(code: string): Promise<OauthExchangePayload | null> {
  if (isRedisConfigured()) {
    const redis = getRedis();
    const key = `auth:oauth:exchange:${code}`;
    const raw = await redis.get<unknown>(key);
    if (!raw) return null;
    await redis.del(key);
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw) as OauthExchangePayload;
      } catch {
        return null;
      }
    }
    if (typeof raw === "object" && raw !== null) {
      const record = raw as Record<string, unknown>;
      if (typeof record.userId === "string" && typeof record.email === "string") {
        return {
          userId: record.userId,
          email: record.email,
          requiresProfileCompletion: Boolean(record.requiresProfileCompletion),
        };
      }
    }
    return null;
  }

  const inMemory = oauthExchangeMemory.get(code);
  if (!inMemory) return null;
  oauthExchangeMemory.delete(code);
  if (inMemory.expiresAt <= Date.now()) return null;
  return inMemory.payload;
}

async function fetchGoogleToken(tokenBody: URLSearchParams) {
  const endpoints = ["https://oauth2.googleapis.com/token", "https://www.googleapis.com/oauth2/v4/token"];
  let lastError: unknown;

  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: tokenBody.toString(),
      });
      return { response, endpoint };
    } catch (error) {
      lastError = error;
      logger.warn("Google token endpoint request failed", { endpoint, error: error instanceof Error ? error.message : String(error) });
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Google token fetch failed");
}

async function fetchGoogleProfile(accessToken: string) {
  const endpoints = ["https://openidconnect.googleapis.com/v1/userinfo", "https://www.googleapis.com/oauth2/v3/userinfo", "https://www.googleapis.com/oauth2/v2/userinfo"];
  let lastError: unknown;

  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      return { response, endpoint };
    } catch (error) {
      lastError = error;
      logger.warn("Google profile endpoint request failed", { endpoint, error: error instanceof Error ? error.message : String(error) });
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Google profile fetch failed");
}

async function fetchFacebookToken(tokenParams: URLSearchParams) {
  const endpoint = `https://graph.facebook.com/oauth/access_token?${tokenParams.toString()}`;
  const response = await fetch(endpoint, { method: "GET" });
  return { response, endpoint };
}

async function fetchFacebookProfile(accessToken: string) {
  const endpoint = `https://graph.facebook.com/me?fields=id,name,email&access_token=${encodeURIComponent(accessToken)}`;
  const response = await fetch(endpoint, { method: "GET" });
  return { response, endpoint };
}

function getEnabledProvider(provider: OAuthProvider): { enabled: boolean; authUrl: string | null } {
  if (provider === "google") {
    const enabled = Boolean(process.env.OAUTH_GOOGLE_CLIENT_ID && process.env.OAUTH_GOOGLE_CLIENT_SECRET && process.env.OAUTH_GOOGLE_REDIRECT_URI);
    return {
      enabled,
      authUrl: enabled ? "/api/v1/auth/providers/google/link" : null,
    };
  }
  if (provider === "facebook") {
    const enabled = Boolean(process.env.OAUTH_FACEBOOK_CLIENT_ID && process.env.OAUTH_FACEBOOK_CLIENT_SECRET && process.env.OAUTH_FACEBOOK_REDIRECT_URI);
    return {
      enabled,
      authUrl: enabled ? "/api/v1/auth/providers/facebook/link" : null,
    };
  }
  return { enabled: false, authUrl: null };
}

function signOAuthState(payload: { userId?: string; intent: "link" | "signin"; provider: OAuthProvider; returnTo?: string; nonce?: string }): string {
  if (!env.JWT_ACCESS_SECRET) {
    throw new Error("JWT_ACCESS_SECRET is missing");
  }

  return jwt.sign(
    {
      sub: payload.userId,
      intent: payload.intent,
      provider: payload.provider,
      nonce: payload.nonce ?? randomUUID(),
      returnTo: payload.returnTo,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: "10m" },
  );
}

function verifyOAuthState(token: string): OAuthStatePayload {
  if (!env.JWT_ACCESS_SECRET) {
    throw new Error("JWT_ACCESS_SECRET is missing");
  }
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as jwt.JwtPayload;
  return {
    sub: typeof decoded.sub === "string" ? decoded.sub : undefined,
    intent: (typeof decoded.intent === "string" ? decoded.intent : "signin") as "link" | "signin",
    provider: String(decoded.provider) as OAuthProvider,
    nonce: String(decoded.nonce),
    returnTo: typeof decoded.returnTo === "string" ? decoded.returnTo : undefined,
    exp: Number(decoded.exp),
  };
}

function sanitizeUser(user: unknown) {
  const record = (user ?? {}) as Record<string, unknown>;
  const rolesFromArray = Array.isArray(record.roles)
    ? record.roles.filter((value): value is UserRole => typeof value === "string")
    : [];
  const rolesFromSingle = typeof record.role === "string" && record.role.length > 0 ? [record.role as UserRole] : [];
  const roles = [...rolesFromArray, ...rolesFromSingle];

  const authProvidersFromIdentities = Array.isArray(record.authIdentities)
    ? record.authIdentities
        .map((identity) => (identity && typeof identity === "object" ? (identity as { provider?: unknown }).provider : undefined))
        .filter((provider): provider is OAuthProvider => typeof provider === "string" && oauthProviders.includes(provider as OAuthProvider))
    : [];

  return {
    id: String(record.id ?? ""),
    email: String(record.email ?? ""),
    name: typeof record.name === "string" ? record.name : null,
    phone: typeof record.phone === "string" ? record.phone : null,
    roles,
    isVerified: Boolean(record.is_verified ?? record.isEmailVerified ?? false),
    createdAt: record.createdAt ?? null,
    authProviders: Array.isArray(record.authProviders) ? record.authProviders : authProvidersFromIdentities,
  };
}

function isUserBanned(user: unknown): boolean {
  const record = (user ?? {}) as Record<string, unknown>;
  return Boolean(record.is_banned ?? record.isBanned ?? false);
}

async function issueTokenPair(user: { id: string; email: string }) {
  const accessToken = signAccessToken({ sub: user.id, email: user.email });
  const jti = createRefreshTokenId();
  const refreshToken = signRefreshToken({
    sub: user.id,
    email: user.email,
    jti,
    tokenType: "refresh",
  });
  const refreshPayload = verifyRefreshToken(refreshToken);
  await saveRefreshSession(jti, user.id, refreshPayload.exp);

  return { accessToken, refreshToken };
}

export async function register(req: Request, res: Response): Promise<void> {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  const { name, email, password, phone, role } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (existing) {
    res.status(409).json({ status: "error", message: "Email already registered" });
    return;
  }

  const passwordHash = await hashPassword(password);

  const userData = {
    email: email.toLowerCase(),
    passwordHash,
    name,
    phone,
    roles: [role === "seller" ? "seller" : "buyer"],
  } as Record<string, unknown>;

  const user = await prisma.user.create({
    data: userData as any,
    include: {
      authIdentities: {
        select: { provider: true },
      },
    },
  });

  const tokens = await issueTokenPair({ id: user.id, email: user.email });
  setAccessCookie(res, tokens.accessToken);
  setRefreshCookie(res, tokens.refreshToken);
  issueCsrfToken(res);

  res.status(201).json({
    status: "ok",
    message: "Registration successful",
    data: {
      user: sanitizeUser(user),
    },
  });
  try {
    await notifyAdminsUserCreated({ id: user.id, email: user.email, name: user.name ?? null });
  } catch (notifyError) {
    logger.warn("Failed to notify admins about new registration", { userId: user.id, error: notifyError });
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    include: {
      authIdentities: {
        select: { provider: true },
      },
    },
  });
  if (!user) {
    res.status(401).json({ status: "error", message: "Invalid credentials" });
    return;
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ status: "error", message: "Invalid credentials" });
    return;
  }

  if (isUserBanned(user)) {
    res.status(403).json({ status: "error", message: "Account is banned" });
    return;
  }

  const tokens = await issueTokenPair({ id: user.id, email: user.email });
  setAccessCookie(res, tokens.accessToken);
  setRefreshCookie(res, tokens.refreshToken);
  issueCsrfToken(res);

  res.json({
    status: "ok",
    message: "Login successful",
    data: {
      user: sanitizeUser(user),
    },
  });
}

export async function adminLogin(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    include: {
      authIdentities: {
        select: { provider: true },
      },
    },
  });

  if (!user) {
    res.status(401).json({ status: "error", message: "Invalid credentials" });
    return;
  }

  const hasAdminRole = Array.isArray(user.roles) && user.roles.includes("admin");
  if (!hasAdminRole) {
    res.status(403).json({ status: "error", message: "Account is not an admin" });
    return;
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ status: "error", message: "Invalid credentials" });
    return;
  }

  if (isUserBanned(user)) {
    res.status(403).json({ status: "error", message: "Account is banned" });
    return;
  }

  const tokens = await issueTokenPair({ id: user.id, email: user.email });
  setAccessCookie(res, tokens.accessToken);
  setRefreshCookie(res, tokens.refreshToken);
  issueCsrfToken(res);

  res.json({
    status: "ok",
    message: "Admin login successful",
    data: {
      user: sanitizeUser(user),
    },
  });
}

export async function me(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    include: {
      authIdentities: {
        select: { provider: true },
      },
    },
  });
  if (!user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  res.json({
    status: "ok",
    data: {
      user: sanitizeUser(user),
    },
  });
}

export async function completeProfile(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = completeProfileSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  const roles = parsed.data.role === "seller" ? (["buyer", "seller"] as const) : (["buyer"] as const);

  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: { roles: roles as any },
    include: {
      authIdentities: {
        select: { provider: true },
      },
    },
  });

  res.json({
    status: "ok",
    message: "Profile updated",
    data: {
      user: sanitizeUser(user),
    },
  });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const parsed = refreshSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  const refreshToken = parsed.data.refreshToken ?? parseCookie(req, REFRESH_COOKIE_NAME);
  if (!refreshToken) {
    res.status(401).json({ status: "error", message: "Refresh token is missing" });
    return;
  }

  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    res.status(401).json({ status: "error", message: "Invalid refresh token" });
    return;
  }

  if (payload.tokenType !== "refresh") {
    res.status(401).json({ status: "error", message: "Invalid refresh token type" });
    return;
  }

  const sessionUserId = await getRefreshSession(payload.jti);
  if (!sessionUserId || sessionUserId !== payload.sub) {
    res.status(401).json({ status: "error", message: "Refresh session expired or revoked" });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: {
      authIdentities: {
        select: { provider: true },
      },
    },
  });
  if (!user) {
    res.status(401).json({ status: "error", message: "Invalid refresh token user" });
    return;
  }

  if (isUserBanned(user)) {
    res.status(403).json({ status: "error", message: "Account is banned" });
    return;
  }

  await revokeRefreshSession(payload.jti);
  const tokens = await issueTokenPair({ id: user.id, email: user.email });
  setAccessCookie(res, tokens.accessToken);
  setRefreshCookie(res, tokens.refreshToken);
  issueCsrfToken(res);

  res.json({
    status: "ok",
    message: "Token refreshed",
    data: {
      user: sanitizeUser(user),
    },
  });
}

export async function logout(req: Request, res: Response): Promise<void> {
  const parsed = logoutSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  try {
    const refreshToken = parsed.data.refreshToken ?? parseCookie(req, REFRESH_COOKIE_NAME);
    if (refreshToken) {
      const payload = verifyRefreshToken(refreshToken);
      await revokeRefreshSession(payload.jti);
    }
  } catch {
    // Keep logout idempotent.
  }

  clearAccessCookie(res);
  clearRefreshCookie(res);
  clearCsrfToken(res);
  res.json({ status: "ok", message: "Logged out" });
}

export async function listAuthProviders(_req: Request, res: Response): Promise<void> {
  const providers = oauthProviders.map((provider) => ({
    provider,
    ...getEnabledProvider(provider),
  }));

  res.json({
    status: "ok",
    data: { providers },
  });
}

export async function csrfToken(_req: Request, res: Response): Promise<void> {
  issueCsrfToken(res);
  res.json({ status: "ok", data: { csrf: true } });
}

export async function linkAuthProvider(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = oauthProviderSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid provider", issues: parsed.error.flatten() });
    return;
  }

  if (parsed.data.provider !== "google" && parsed.data.provider !== "facebook") {
    res.status(501).json({
      status: "error",
      message: `Provider ${parsed.data.provider} is not configured yet`,
      data: { provider: parsed.data.provider, authorizationUrl: null },
    });
    return;
  }

  const bodyParsed = googleLinkBodySchema.safeParse(req.body ?? {});
  if (!bodyParsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: bodyParsed.error.flatten() });
    return;
  }

  const enabled = getEnabledProvider(parsed.data.provider).enabled;
  if (!enabled) {
    res.status(400).json({
      status: "error",
      message: `${parsed.data.provider} OAuth is not configured`,
      data: { provider: parsed.data.provider, authorizationUrl: null },
    });
    return;
  }

  const state = signOAuthState({
    userId: req.user.id,
    intent: "link",
    provider: parsed.data.provider,
    returnTo: normalizeAuthRedirectPath(bodyParsed.data.returnTo),
  });

  const params = new URLSearchParams();
  if (parsed.data.provider === "google") {
    params.set("client_id", process.env.OAUTH_GOOGLE_CLIENT_ID!);
    params.set("redirect_uri", process.env.OAUTH_GOOGLE_REDIRECT_URI!);
    params.set("response_type", "code");
    params.set("scope", "openid email profile");
    params.set("access_type", "offline");
    params.set("include_granted_scopes", "true");
    params.set("prompt", "consent");
    params.set("state", state);
  } else {
    if (parsed.data.provider === "facebook") {
      params.set("client_id", process.env.OAUTH_FACEBOOK_CLIENT_ID!);
      params.set("redirect_uri", process.env.OAUTH_FACEBOOK_REDIRECT_URI!);
      params.set("response_type", "code");
      params.set("scope", "email,public_profile");
      params.set("state", state);
    }
  }
  const authorizationUrl =
    parsed.data.provider === "google"
      ? `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
      : `https://www.facebook.com/dialog/oauth?${params.toString()}`;

  res.json({
    status: "ok",
    data: {
      provider: parsed.data.provider,
      authorizationUrl,
    },
  });
}

export async function startGoogleSignIn(req: Request, res: Response): Promise<void> {
  const bodyParsed = googleSignInBodySchema.safeParse(req.body ?? {});
  if (!bodyParsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: bodyParsed.error.flatten() });
    return;
  }

  const enabled = getEnabledProvider("google").enabled;
  if (!enabled) {
    res.status(400).json({
      status: "error",
      message: "Google OAuth is not configured",
      data: { provider: "google", authorizationUrl: null },
    });
    return;
  }

  const state = signOAuthState({ intent: "signin", provider: "google", returnTo: normalizeAuthRedirectPath(bodyParsed.data.returnTo) });
  const params = new URLSearchParams({
    client_id: process.env.OAUTH_GOOGLE_CLIENT_ID!,
    redirect_uri: process.env.OAUTH_GOOGLE_REDIRECT_URI!,
    response_type: "code",
    scope: "openid email profile",
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
  });

  res.json({
    status: "ok",
    data: {
      provider: "google",
      authorizationUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    },
  });
}

export async function startFacebookSignIn(req: Request, res: Response): Promise<void> {
  const bodyParsed = googleSignInBodySchema.safeParse(req.body ?? {});
  if (!bodyParsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: bodyParsed.error.flatten() });
    return;
  }

  const enabled = getEnabledProvider("facebook").enabled;
  if (!enabled) {
    res.status(400).json({
      status: "error",
      message: "Facebook OAuth is not configured",
      data: { provider: "facebook", authorizationUrl: null },
    });
    return;
  }

  const state = signOAuthState({ intent: "signin", provider: "facebook", returnTo: normalizeAuthRedirectPath(bodyParsed.data.returnTo) });
  const params = new URLSearchParams({
    client_id: process.env.OAUTH_FACEBOOK_CLIENT_ID!,
    redirect_uri: process.env.OAUTH_FACEBOOK_REDIRECT_URI!,
    response_type: "code",
    scope: "email,public_profile",
    state,
  });

  res.json({
    status: "ok",
    data: {
      provider: "facebook",
      authorizationUrl: `https://www.facebook.com/dialog/oauth?${params.toString()}`,
    },
  });
}

export async function unlinkAuthProvider(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const parsed = oauthProviderSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid provider", issues: parsed.error.flatten() });
    return;
  }

  try {
    await prisma.authIdentity.delete({
      where: {
        userId_provider: {
          userId: req.user.id,
          provider: parsed.data.provider as any,
        },
      },
    });
  } catch {
    // keep idempotent
  }

  res.json({ status: "ok", message: `${parsed.data.provider} account unlinked` });
}

export async function googleOAuthCallback(req: Request, res: Response): Promise<void> {
  const parsed = googleCallbackSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid callback query", issues: parsed.error.flatten() });
    return;
  }

  if (parsed.data.error) {
    const redirectError = new URL("/auth?oauth=google&status=error", env.FRONTEND_URL);
    redirectError.searchParams.set("reason", parsed.data.error);
    res.redirect(redirectError.toString());
    return;
  }

  if (!parsed.data.code || !parsed.data.state) {
    res.status(400).json({ status: "error", message: "Missing code/state in callback" });
    return;
  }

  let statePayload: OAuthStatePayload;
  try {
    statePayload = verifyOAuthState(parsed.data.state);
  } catch {
    res.status(400).json({ status: "error", message: "Invalid OAuth state" });
    return;
  }

  if (statePayload.provider !== "google") {
    res.status(400).json({ status: "error", message: "OAuth provider mismatch" });
    return;
  }
  if (statePayload.intent === "link" && !statePayload.sub) {
    res.status(400).json({ status: "error", message: "OAuth link state is invalid" });
    return;
  }

  if (!process.env.OAUTH_GOOGLE_CLIENT_ID || !process.env.OAUTH_GOOGLE_CLIENT_SECRET || !process.env.OAUTH_GOOGLE_REDIRECT_URI) {
    res.status(400).json({ status: "error", message: "Google OAuth is not configured" });
    return;
  }

  const tokenBody = new URLSearchParams({
    code: parsed.data.code,
    client_id: process.env.OAUTH_GOOGLE_CLIENT_ID,
    client_secret: process.env.OAUTH_GOOGLE_CLIENT_SECRET,
    redirect_uri: process.env.OAUTH_GOOGLE_REDIRECT_URI,
    grant_type: "authorization_code",
  });

  try {
    const { response: tokenResponse, endpoint: tokenEndpoint } = await fetchGoogleToken(tokenBody);

    if (!tokenResponse.ok) {
      const text = await tokenResponse.text();
      logger.warn("Google token exchange failed", { endpoint: tokenEndpoint, status: tokenResponse.status, text });
      res.redirect(new URL("/auth?oauth=google&status=error&reason=token_exchange_failed", env.FRONTEND_URL).toString());
      return;
    }

    const tokenData = (await tokenResponse.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      token_type?: string;
      id_token?: string;
    };

    const { response: profileResponse, endpoint: profileEndpoint } = await fetchGoogleProfile(tokenData.access_token);

    if (!profileResponse.ok) {
      const text = await profileResponse.text();
      logger.warn("Google userinfo fetch failed", { endpoint: profileEndpoint, status: profileResponse.status, text });
      res.redirect(new URL("/auth?oauth=google&status=error&reason=profile_fetch_failed", env.FRONTEND_URL).toString());
      return;
    }

    const profile = (await profileResponse.json()) as { sub: string; email?: string; name?: string };
    if (!profile.sub) {
      res.redirect(new URL("/auth?oauth=google&status=error&reason=profile_invalid", env.FRONTEND_URL).toString());
      return;
    }

    const existingIdentity = await prisma.authIdentity.findUnique({
      where: {
        provider_providerUserId: {
          provider: "google",
          providerUserId: profile.sub,
        },
      },
      include: {
        user: true,
      },
    });

    if (statePayload.intent === "link") {
      if (existingIdentity && existingIdentity.userId !== statePayload.sub) {
        res.redirect(new URL("/auth?oauth=google&status=error&reason=identity_already_linked", env.FRONTEND_URL).toString());
        return;
      }

      await prisma.authIdentity.upsert({
        where: {
          userId_provider: {
            userId: statePayload.sub!,
            provider: "google",
          },
        },
        create: {
          userId: statePayload.sub!,
          provider: "google",
          providerUserId: profile.sub,
          providerEmail: profile.email ?? null,
          accessTokenEnc: encryptSecret(tokenData.access_token),
          refreshTokenEnc: encryptSecret(tokenData.refresh_token ?? null),
          tokenExpiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
          scope: tokenData.scope ?? null,
        },
        update: {
          providerUserId: profile.sub,
          providerEmail: profile.email ?? null,
          accessTokenEnc: encryptSecret(tokenData.access_token),
          refreshTokenEnc: tokenData.refresh_token ? encryptSecret(tokenData.refresh_token) : undefined,
          tokenExpiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
          scope: tokenData.scope ?? null,
        },
      });

      const redirectPath = normalizeAuthRedirectPath(statePayload.returnTo || "/auth");
      const redirectUrl = new URL(redirectPath, env.FRONTEND_URL);
      redirectUrl.searchParams.set("oauth", "google");
      redirectUrl.searchParams.set("status", "linked");
      res.redirect(redirectUrl.toString());
      return;
    }

    let authUser: { id: string; email: string } | null = null;
    let socialUserCreated = false;
    if (existingIdentity?.user?.id && existingIdentity.user.email) {
      authUser = { id: existingIdentity.user.id, email: existingIdentity.user.email };
    } else if (profile.email) {
      const existingUserByEmail = await prisma.user.findUnique({ where: { email: profile.email.toLowerCase() } });
      if (existingUserByEmail) {
        authUser = { id: existingUserByEmail.id, email: existingUserByEmail.email };
      }
    }

    if (!authUser) {
      if (!profile.email) {
        res.redirect(new URL("/auth?oauth=google&status=error&reason=email_required", env.FRONTEND_URL).toString());
        return;
      }

      const generatedPassword = randomUUID();
      const passwordHash = await hashPassword(generatedPassword);
      const createdUser = await prisma.user.create({
        data: {
          email: profile.email.toLowerCase(),
          passwordHash,
          name: profile.name ?? profile.email.split("@")[0] ?? "Google User",
          roles: ["buyer"],
        } as any,
      });
      authUser = { id: createdUser.id, email: createdUser.email };
      socialUserCreated = true;
      try {
        await notifyAdminsUserCreated({ id: createdUser.id, email: createdUser.email, name: createdUser.name ?? null });
      } catch (notifyError) {
        logger.warn("Failed to notify admins about new Google user", { userId: createdUser.id, error: notifyError });
      }
    }

    await prisma.authIdentity.upsert({
      where: {
        userId_provider: {
          userId: authUser.id,
          provider: "google",
        },
      },
      create: {
        userId: authUser.id,
        provider: "google",
        providerUserId: profile.sub,
        providerEmail: profile.email ?? null,
        accessTokenEnc: encryptSecret(tokenData.access_token),
        refreshTokenEnc: encryptSecret(tokenData.refresh_token ?? null),
        tokenExpiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
        scope: tokenData.scope ?? null,
      },
      update: {
        providerUserId: profile.sub,
        providerEmail: profile.email ?? null,
        accessTokenEnc: encryptSecret(tokenData.access_token),
        refreshTokenEnc: tokenData.refresh_token ? encryptSecret(tokenData.refresh_token) : undefined,
        tokenExpiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
        scope: tokenData.scope ?? null,
      },
    });

    const exchangeCode = await saveOauthExchangeCode({
      userId: authUser.id,
      email: authUser.email,
      requiresProfileCompletion: socialUserCreated,
    });
    const redirectUrl = new URL("/auth", env.FRONTEND_URL);
    redirectUrl.searchParams.set("oauth", "google");
    redirectUrl.searchParams.set("status", "signed_in");
    redirectUrl.searchParams.set("code", exchangeCode);
    redirectUrl.searchParams.set("next", normalizeAuthRedirectPath(statePayload.returnTo));
    res.redirect(redirectUrl.toString());
  } catch (error) {
    logger.error("Google OAuth callback failed", error, {
      route: "/api/v1/auth/providers/google/callback",
      errorMessage: error instanceof Error ? error.message : String(error),
      errorCause: error instanceof Error && error.cause ? String(error.cause) : undefined,
    });
    res.redirect(new URL("/auth?oauth=google&status=error&reason=network_or_provider_error", env.FRONTEND_URL).toString());
  }
}

export async function facebookOAuthCallback(req: Request, res: Response): Promise<void> {
  const parsed = facebookCallbackSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid callback query", issues: parsed.error.flatten() });
    return;
  }

  if (parsed.data.error) {
    const redirectError = new URL("/auth?oauth=facebook&status=error", env.FRONTEND_URL);
    redirectError.searchParams.set("reason", parsed.data.error_description ?? parsed.data.error_reason ?? parsed.data.error);
    res.redirect(redirectError.toString());
    return;
  }

  if (!parsed.data.code || !parsed.data.state) {
    res.status(400).json({ status: "error", message: "Missing code/state in callback" });
    return;
  }

  let statePayload: OAuthStatePayload;
  try {
    statePayload = verifyOAuthState(parsed.data.state);
  } catch {
    res.status(400).json({ status: "error", message: "Invalid OAuth state" });
    return;
  }

  if (statePayload.provider !== "facebook") {
    res.status(400).json({ status: "error", message: "OAuth provider mismatch" });
    return;
  }
  if (statePayload.intent === "link" && !statePayload.sub) {
    res.status(400).json({ status: "error", message: "OAuth link state is invalid" });
    return;
  }

  if (!process.env.OAUTH_FACEBOOK_CLIENT_ID || !process.env.OAUTH_FACEBOOK_CLIENT_SECRET || !process.env.OAUTH_FACEBOOK_REDIRECT_URI) {
    res.status(400).json({ status: "error", message: "Facebook OAuth is not configured" });
    return;
  }

  const tokenParams = new URLSearchParams({
    client_id: process.env.OAUTH_FACEBOOK_CLIENT_ID,
    client_secret: process.env.OAUTH_FACEBOOK_CLIENT_SECRET,
    redirect_uri: process.env.OAUTH_FACEBOOK_REDIRECT_URI,
    code: parsed.data.code,
  });

  try {
    const { response: tokenResponse, endpoint: tokenEndpoint } = await fetchFacebookToken(tokenParams);
    if (!tokenResponse.ok) {
      const text = await tokenResponse.text();
      logger.warn("Facebook token exchange failed", { endpoint: tokenEndpoint, status: tokenResponse.status, text });
      res.redirect(new URL("/auth?oauth=facebook&status=error&reason=token_exchange_failed", env.FRONTEND_URL).toString());
      return;
    }

    const tokenData = (await tokenResponse.json()) as {
      access_token: string;
      token_type?: string;
      expires_in?: number;
    };

    const { response: profileResponse, endpoint: profileEndpoint } = await fetchFacebookProfile(tokenData.access_token);
    if (!profileResponse.ok) {
      const text = await profileResponse.text();
      logger.warn("Facebook profile fetch failed", { endpoint: profileEndpoint, status: profileResponse.status, text });
      res.redirect(new URL("/auth?oauth=facebook&status=error&reason=profile_fetch_failed", env.FRONTEND_URL).toString());
      return;
    }

    const profile = (await profileResponse.json()) as { id?: string; email?: string; name?: string };
    if (!profile.id) {
      res.redirect(new URL("/auth?oauth=facebook&status=error&reason=profile_invalid", env.FRONTEND_URL).toString());
      return;
    }
    const providerEmail = profile.email?.toLowerCase();

    const existingIdentity = await prisma.authIdentity.findUnique({
      where: {
        provider_providerUserId: {
          provider: "facebook",
          providerUserId: profile.id,
        },
      },
      include: {
        user: true,
      },
    });

    if (statePayload.intent === "link") {
      if (existingIdentity && existingIdentity.userId !== statePayload.sub) {
        res.redirect(new URL("/auth?oauth=facebook&status=error&reason=identity_already_linked", env.FRONTEND_URL).toString());
        return;
      }

      await prisma.authIdentity.upsert({
        where: {
          userId_provider: {
            userId: statePayload.sub!,
            provider: "facebook",
          },
        },
        create: {
          userId: statePayload.sub!,
          provider: "facebook",
          providerUserId: profile.id,
          providerEmail: providerEmail ?? null,
          accessTokenEnc: encryptSecret(tokenData.access_token),
          refreshTokenEnc: null,
          tokenExpiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
          scope: "email,public_profile",
        },
        update: {
          providerUserId: profile.id,
          providerEmail: providerEmail ?? null,
          accessTokenEnc: encryptSecret(tokenData.access_token),
          tokenExpiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
          scope: "email,public_profile",
        },
      });

      const redirectPath = normalizeAuthRedirectPath(statePayload.returnTo || "/auth");
      const redirectUrl = new URL(redirectPath, env.FRONTEND_URL);
      redirectUrl.searchParams.set("oauth", "facebook");
      redirectUrl.searchParams.set("status", "linked");
      res.redirect(redirectUrl.toString());
      return;
    }

    let authUser: { id: string; email: string } | null = null;
    let socialUserCreated = false;
    if (existingIdentity?.user?.id && existingIdentity.user.email) {
      authUser = { id: existingIdentity.user.id, email: existingIdentity.user.email };
    } else if (providerEmail) {
      const existingUserByEmail = await prisma.user.findUnique({ where: { email: providerEmail } });
      if (existingUserByEmail) {
        authUser = { id: existingUserByEmail.id, email: existingUserByEmail.email };
      }
    }

    if (!authUser) {
      if (!providerEmail) {
        res.redirect(new URL("/auth?oauth=facebook&status=error&reason=email_required", env.FRONTEND_URL).toString());
        return;
      }

      const generatedPassword = randomUUID();
      const passwordHash = await hashPassword(generatedPassword);
      const createdUser = await prisma.user.create({
        data: {
          email: providerEmail,
          passwordHash,
          name: profile.name ?? providerEmail.split("@")[0] ?? "Facebook User",
          roles: ["buyer"],
        } as any,
      });
      authUser = { id: createdUser.id, email: createdUser.email };
      socialUserCreated = true;
      try {
        await notifyAdminsUserCreated({ id: createdUser.id, email: createdUser.email, name: createdUser.name ?? null });
      } catch (notifyError) {
        logger.warn("Failed to notify admins about new Facebook user", { userId: createdUser.id, error: notifyError });
      }
    }

    await prisma.authIdentity.upsert({
      where: {
        userId_provider: {
          userId: authUser.id,
          provider: "facebook",
        },
      },
      create: {
        userId: authUser.id,
        provider: "facebook",
        providerUserId: profile.id,
        providerEmail: providerEmail ?? null,
        accessTokenEnc: encryptSecret(tokenData.access_token),
        refreshTokenEnc: null,
        tokenExpiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
        scope: "email,public_profile",
      },
      update: {
        providerUserId: profile.id,
        providerEmail: providerEmail ?? null,
        accessTokenEnc: encryptSecret(tokenData.access_token),
        tokenExpiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
        scope: "email,public_profile",
      },
    });

    const exchangeCode = await saveOauthExchangeCode({
      userId: authUser.id,
      email: authUser.email,
      requiresProfileCompletion: socialUserCreated,
    });
    const redirectUrl = new URL("/auth", env.FRONTEND_URL);
    redirectUrl.searchParams.set("oauth", "facebook");
    redirectUrl.searchParams.set("status", "signed_in");
    redirectUrl.searchParams.set("code", exchangeCode);
    redirectUrl.searchParams.set("next", normalizeAuthRedirectPath(statePayload.returnTo));
    res.redirect(redirectUrl.toString());
  } catch (error) {
    logger.error("Facebook OAuth callback failed", error, {
      route: "/api/v1/auth/providers/facebook/callback",
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    res.redirect(new URL("/auth?oauth=facebook&status=error&reason=network_or_provider_error", env.FRONTEND_URL).toString());
  }
}

export async function exchangeOAuthCode(req: Request, res: Response): Promise<void> {
  const parsed = oauthExchangeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  const payload = await consumeOauthExchangeCode(parsed.data.code);
  if (!payload) {
    res.status(400).json({ status: "error", message: "OAuth code is invalid or expired" });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    include: { authIdentities: { select: { provider: true } } },
  });
  if (!user) {
    res.status(404).json({ status: "error", message: "User for OAuth code was not found" });
    return;
  }

  const tokens = await issueTokenPair({ id: user.id, email: user.email });
  setAccessCookie(res, tokens.accessToken);
  setRefreshCookie(res, tokens.refreshToken);
  issueCsrfToken(res);
  res.json({
    status: "ok",
    data: {
      user: sanitizeUser(user),
      requiresProfileCompletion: Boolean(payload.requiresProfileCompletion),
    },
  });
}

export function authErrorHandler(error: unknown, route: string, res: Response): void {
  logger.error("Auth route failed", error, { route });
  res.status(500).json({ status: "error", message: "Internal server error" });
}
