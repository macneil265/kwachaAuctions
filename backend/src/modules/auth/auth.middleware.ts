import { NextFunction, Request, Response } from "express";
import { prisma } from "../../core/config/prisma";
import { verifyAccessToken } from "../../core/utils/auth";

type UserRole = "buyer" | "seller" | "admin";
const ACCESS_COOKIE_NAME = "kwacha_access_token";

function parseCookie(req: Request, name: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const [key, ...valueParts] = part.trim().split("=");
    if (key === name) {
      const value = valueParts.join("=");
      return value ? decodeURIComponent(value) : null;
    }
  }

  return null;
}

function isUserBanned(user: unknown): boolean {
  const candidate = (user ?? {}) as Record<string, unknown>;
  return Boolean(candidate.is_banned ?? candidate.isBanned ?? false);
}

function getSuspendedUntil(user: unknown): Date | null {
  const candidate = (user ?? {}) as Record<string, unknown>;
  const raw = candidate.suspended_until ?? candidate.suspendedUntil;
  if (!raw) return null;
  const parsed = new Date(raw as string);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function extractUserRoles(user: unknown): string[] {
  const candidate = (user ?? {}) as Record<string, unknown>;
  const roles = Array.isArray(candidate.roles) ? candidate.roles.filter((value): value is string => typeof value === "string") : [];
  const role = typeof candidate.role === "string" && candidate.role.length > 0 ? [candidate.role] : [];
  return [...roles, ...role];
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const headerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
    const cookieToken = parseCookie(req, ACCESS_COOKIE_NAME);
    const token = headerToken ?? cookieToken;

    if (!token) {
      res.status(401).json({ status: "error", message: "Missing or invalid Authorization header" });
      return;
    }

    const payload = verifyAccessToken(token);

    if (payload.readOnly && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      res.status(403).json({ status: "error", message: "Impersonation tokens are read-only" });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) {
      res.status(401).json({ status: "error", message: "Invalid token" });
      return;
    }

    if (isUserBanned(user)) {
      res.status(403).json({ status: "error", message: "Account is banned" });
      return;
    }

    const suspendedUntil = getSuspendedUntil(user);
    if (suspendedUntil && suspendedUntil.getTime() > Date.now()) {
      res.status(403).json({
        status: "error",
        message: "Account is suspended",
        data: { suspendedUntil: suspendedUntil.toISOString() },
      });
      return;
    }

    req.user = user as unknown as Express.AuthUser;
    if (payload.impersonatedBy) {
      (req as any).impersonatedBy = payload.impersonatedBy;
    }
    next();
  } catch {
    res.status(401).json({ status: "error", message: "Unauthorized" });
  }
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ status: "error", message: "Unauthorized" });
      return;
    }

    const userRoles = extractUserRoles(req.user);
    const hasRole = userRoles.some((role) => allowedRoles.includes(role as UserRole));
    if (!hasRole) {
      res.status(403).json({ status: "error", message: "Forbidden: insufficient role" });
      return;
    }

    next();
  };
}
