import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";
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

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(100),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(20),
});

const logoutSchema = z.object({
  refreshToken: z.string().min(20),
});

type UserRole = "buyer" | "seller" | "admin";

function sanitizeUser(user: unknown) {
  const record = (user ?? {}) as Record<string, unknown>;
  const rolesFromArray = Array.isArray(record.roles)
    ? record.roles.filter((value): value is UserRole => typeof value === "string")
    : [];
  const rolesFromSingle = typeof record.role === "string" && record.role.length > 0 ? [record.role as UserRole] : [];
  const roles = [...rolesFromArray, ...rolesFromSingle];

  return {
    id: String(record.id ?? ""),
    email: String(record.email ?? ""),
    name: typeof record.name === "string" ? record.name : null,
    phone: typeof record.phone === "string" ? record.phone : null,
    roles,
    isVerified: Boolean(record.is_verified ?? record.isEmailVerified ?? false),
    createdAt: record.createdAt ?? null,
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
  });

  const tokens = await issueTokenPair(user);

  res.status(201).json({
    status: "ok",
    message: "Registration successful",
    data: {
      ...tokens,
      user: sanitizeUser(user),
    },
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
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

  const tokens = await issueTokenPair(user);

  res.json({
    status: "ok",
    message: "Login successful",
    data: {
      ...tokens,
      user: sanitizeUser(user),
    },
  });
}

export async function me(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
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

export async function refresh(req: Request, res: Response): Promise<void> {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  let payload;
  try {
    payload = verifyRefreshToken(parsed.data.refreshToken);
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

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) {
    res.status(401).json({ status: "error", message: "Invalid refresh token user" });
    return;
  }

  if (isUserBanned(user)) {
    res.status(403).json({ status: "error", message: "Account is banned" });
    return;
  }

  await revokeRefreshSession(payload.jti);
  const tokens = await issueTokenPair(user);

  res.json({
    status: "ok",
    message: "Token refreshed",
    data: tokens,
  });
}

export async function logout(req: Request, res: Response): Promise<void> {
  const parsed = logoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsed.error.flatten() });
    return;
  }

  try {
    const payload = verifyRefreshToken(parsed.data.refreshToken);
    await revokeRefreshSession(payload.jti);
  } catch {
    // Keep logout idempotent.
  }

  res.json({ status: "ok", message: "Logged out" });
}

export function authErrorHandler(error: unknown, route: string, res: Response): void {
  logger.error("Auth route failed", error, { route });
  res.status(500).json({ status: "error", message: "Internal server error" });
}
