import { user_role } from "@prisma/client";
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

function sanitizeUser(user: {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  roles: user_role[];
  is_verified: boolean | null;
  createdAt: Date | null;
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    roles: user.roles,
    isVerified: Boolean(user.is_verified),
    createdAt: user.createdAt,
  };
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

  const user = await prisma.user.create({
    data: {
      name,
      email: email.toLowerCase(),
      passwordHash,
      phone,
      roles: [role === "seller" ? user_role.seller : user_role.buyer],
    },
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

  if (user.is_banned) {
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

  res.json({
    status: "ok",
    data: {
      user: sanitizeUser(req.user),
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

  if (user.is_banned) {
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
